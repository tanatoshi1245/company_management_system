import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import app from '../../src/worker/index';
import { sessionCookie } from '../helpers/login';
import { createFakeD1 } from '../helpers/fakeD1';
import { installFakeCache, uninstallFakeCache } from '../helpers/fakeCache';
import { client, insightJson, prodEnv, scoutInput, scoutReviewInput } from '../helpers/ai';
import { ctx } from '../helpers/env';
import { fakeScoutDs, sampleJob } from '../helpers/scoutFake';
import { AiCompaniesResponseSchema, AiConfigResponseSchema, AiCreateResponseSchema, AiJobDetailSchema, AI_JOB_TTL_MIN } from '../../src/shared/ai/common';
import { ScoutResultSchema, SCOUT_BODY_MAX } from '../../src/shared/ai/scout';
import { buildAiFireText, safeBranch } from '../../src/shared/ai/fireText';
import { routineIdOf, routineTokenOf } from '../../src/worker/ai/fire';
import { hashToken, timingSafeEqual } from '../../src/worker/ai/token';
import { scoutEngineOf, SESSION_ENGINE_LABEL } from '../../src/worker/ai/scout/session';
import { SCOUT_MODELS } from '../../src/worker/ai/scout/models';
import type { Env } from '../../src/worker/env';

vi.mock('../../src/worker/services/clients', async () => {
  const { MockBqClient } = await import('../../src/worker/bq/mockClient');
  return { makeClient: () => new MockBqClient() };
});
vi.mock('../../src/worker/ai/scout/bqDataSource', async () => {
  const { fakeScoutDs } = await import('../helpers/scoutFake');
  return { makeScoutDataSource: () => fakeScoutDs };
});

const ROUTINE_ID = 'trig_01TESTROUTINE';
const ROUTINE_TOKEN = 'sk-ant-oat01-TESTTOKENVALUE';
const SESSION_URL = 'https://claude.ai/code/session_01TEST';

/** 発火の API（api.anthropic.com）だけを受ける fetch。ほかの宛先（Vertex AI など）へ出たら other に残る */
function stubFire(respond: () => Response = () => new Response(JSON.stringify({ type: 'routine_fire', claude_code_session_id: 'session_01TEST', claude_code_session_url: SESSION_URL }), { status: 200 })) {
  const fires: { url: string; authorization: string; beta: string; text: string }[] = [];
  const other: string[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (!url.startsWith('https://api.anthropic.com/v1/claude_code/routines/')) {
        other.push(url);
        return new Response('unexpected', { status: 500 });
      }
      const h = init?.headers as Record<string, string>;
      fires.push({ url, authorization: h.authorization ?? '', beta: h['anthropic-beta'] ?? '', text: (JSON.parse(String(init?.body ?? '{}')) as { text: string }).text });
      return respond();
    }),
  );
  return { fires, other };
}

