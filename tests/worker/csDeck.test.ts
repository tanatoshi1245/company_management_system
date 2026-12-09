import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import app from '../../src/worker/index';
import { baseEnv, ctx, googleEnv } from '../helpers/env';
import { jsonHeaders, sessionCookie } from '../helpers/login';
import { createFakeD1 } from '../helpers/fakeD1';
import { installFakeCache, uninstallFakeCache } from '../helpers/fakeCache';
import { BoardResponseSchema } from '../../src/shared/schema/board';
import { MetaResponseSchema } from '../../src/shared/schema/me';
import { CsDeckSavedResponseSchema, emptyCsDeckInput, type CsDeckInput } from '../../src/shared/csDeck/schema';
import { csDeckEnabled } from '../../src/worker/csDeck/enabled';
import type { Env } from '../../src/worker/env';

/** 月次レポートの入力の保存（/api/companies/:id/cs-deck/:month）と、出す環境の切り替え */
describe('/api/companies/:id/cs-deck（月次レポートの入力）', () => {
  let env: Env;
  let d1: ReturnType<typeof createFakeD1>;
  let cookie: string;
  let id: string;
  const month = '2026-11';
  const input: CsDeckInput = {
    ...emptyCsDeckInput(),
    hearingDate: '2026-11-28',
    selection: [{ position: 'ソフトウェアエンジニア', stage: '二次面接', count: 2, note: '12 月に最終面接' }],
    good: ['応募件数が前月比 +15%（13 → 15 件）に増えました'],
    improve: ['スカウトの送信がありませんでした'],
    strategy: [{ title: 'スカウト送信の強化', action: '毎週 13 通を目安に送信します', goal: 'スカウト送信 50 通' }],
    contract: { include: 'on', price: '660,000 円（税込）', note: '同じ内容でのご更新' },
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
    expect((await get(`/companies/${id}/cs-deck/${month}`, prod)).status).toBe(404);
    expect((await put(`/companies/${id}/cs-deck/${month}`, input, prod)).status).toBe(404);
    expect(d1.raw.prepare('SELECT COUNT(*) AS n FROM cs_decks').get()).toEqual({ n: 0 });
  });

  it('保存 → 読み出し → 上書き。D1 の行と、同じ batch の監査ログ（前後の内容つき）', async () => {
    const empty = CsDeckSavedResponseSchema.parse(await (await get(`/companies/${id}/cs-deck/${month}`)).json());
    expect(empty).toEqual({ companyId: id, month, input: null, updatedBy: null, updatedAt: null });

    const created = await put(`/companies/${id}/cs-deck/${month}`, input);
    expect(created.status).toBe(201);
    const saved = CsDeckSavedResponseSchema.parse(await (await get(`/companies/${id}/cs-deck/${month}`)).json());
    expect(saved.input).toEqual(input);
    expect(saved.updatedBy).toBe('cs@daijob.com');
    // ほかの月・ほかの企業には出ない
    expect(CsDeckSavedResponseSchema.parse(await (await get(`/companies/${id}/cs-deck/2026-10`)).json()).input).toBeNull();

    const next = { ...input, good: [...input.good, '新しく 2 件の求人を掲載しました'] };
    expect((await put(`/companies/${id}/cs-deck/${month}`, next)).status).toBe(200);
    expect(d1.raw.prepare('SELECT COUNT(*) AS n FROM cs_decks').get()).toEqual({ n: 1 });
    const audit = d1.raw.prepare("SELECT action, entity, entity_id, company_id, actor_email, before_json, after_json FROM audit_log WHERE entity = 'cs_decks' ORDER BY id").all() as { action: string; entity_id: string; company_id: number; actor_email: string; before_json: string | null; after_json: string }[];
    expect(audit.map((a) => a.action)).toEqual(['create', 'update']);
    expect(audit[0]).toMatchObject({ entity_id: `${id}:${month}`, company_id: Number(id), actor_email: 'cs@daijob.com', before_json: null });
    expect(JSON.parse(audit[1].before_json!)).toEqual(input);
    expect(JSON.parse(audit[1].after_json)).toEqual(next);
  });

  it('入力の検証（知らない項目・上限超え・月の形）、無い企業は 404、ログインしていない人は書けない', async () => {
    expect((await put(`/companies/${id}/cs-deck/${month}`, { ...input, extra: 1 })).status).toBe(400);
    expect((await put(`/companies/${id}/cs-deck/${month}`, { ...input, good: ['a'.repeat(200)] })).status).toBe(400);
    // URL の企業 ID・月の形が違うものは、無いものとして返す（このアプリの決まり）
    expect((await put(`/companies/${id}/cs-deck/2026-13`, input)).status).toBe(404);
    expect((await put(`/companies/abc/cs-deck/${month}`, input)).status).toBe(404);
    expect((await put(`/companies/999999999/cs-deck/${month}`, input)).status).toBe(404);
    // モックの仮の利用者（Google ログインなし）は読めるが、書けない
    const mock: Env = { ...baseEnv, APP_ENV: 'staging', CMS_DB: d1 as unknown as D1Database };
    expect((await app.fetch(new Request(`http://x/api/companies/${id}/cs-deck/${month}`), mock, ctx)).status).toBe(200);
    expect((await app.fetch(new Request(`http://x/api/companies/${id}/cs-deck/${month}`, { method: 'PUT', headers: jsonHeaders(), body: JSON.stringify(input) }), mock, ctx)).status).toBe(403);
    expect(d1.raw.prepare('SELECT COUNT(*) AS n FROM cs_decks').get()).toEqual({ n: 0 });
  });

  it('形が今のスキーマに合わない行（古い版）は、保存が無いものとして返す。表が無い D1 でもページは開ける', async () => {
    d1.raw.prepare('INSERT INTO cs_decks (company_id, month, input_json, updated_by, updated_at) VALUES (?, ?, ?, ?, ?)').run(Number(id), month, '{"v":0}', 'x@daijob.com', '2026-11-30T00:00:00.000Z');
    expect(CsDeckSavedResponseSchema.parse(await (await get(`/companies/${id}/cs-deck/${month}`)).json()).input).toBeNull();
    d1.raw.exec('DROP TABLE cs_decks');
    const res = await get(`/companies/${id}/cs-deck/${month}`);
    expect(res.status).toBe(200);
    expect(CsDeckSavedResponseSchema.parse(await res.json()).input).toBeNull();
  });
});
