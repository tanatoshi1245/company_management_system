import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import app from '../../src/worker/index';
import { baseEnv, ctx, googleEnv } from '../helpers/env';
import { jsonHeaders, sessionCookie } from '../helpers/login';
import { createFakeD1 } from '../helpers/fakeD1';
import { installFakeCache, uninstallFakeCache } from '../helpers/fakeCache';
import { BoardResponseSchema } from '../../src/shared/schema/board';
import { MetaResponseSchema } from '../../src/shared/schema/me';
import { CsDeckInputSchema, CsDeckSavedResponseSchema, emptyCsDeckInput, type CsDeckInput } from '../../src/shared/csDeck/schema';
import { csDeckEnabled } from '../../src/worker/csDeck/enabled';
import type { Env } from '../../src/worker/env';

/** 月次レポートの入力の保存（/api/companies/:id/cs-deck/:month/:scene）と、出す環境の切り替え */
describe('/api/companies/:id/cs-deck（月次レポートの入力）', () => {
  let env: Env;
  let d1: ReturnType<typeof createFakeD1>;
  let cookie: string;
  let id: string;
  const month = '2026-11';
  const input: CsDeckInput = {
    ...emptyCsDeckInput(),
    hearingDate: '2026-11-28',
    questions: ['現在の選考の進み具合をお聞かせください'],
    selection: [{ position: 'ソフトウェアエンジニア', stage: '二次面接', count: 2, note: '12 月に最終面接' }],
    facts: ['応募件数が前月比 +15%（13 → 15 件）に増えました'],
    issues: ['スカウトの送信がありませんでした'],
    strategy: [{ title: 'スカウト送信の強化', action: '毎週 13 通を目安に送信します', when: '毎週', goal: 'スカウト送信 50 通' }],
    requests: ['注力したいポジションの共有'],
  };
  const renewalInput: CsDeckInput = {
    ...emptyCsDeckInput('en'),
    kind: 'prepaid',
    plans: [{ name: 'Plan A', term: '12 months', jobs: '50 jobs', scouts: '100 / month', extras: '', price: '¥1,200,000' }],
    schedule: { feedbackBy: '2027-01-15', applyBy: '', note: '' },
    add: ['review.options'],
    order: ['cover', 'review.monthly', 'plan.contract', 'renewal.schedule'],
  };
  beforeAll(async () => {
    installFakeCache();
    cookie = await sessionCookie('cs@daijob.com');
  });
  afterAll(() => uninstallFakeCache());
  beforeEach(async () => {
    d1 = createFakeD1();
    env = { ...googleEnv, APP_ENV: 'staging', CMS_DB: d1 as unknown as D1Database };
    const board = BoardResponseSchema.parse(await (await app.fetch(new Request(`http://x/api/board?month=${month}`, { headers: { cookie } }), env, ctx)).json());
    id = board.companies[0].id;
  });
  const get = (path: string, e: Env = env) => app.fetch(new Request(`http://x/api${path}`, { headers: { cookie } }), e, ctx);
  const put = (path: string, body: unknown, e: Env = env, c = cookie) => app.fetch(new Request(`http://x/api${path}`, { method: 'PUT', headers: jsonHeaders({ cookie: c }), body: JSON.stringify(body) }), e, ctx);
  const saved = async (path: string) => CsDeckSavedResponseSchema.parse(await (await get(path)).json());

  it('出す環境: 未設定なら本番以外（テスト環境・プレビュー）。CS_DECK_ENABLED = 1 / 0 で上書き。出していない環境では入口ごと 404', async () => {
    expect(csDeckEnabled({ APP_ENV: 'staging' })).toBe(true);
    expect(csDeckEnabled({ APP_ENV: 'production' })).toBe(false);
    expect(csDeckEnabled({})).toBe(false);
    expect(csDeckEnabled({ APP_ENV: 'preview' })).toBe(true);
    expect(csDeckEnabled({ APP_ENV: 'preview', CS_DECK_ENABLED: '0' })).toBe(false);
    expect(csDeckEnabled({ APP_ENV: 'production', CS_DECK_ENABLED: '1' })).toBe(true);
    expect(csDeckEnabled({ APP_ENV: 'staging', CS_DECK_ENABLED: '0' })).toBe(false);

    const meta = async (e: Env) => MetaResponseSchema.parse(await (await get('/meta', e)).json());
    expect((await meta(env)).csDeck).toBe(true);
    const prod: Env = { ...env, APP_ENV: 'production' };
    expect((await meta(prod)).csDeck).toBe(false);
    // 切り分け用: /api/health にも、環境の名前と、出しているかが出る
    expect(await (await get('/health', env)).json()).toMatchObject({ appEnv: 'staging', csDeck: true });
    expect(await (await get('/health', prod)).json()).toMatchObject({ appEnv: 'production', csDeck: false });
    expect((await get(`/companies/${id}/cs-deck/${month}/regular`, prod)).status).toBe(404);
    expect((await put(`/companies/${id}/cs-deck/${month}/regular`, input, prod)).status).toBe(404);
    expect(d1.raw.prepare('SELECT COUNT(*) AS n FROM cs_decks').get()).toEqual({ n: 0 });
  });

  it('保存 → 読み出し → 上書き。D1 の行と、同じ batch の監査ログ（前後の内容つき）', async () => {
    expect(await saved(`/companies/${id}/cs-deck/${month}/regular`)).toEqual({ companyId: id, month, scene: 'regular', input: null, updatedBy: null, updatedAt: null });

    const created = await put(`/companies/${id}/cs-deck/${month}/regular`, input);
    expect(created.status).toBe(201);
    expect(CsDeckSavedResponseSchema.parse(await created.json())).toMatchObject({ companyId: id, month, scene: 'regular', input, updatedBy: 'cs@daijob.com' });
    const got = await saved(`/companies/${id}/cs-deck/${month}/regular`);
    expect(got.input).toEqual(input);
    expect(got.updatedBy).toBe('cs@daijob.com');
    // ほかの月には出ない
    expect((await saved(`/companies/${id}/cs-deck/2026-10/regular`)).input).toBeNull();

    const next = { ...input, facts: [...input.facts, '新しく 2 件の求人を掲載しました'] };
    expect((await put(`/companies/${id}/cs-deck/${month}/regular`, next)).status).toBe(200);
    expect(d1.raw.prepare('SELECT COUNT(*) AS n FROM cs_decks').get()).toEqual({ n: 1 });
    const audit = d1.raw.prepare("SELECT action, entity, entity_id, company_id, actor_email, before_json, after_json FROM audit_log WHERE entity = 'cs_decks' ORDER BY id").all() as { action: string; entity_id: string; company_id: number; actor_email: string; before_json: string | null; after_json: string }[];
    expect(audit.map((a) => a.action)).toEqual(['create', 'update']);
    expect(audit[0]).toMatchObject({ entity_id: `${id}:${month}:regular`, company_id: Number(id), actor_email: 'cs@daijob.com', before_json: null });
    expect(JSON.parse(audit[1].before_json!)).toEqual(input);
    expect(JSON.parse(audit[1].after_json)).toEqual(next);
  });

  it('場面（定例 / 更新）ごとに別の行で持つ: 同じ月に、両方の資料を作れる', async () => {
    expect((await put(`/companies/${id}/cs-deck/${month}/regular`, input)).status).toBe(201);
    // 定例を保存しても、更新は空のまま
    expect((await saved(`/companies/${id}/cs-deck/${month}/renewal`)).input).toBeNull();
    expect((await put(`/companies/${id}/cs-deck/${month}/renewal`, renewalInput)).status).toBe(201);
    expect((await saved(`/companies/${id}/cs-deck/${month}/renewal`)).input).toEqual(renewalInput);
    expect((await saved(`/companies/${id}/cs-deck/${month}/regular`)).input).toEqual(input);
    expect(d1.raw.prepare('SELECT scene FROM cs_decks ORDER BY scene').all()).toEqual([{ scene: 'regular' }, { scene: 'renewal' }]);
    const ids = (d1.raw.prepare("SELECT entity_id FROM audit_log WHERE entity = 'cs_decks' ORDER BY id").all() as { entity_id: string }[]).map((a) => a.entity_id);
    expect(ids).toEqual([`${id}:${month}:regular`, `${id}:${month}:renewal`]);
  });

  it('入力の検証（知らない項目・上限超え・古い版・月と場面の形）、無い企業は 404、ログインしていない人は書けない', async () => {
    expect((await put(`/companies/${id}/cs-deck/${month}/regular`, { ...input, extra: 1 })).status).toBe(400);
    expect((await put(`/companies/${id}/cs-deck/${month}/regular`, { ...input, facts: ['a'.repeat(200)] })).status).toBe(400);
    expect((await put(`/companies/${id}/cs-deck/${month}/regular`, { ...input, lang: 'fr' })).status).toBe(400);
    // 古い版（v1）の形では保存できない（読むときだけ読み替える）
    expect((await put(`/companies/${id}/cs-deck/${month}/regular`, { v: 1, hearingDate: '', selection: [], good: [], improve: [], strategy: [], contract: { include: 'auto', price: '', note: '' }, omit: [] })).status).toBe(400);
    // URL の企業 ID・月・場面の形が違うものは、無いものとして返す（このアプリの決まり）
    expect((await put(`/companies/${id}/cs-deck/2026-13/regular`, input)).status).toBe(404);
    expect((await put(`/companies/${id}/cs-deck/${month}/other`, input)).status).toBe(404);
    expect((await get(`/companies/${id}/cs-deck/${month}/other`)).status).toBe(404);
    expect((await put(`/companies/${id}/cs-deck/${month}`, input)).status).toBe(404);
    expect((await put(`/companies/abc/cs-deck/${month}/regular`, input)).status).toBe(404);
    expect((await put(`/companies/999999999/cs-deck/${month}/regular`, input)).status).toBe(404);
    // モックの仮の利用者（Google ログインなし）は読めるが、書けない
    const mock: Env = { ...baseEnv, APP_ENV: 'staging', CMS_DB: d1 as unknown as D1Database };
    expect((await app.fetch(new Request(`http://x/api/companies/${id}/cs-deck/${month}/regular`), mock, ctx)).status).toBe(200);
    expect((await app.fetch(new Request(`http://x/api/companies/${id}/cs-deck/${month}/regular`, { method: 'PUT', headers: jsonHeaders(), body: JSON.stringify(input) }), mock, ctx)).status).toBe(403);
    expect(d1.raw.prepare('SELECT COUNT(*) AS n FROM cs_decks').get()).toEqual({ n: 0 });
  });

  it('古い版（v1）の行は読み替えて返す（良かった点 → 現状、改善できる点 → 課題）。上書きすると、監査ログの「前」も読み替えた形', async () => {
    const v1 = { v: 1, hearingDate: '2026-11-28', selection: [], good: ['応募が増えました'], improve: ['スカウトの送信がありませんでした'], strategy: [{ title: '施策', action: '動き', goal: '' }], contract: { include: 'auto', price: '660,000 円', note: '' }, omit: ['review.trend'] };
    d1.raw.prepare('INSERT INTO cs_decks (company_id, month, scene, input_json, updated_by, updated_at) VALUES (?, ?, ?, ?, ?, ?)').run(Number(id), month, 'regular', JSON.stringify(v1), 'x@daijob.com', '2026-11-30T00:00:00.000Z');
    const got = await saved(`/companies/${id}/cs-deck/${month}/regular`);
    expect(got.input).toMatchObject({ v: 2, lang: 'ja', facts: ['応募が増えました'], issues: ['スカウトの送信がありませんでした'], strategy: [{ title: '施策', action: '動き', when: '', goal: '' }], omit: ['review.trend'] });
    expect(CsDeckInputSchema.safeParse(got.input).success).toBe(true);
    expect(got.updatedBy).toBe('x@daijob.com');
    expect((await put(`/companies/${id}/cs-deck/${month}/regular`, input)).status).toBe(200);
    const audit = d1.raw.prepare("SELECT action, before_json FROM audit_log WHERE entity = 'cs_decks'").get() as { action: string; before_json: string };
    expect(audit.action).toBe('update');
    expect(JSON.parse(audit.before_json)).toMatchObject({ v: 2, facts: ['応募が増えました'] });
  });

  it('どの版の形にも合わない行は、保存が無いものとして返す。表・場面の列が無い D1 でもページは開ける', async () => {
    d1.raw.prepare('INSERT INTO cs_decks (company_id, month, scene, input_json, updated_by, updated_at) VALUES (?, ?, ?, ?, ?, ?)').run(Number(id), month, 'regular', '{"v":0}', 'x@daijob.com', '2026-11-30T00:00:00.000Z');
    expect((await saved(`/companies/${id}/cs-deck/${month}/regular`)).input).toBeNull();
    d1.raw.exec('DROP TABLE cs_decks');
    // 0008 の前（場面の列が無い表）
    d1.raw.exec('CREATE TABLE cs_decks (company_id INTEGER NOT NULL, month TEXT NOT NULL, input_json TEXT NOT NULL, updated_by TEXT NOT NULL, updated_at TEXT NOT NULL, PRIMARY KEY (company_id, month))');
    const old = await get(`/companies/${id}/cs-deck/${month}/regular`);
    expect(old.status).toBe(200);
    expect(CsDeckSavedResponseSchema.parse(await old.json()).input).toBeNull();
    d1.raw.exec('DROP TABLE cs_decks');
    const res = await get(`/companies/${id}/cs-deck/${month}/renewal`);
    expect(res.status).toBe(200);
    expect(CsDeckSavedResponseSchema.parse(await res.json()).input).toBeNull();
  });

  it('マイグレーション 0008: それまでの行（企業 × 月）は「定例」として引き継ぐ', async () => {
    const fs = await import('node:fs');
    const sql = fs.readFileSync(new URL('../../d1/migrations/0008_cs_decks_scene.sql', import.meta.url), 'utf8');
    d1.raw.exec('DROP TABLE cs_decks');
    d1.raw.exec("CREATE TABLE cs_decks (company_id INTEGER NOT NULL, month TEXT NOT NULL CHECK (month GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]'), input_json TEXT NOT NULL, updated_by TEXT NOT NULL, updated_at TEXT NOT NULL, PRIMARY KEY (company_id, month))");
    d1.raw.prepare('INSERT INTO cs_decks (company_id, month, input_json, updated_by, updated_at) VALUES (?, ?, ?, ?, ?)').run(Number(id), month, JSON.stringify(input), 'x@daijob.com', '2026-11-30T00:00:00.000Z');
    d1.raw.exec(sql);
    expect(d1.raw.prepare('SELECT company_id, month, scene, updated_by FROM cs_decks').all()).toEqual([{ company_id: Number(id), month, scene: 'regular', updated_by: 'x@daijob.com' }]);
    expect((await saved(`/companies/${id}/cs-deck/${month}/regular`)).input).toEqual(input);
    expect(() => d1.raw.prepare('INSERT INTO cs_decks (company_id, month, scene, input_json, updated_by, updated_at) VALUES (?, ?, ?, ?, ?, ?)').run(Number(id), month, 'other', '{}', 'x', 'x')).toThrow();
  });
});