describe('② スカウト文面をセッションで作る方式（AI_SCOUT_ENGINE = session。Vertex AI を使わない）', () => {
  let env: Env;
  let d1: ReturnType<typeof createFakeD1>;
  let cookie: string;
  let id: string;
  let name: string;
  const JOB_ID = '123456';
  const api = client(() => env, () => cookie);
  const rows = <T,>(sql: string, ...args: (string | number)[]) => d1.raw.prepare(sql).all(...args) as T[];
  const hook = (path: string, token: string, init: { method?: string; body?: unknown; cookie?: string } = {}) =>
    app.fetch(new Request(`http://x${path}`, { method: init.method ?? 'GET', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', ...(init.cookie ? { cookie: init.cookie } : {}) }, ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }) }), env, ctx);
  const create = async (input: unknown = scoutInput({ basis: 'job', jobId: JOB_ID, positionName: '' })) => AiCreateResponseSchema.parse(await (await api.post(`/api/companies/${id}/ai/jobs`, { kind: 'scout', input })).json());
  const read = async (jobId: string) => AiJobDetailSchema.parse(await (await api.get(`/api/ai/jobs/${jobId}`)).json());
  /** 発火の文から、URL と合言葉を取り出す（セッションがすること） */
  const parseFire = (text: string) => ({
    context: /context の URL（GET）: (\S+)/.exec(text)![1]!.replace('http://x', ''),
    result: /result の URL（POST）: (\S+)/.exec(text)![1]!.replace('http://x', ''),
    token: /合言葉.*: ([0-9a-f]{64})$/m.exec(text)![1]!,
  });
  const draft = (modelId: string, over: Record<string, unknown> = {}) => ({ modelId, subject: `【東京】バイリンガル法人営業のご案内（${modelId}）`, body: `{{候補者名}} 様\n\n{{企業名}} の {{担当者名}} です。ご経験を拝見し、ご連絡しました。\n・提案営業\n・導入後の活用提案`, rationale: '件名に勤務地とポジション名を置き、冒頭で送った理由に触れました。', changes: [], ...over });
  const resultBody = (over: Record<string, unknown> = {}) => ({ insight: insightJson(), drafts: SCOUT_MODELS.map((m) => draft(m.id)), ...over });

  beforeAll(async () => {
    installFakeCache();
    cookie = await sessionCookie('cs@daijob.com');
  });
  afterAll(() => uninstallFakeCache());
  beforeEach(async () => {
    d1 = createFakeD1();
    fakeScoutDs.reset();
    env = prodEnv(d1, { AI_SCOUT_ENGINE: 'session', AI_ROUTINE_ID: ROUTINE_ID, AI_ROUTINE_TOKEN: ROUTINE_TOKEN, AI_SESSION_BRANCH: 'staging' });
    const companies = AiCompaniesResponseSchema.parse(await (await api.get('/api/ai/companies')).json()).companies;
    ({ id, name } = companies[0]!);
    // 求人 123456 は企業 id のもの。仕事内容に、わざと企業名を残してある（セッションへ渡す前に {{企業名}} へ置き換わる）
    Object.assign(fakeScoutDs, {
      async job(companyId: string, jobId: string) {
        return companyId === id && jobId === JOB_ID ? sampleJob({ jobId: JOB_ID, title: 'バイリンガル法人営業（SaaS）', occupation: '営業', description: `${name}の新規開拓チームで、外資系企業への提案営業を担当します。` }) : null;
      },
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('設定: engine = session。発火の設定の有無を真偽値だけで返す（値は出さない）。既定は vertex', async () => {
    expect(scoutEngineOf({ AI_SCOUT_ENGINE: 'session' })).toBe('session');
    expect(scoutEngineOf({})).toBe('vertex');
    expect(scoutEngineOf({ AI_SCOUT_ENGINE: 'other' })).toBe('vertex');
    const text = await (await api.get('/api/ai/config')).text();
    expect(AiConfigResponseSchema.parse(JSON.parse(text))).toMatchObject({ engine: 'session', fireConfigured: true });
    expect(text).not.toContain(ROUTINE_TOKEN);
    expect(text).not.toContain(ROUTINE_ID);
    const health = await (await api.get('/api/health')).text();
    expect(JSON.parse(health).ai).toMatchObject({ engine: 'session', session: { routineId: 'ok', routineToken: 'ok' } });
    expect(health).not.toContain(ROUTINE_TOKEN);
    // Secret の貼り方のゆれ（URL ごと・Bearer つき）を吸収する
    expect(routineIdOf(`https://api.anthropic.com/v1/claude_code/routines/${ROUTINE_ID}/fire`)).toBe(ROUTINE_ID);
    expect(routineTokenOf(`Bearer ${ROUTINE_TOKEN}`)).toBe(ROUTINE_TOKEN);
    // 発火の設定が無いときは、作成は 503（保存しない・発火しない）
    env = prodEnv(d1, { AI_SCOUT_ENGINE: 'session' });
    const f = stubFire();
    expect(AiConfigResponseSchema.parse(await (await api.get('/api/ai/config')).json()).fireConfigured).toBe(false);
    const res = await api.post(`/api/companies/${id}/ai/jobs`, { kind: 'scout', input: scoutInput() });
    expect(res.status).toBe(503);
    expect(((await res.json()) as { code: string }).code).toBe('aiConfig');
    expect(f.fires).toHaveLength(0);
    expect(rows('SELECT id FROM ai_jobs')).toEqual([]);
  });

  it('作成: 保存（合言葉はハッシュだけ）→ 発火（文には ID・URL・合言葉・ブランチだけ）→ running。Vertex AI は呼ばない', async () => {
    const f = stubFire();
    const body = await create();
    expect(body).toMatchObject({ fire: 'sent', fireMessage: null, job: { kind: 'scout', companyId: id, status: 'running', sample: false, sessionUrl: SESSION_URL, result: null } });
    expect(f.other).toEqual([]);
    expect(f.fires).toHaveLength(1);
    const fire = f.fires[0]!;
    expect(fire.url).toBe(`https://api.anthropic.com/v1/claude_code/routines/${ROUTINE_ID}/fire`);
    expect(fire.authorization).toBe(`Bearer ${ROUTINE_TOKEN}`);
    expect(fire.beta).toBe('experimental-cc-routine-2026-04-01');
    // 発火の文に入るのは、ジョブの ID・機能・ブランチ・URL・合言葉だけ（入力・求人・文面・企業名は入れない）
    expect(fire.text).toContain(`- job id: ${body.job.id}`);
    expect(fire.text).toContain('- kind: scout');
    expect(fire.text).toContain('- branch: staging');
    expect(fire.text).toContain(`http://x/hook/ai/jobs/${body.job.id}/context`);
    expect(fire.text).toContain(`http://x/hook/ai/jobs/${body.job.id}/result`);
    for (const t of [name, 'バイリンガル法人営業', 'IT・通信', '提案営業']) expect(fire.text).not.toContain(t);
    const { token } = parseFire(fire.text);
    // D1: running。合言葉は平文を持たない（ハッシュと期限）。セッションへ渡す内容を一時的に置く
    const row = rows<{ status: string; token_hash: string; token_expires_at: string; session_url: string; fired_at: string; context_json: string; result_json: string | null }>('SELECT status, token_hash, token_expires_at, session_url, fired_at, context_json, result_json FROM ai_jobs WHERE id = ?', body.job.id)[0]!;
    expect(row).toMatchObject({ status: 'running', session_url: SESSION_URL, result_json: null });
    expect(row.token_hash).toBe(await hashToken(token));
    expect(JSON.stringify(row)).not.toContain(token);
    expect(new Date(row.token_expires_at).getTime() - Date.now()).toBeGreaterThan((AI_JOB_TTL_MIN - 1) * 60_000);
    expect(row.context_json).toContain('"digest"');
    expect(rows('SELECT draft_id FROM ai_scout_drafts')).toEqual([]);
    // 画面は、同じジョブを読み直す（running のまま）
    expect(await read(body.job.id)).toMatchObject({ status: 'running', sessionUrl: SESSION_URL });
    // 分析対象は、Worker が求める（依頼した企業を除く・業界・条件・言語）
    expect(fakeScoutDs.calls.benchmark).toHaveLength(1);
  });

  it('context: 合言葉が合うときだけ。求人の内容（企業名は置き換え済み）・上位の文面・3 つのモデルの作り方を返す。企業名は入らない', async () => {
    const f = stubFire();
    const body = await create(scoutInput({ basis: 'job', jobId: JOB_ID, positionName: '', filters: { ageGroups: ['30代'] }, note: 'リモート勤務を訴求したい' }));
    const u = parseFire(f.fires[0]!.text);
    // 合言葉なし・違う合言葉・形の違う合言葉・違うジョブ → 一律 401（理由を返さない）。ログイン済みの Cookie があっても同じ
    for (const t of ['', 'f'.repeat(64), 'xyz']) expect((await hook(u.context, t)).status).toBe(401);
    expect((await hook(u.context, 'f'.repeat(64), { cookie })).status).toBe(401);
    expect((await hook(u.context.replace(body.job.id, 'abcdefghij0123456789'), u.token)).status).toBe(401);
    const res = await hook(u.context, u.token);
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('private, no-store');
    const text = await res.text();
    expect(text).not.toContain(name);
    expect(text).not.toContain(u.token);
    const c = JSON.parse(text) as { jobId: string; kind: string; guide: string; request: { purpose: string; lang: string; industry: string; conditions: { label: string; values: string[] }[]; note: string; original: unknown }; job: { title: string; description: string } | null; analysis: { scope: string; templatesAnalyzed: number; statsText: string; templates: { rank: number; subject: string; body: string; ratePct: number }[] }; models: { id: string; label: string; version: number; playbook: string }[]; limits: { bodyMax: number } };
    expect(c).toMatchObject({ jobId: body.job.id, kind: 'scout', guide: 'ai/scout/guide.md', request: { purpose: 'template', lang: 'ja', industry: 'IT・通信', note: 'リモート勤務を訴求したい', original: null }, limits: { bodyMax: SCOUT_BODY_MAX } });
    expect(c.request.conditions).toEqual([{ label: '年齢層', values: ['30代'] }]);
    expect(c.job).toMatchObject({ title: 'バイリンガル法人営業（SaaS）' });
    expect(c.job!.description).toContain('{{企業名}}の新規開拓チーム');
    expect(c.analysis.templates.length).toBeGreaterThan(0);
    expect(c.analysis.templates[0]).toMatchObject({ rank: 1 });
    expect(c.analysis.statsText.length).toBeGreaterThan(10);
    expect(c.models.map((m) => m.id)).toEqual(['a', 'b', 'c']);
    for (const m of c.models) expect(m.playbook.length).toBeGreaterThan(50);
    // ほかのパスは 404
    expect((await hook(`/hook/ai/jobs/${body.job.id}/other`, u.token)).status).toBe(404);
  });

  it('result: 形を確かめて保存 → done。3 案がモデルごとに入り、企業名は {{企業名}} に置き換わる。合言葉は失効し、渡した内容は消える', async () => {
    const f = stubFire();
    const body = await create();
    const u = parseFire(f.fires[0]!.text);
    // 形が違う（余計な項目・無いモデル・重複・長すぎ・連絡先）→ 400 と、どこが違うか。合言葉は残る（直して送り直せる）
    const bad = async (b: unknown) => {
      const r = await hook(u.result, u.token, { method: 'POST', body: b });
      expect(r.status).toBe(400);
      return ((await r.json()) as { details: { path: string }[] }).details.map((d) => d.path);
    };
    expect(await bad({ drafts: [draft('a')] })).toContain('insight');
    expect(await bad(resultBody({ extra: 1 }))).toEqual(['']);
    expect(await bad(resultBody({ drafts: [draft('z')] }))).toEqual(['drafts.0.modelId']);
    expect(await bad(resultBody({ drafts: [draft('a'), draft('a')] }))).toEqual(['drafts.1.modelId']);
    expect(await bad(resultBody({ drafts: [draft('a', { body: 'あ'.repeat(SCOUT_BODY_MAX + 1) })] }))).toEqual(['drafts.0.body']);
    expect(await bad(resultBody({ drafts: [draft('a'), draft('b', { body: '詳しくは 03-1234-5678 まで。' })] }))).toEqual(['drafts.1']);
    expect((await hook(u.result, u.token, { method: 'POST', body: undefined })).status).toBe(400);
    expect((await read(body.job.id)).status).toBe('running');
    // 違う合言葉では受け取らない
    expect((await hook(u.result, 'f'.repeat(64), { method: 'POST', body: resultBody() })).status).toBe(401);
    // 正しい結果（b 案に、わざと企業名と URL を入れる → 置き換わる）
    const ok = await hook(u.result, u.token, { method: 'POST', body: resultBody({ drafts: [draft('c'), draft('a'), draft('b', { body: `{{候補者名}} 様\n${name} の採用担当です。詳しくは https://example.com/jobs/1 をご覧ください。` })] }) });
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({ ok: true, status: 'done', drafts: 3 });
    const job = await read(body.job.id);
    expect(job.status).toBe('done');
    const r = ScoutResultSchema.parse(job.result);
    expect(r.drafts.map((d) => d.modelId)).toEqual(['a', 'b', 'c']);
    expect(r.drafts.map((d) => d.modelLabel)).toEqual(SCOUT_MODELS.map((m) => m.label));
    expect(r.drafts[1]!.body).toBe('{{候補者名}} 様\n{{企業名}} の採用担当です。詳しくは {{URL}} をご覧ください。');
    expect(JSON.stringify(r)).not.toContain(name);
    expect(r.insight).toEqual(insightJson());
    expect(r.target).toMatchObject({ basis: 'job', job: { jobId: JOB_ID } });
    expect(r.basis.templates).toBeGreaterThan(0);
    expect(r.tokens).toBe(0);
    expect(r.summary).toContain('求人');
    // D1: 案はモデルごとに 1 行（engine = セッション）。合言葉・渡した内容は消える。監査ログは ai-session
    expect(rows<{ model_id: string; engine: string }>('SELECT model_id, engine FROM ai_scout_drafts ORDER BY model_id')).toEqual(['a', 'b', 'c'].map((m) => ({ model_id: m, engine: SESSION_ENGINE_LABEL })));
    expect(rows('SELECT token_hash, token_expires_at, context_json FROM ai_jobs WHERE id = ?', body.job.id)).toEqual([{ token_hash: null, token_expires_at: null, context_json: null }]);
    expect(rows<{ actor_email: string }>("SELECT actor_email FROM audit_log WHERE entity = 'ai_jobs' AND action = 'update'").map((x) => x.actor_email)).toEqual(['ai-session']);
    // 2 度は受け取らない・もう読めない（合言葉は失効）
    expect((await hook(u.result, u.token, { method: 'POST', body: resultBody() })).status).toBe(401);
    expect((await hook(u.context, u.token)).status).toBe(401);
    // 選ぶ（フィードバック）は、Vertex AI の方式と同じに使える
    const chosen = await api.put(`/api/ai/jobs/${body.job.id}/scout/choice`, { draftId: r.drafts[0]!.draftId, comment: '' });
    expect(chosen.status).toBe(200);
    expect(f.other).toEqual([]);
  });

  it('添削: 元の文面を context で渡し、変更点（changes）を受け取る。作れなかったモデルは注意に出る', async () => {
    const f = stubFire();
    const body = await create(scoutReviewInput());
    const u = parseFire(f.fires[0]!.text);
    const c = (await (await hook(u.context, u.token)).json()) as { request: { purpose: string; original: { subject: string; body: string } | null }; job: unknown };
    expect(c.request.purpose).toBe('review');
    expect(c.request.original?.subject).toBe('【営業職】ご経験を拝見しました');
    expect(c.job).toBeNull();
    const ok = await hook(u.result, u.token, { method: 'POST', body: resultBody({ drafts: [draft('a', { changes: ['件名に勤務地を入れました'] }), draft('b')] }) });
    expect(ok.status).toBe(200);
    const r = ScoutResultSchema.parse((await read(body.job.id)).result);
    expect(r.drafts.map((d) => d.modelId)).toEqual(['a', 'b']);
    expect(r.drafts[0]!.changes).toEqual(['件名に勤務地を入れました']);
    expect(r.warnings).toEqual([`${SCOUT_MODELS[2]!.label} は案を作れませんでした`]);
  });

  it('失敗: セッションが失敗を返す → failed。発火できない → failed（理由つき・値は出さない）。期限切れ・会員 ID からの作成・停止中', async () => {
    let f = stubFire();
    const a = await create();
    const u = parseFire(f.fires[0]!.text);
    expect((await hook(u.result, u.token, { method: 'POST', body: { ok: false, error: '上位の文面が 0 件でした' } })).status).toBe(200);
    expect(await read(a.job.id)).toMatchObject({ status: 'failed', error: '上位の文面が 0 件でした' });
    expect((await hook(u.context, u.token)).status).toBe(401);
    // 発火できない（トークンが違う）→ failed で残り、理由を返す。トークンは出さない
    f = stubFire(() => new Response(JSON.stringify({ type: 'error', error: { type: 'authentication_error', message: `invalid ${ROUTINE_TOKEN}` } }), { status: 401 }));
    const b = await create();
    expect(b.fire).toBe('failed');
    expect(b.fireMessage).toContain('HTTP 401');
    expect(b.fireMessage).not.toContain(ROUTINE_TOKEN);
    expect(b.job.status).toBe('failed');
    expect(rows<{ status: string; token_hash: string | null; context_json: string | null }>('SELECT status, token_hash, context_json FROM ai_jobs WHERE id = ?', b.job.id)).toEqual([{ status: 'failed', token_hash: null, context_json: null }]);
    // 期限切れ: running のまま期限を過ぎたら、failed（期限切れ）として読み、合言葉も通らない
    f = stubFire();
    const cjob = await create();
    const uc = parseFire(f.fires[0]!.text);
    d1.raw.prepare("UPDATE ai_jobs SET token_expires_at = '2020-01-01T00:00:00.000Z' WHERE id = ?").run(cjob.job.id);
    expect((await hook(uc.context, uc.token)).status).toBe(401);
    expect(await read(cjob.job.id)).toMatchObject({ status: 'failed', error: '時間内に結果が返りませんでした（期限切れ）' });
    // 会員 ID からの作成は、この方式では使えない（開けてあっても 400。保存しない・発火しない）
    env = { ...env, AI_SCOUT_MEMBER: '1' };
    f = stubFire();
    const m = await api.post(`/api/companies/${id}/ai/jobs`, { kind: 'scout', input: scoutInput({ basis: 'member', memberId: '20001' }) });
    expect(m.status).toBe(400);
    expect(f.fires).toHaveLength(0);
    // 分析に使える送信実績が無い → failed（発火しない）
    fakeScoutDs.state.benchmark = null;
    const nb = await create(scoutInput());
    expect(nb).toMatchObject({ fire: 'failed', job: { status: 'failed' } });
    expect(f.fires).toHaveLength(0);
    // AI 機能が停止中は、セッションの入口も 503
    env = { ...env, AI_ENABLED: '0' };
    expect((await hook(uc.context, uc.token)).status).toBe(503);
    expect((await hook(uc.result, uc.token, { method: 'POST', body: resultBody() })).status).toBe(503);
  });

  it('発火の文・合言葉の道具: ブランチ名は決まった形だけ、比較は定数時間', () => {
    expect(safeBranch('staging')).toBe('staging');
    expect(safeBranch('claude/x-1')).toBe('claude/x-1');
    for (const b of ['', null, undefined, 'a b', 'a;rm -rf /', '../x', 'x\ny']) expect(safeBranch(b as string)).toBeNull();
    const t = buildAiFireText({ jobId: 'abcdefghij0123456789', kind: 'scout', hookBase: 'https://example.workers.dev/', token: 'a'.repeat(64), now: new Date('2026-12-02T00:00:00Z'), branch: 'x y' });
    expect(t).not.toContain('branch:');
    expect(t).toContain('https://example.workers.dev/hook/ai/jobs/abcdefghij0123456789/context');
    expect(timingSafeEqual('abc', 'abc')).toBe(true);
    expect(timingSafeEqual('abc', 'abd')).toBe(false);
    expect(timingSafeEqual('abc', 'abcd')).toBe(false);
  });
});
