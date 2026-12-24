import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import app from '../../src/worker/index';
import { baseEnv, ctx, googleEnv } from '../helpers/env';
import { jsonHeaders, sessionCookie } from '../helpers/login';
import { createFakeD1 } from '../helpers/fakeD1';
import { installFakeCache, uninstallFakeCache } from '../helpers/fakeCache';
import { BoardResponseSchema } from '../../src/shared/schema/board';
import { NotebookResponseSchema } from '../../src/shared/schema/notebook';
import { MeResponseSchema } from '../../src/shared/schema/me';
import { notebookAllowed } from '../../src/worker/services/notebookAccess';
import type { Env } from '../../src/worker/env';

/** 企業ごとの NotebookLM のリンク（/api/companies/:id/notebook）の保存・読み出し・削除と、見られる人の絞り込み（NOTEBOOK_ALLOWED_EMAILS） */
describe('/api/companies/:id/notebook（NotebookLM のリンク）', () => {
  let env: Env;
  let d1: ReturnType<typeof createFakeD1>;
  let cookie: string;
  let id: string;
  let other: string;
  const url = 'https://notebooklm.google.com/notebook/0a1b2c3d-4e5f-6789-abcd-ef0123456789';
  const url2 = 'https://notebooklm.google.com/notebook/ffffffff-0000-1111-2222-333333333333';
  beforeAll(async () => {
    installFakeCache();
    cookie = await sessionCookie('cs@daijob.com');
  });
  afterAll(() => uninstallFakeCache());
  beforeEach(async () => {
    d1 = createFakeD1();
    env = { ...googleEnv, CMS_DB: d1 as unknown as D1Database, NOTEBOOK_ALLOWED_EMAILS: 'cs@daijob.com' };
    const board = BoardResponseSchema.parse(await (await app.fetch(new Request('http://x/api/board?month=2026-11', { headers: { cookie } }), env, ctx)).json());
    id = board.companies[0].id;
    other = board.companies[1].id;
  });
  const get = (path: string, e: Env = env) => app.fetch(new Request(`http://x/api${path}`, { headers: { cookie } }), e, ctx);
  const send = (method: 'PUT' | 'DELETE', path: string, body?: unknown, e: Env = env) =>
    app.fetch(new Request(`http://x/api${path}`, { method, headers: jsonHeaders({ cookie }), body: body === undefined ? undefined : JSON.stringify(body) }), e, ctx);
  const saved = async (path: string) => NotebookResponseSchema.parse(await (await get(path)).json());
  const rows = () => d1.raw.prepare('SELECT company_id, url, updated_by FROM company_notebooks ORDER BY company_id').all();

  it('登録 → 読み出し → 変更 → 削除。D1 の行と、同じ batch の監査ログ（前後の URL つき）。本番の設定でも使える', async () => {
    expect(await saved(`/companies/${id}/notebook`)).toEqual({ companyId: id, url: null, defaultUrl: null, registrable: true, updatedBy: null, updatedAt: null });

    // 付け足し（?authuser）は落として保存する
    const created = await send('PUT', `/companies/${id}/notebook`, { url: `${url}?authuser=1` });
    expect(created.status).toBe(201);
    expect(NotebookResponseSchema.parse(await created.json())).toMatchObject({ companyId: id, url, updatedBy: 'cs@daijob.com' });
    expect(await saved(`/companies/${id}/notebook`)).toMatchObject({ url, updatedBy: 'cs@daijob.com' });
    // ほかの企業には出ない
    expect((await saved(`/companies/${other}/notebook`)).url).toBeNull();

    expect((await send('PUT', `/companies/${id}/notebook`, { url: url2 })).status).toBe(200);
    expect(rows()).toEqual([{ company_id: Number(id), url: url2, updated_by: 'cs@daijob.com' }]);

    const removed = await send('DELETE', `/companies/${id}/notebook`);
    expect(removed.status).toBe(200);
    expect(NotebookResponseSchema.parse(await removed.json())).toEqual({ companyId: id, url: null, defaultUrl: null, registrable: true, updatedBy: null, updatedAt: null });
    expect(rows()).toEqual([]);
    // 登録が無いときの削除は、何も起きない（監査ログも増えない）
    expect((await send('DELETE', `/companies/${id}/notebook`)).status).toBe(200);

    const audit = d1.raw.prepare("SELECT action, entity_id, company_id, actor_email, before_json, after_json FROM audit_log WHERE entity = 'company_notebooks' ORDER BY id").all() as { action: string; entity_id: string; company_id: number; actor_email: string; before_json: string | null; after_json: string | null }[];
    expect(audit.map((a) => a.action)).toEqual(['create', 'update', 'delete']);
    expect(audit[0]).toMatchObject({ entity_id: id, company_id: Number(id), actor_email: 'cs@daijob.com', before_json: null });
    expect(JSON.parse(audit[0].after_json!)).toEqual({ url });
    expect(JSON.parse(audit[1].before_json!)).toEqual({ url });
    expect(JSON.parse(audit[1].after_json!)).toEqual({ url: url2 });
    expect(JSON.parse(audit[2].before_json!)).toEqual({ url: url2 });
    expect(audit[2].after_json).toBeNull();

    // 出す環境の切り替えは無い（本番の設定でも同じ）
    const prod: Env = { ...env, APP_ENV: 'production' };
    expect((await send('PUT', `/companies/${id}/notebook`, { url }, prod)).status).toBe(201);
    expect((NotebookResponseSchema.parse(await (await get(`/companies/${id}/notebook`, prod)).json())).url).toBe(url);
  });

  it('URL の検証: NotebookLM のノートブックの URL だけ。知らない項目・無い企業・形の違う ID は通さない', async () => {
    for (const bad of ['https://example.com/notebook/abc', 'http://notebooklm.google.com/notebook/abc', 'javascript:alert(1)', 'https://notebooklm.google.com.example.com/notebook/abc', 'https://notebooklm.google.com/', '']) {
      expect((await send('PUT', `/companies/${id}/notebook`, { url: bad })).status, bad).toBe(400);
    }
    expect((await send('PUT', `/companies/${id}/notebook`, { url, extra: 1 })).status).toBe(400);
    expect((await send('PUT', `/companies/${id}/notebook`, {})).status).toBe(400);
    expect((await send('PUT', `/companies/999999999/notebook`, { url })).status).toBe(404);
    expect((await send('DELETE', `/companies/999999999/notebook`)).status).toBe(404);
    expect((await send('PUT', `/companies/abc/notebook`, { url })).status).toBe(404);
    expect(rows()).toEqual([]);
    expect(d1.raw.prepare("SELECT COUNT(*) AS n FROM audit_log WHERE entity = 'company_notebooks'").get()).toEqual({ n: 0 });
  });

  it('見られる・登録できるのは、NOTEBOOK_ALLOWED_EMAILS の人だけ。ほかの人には入口ごと 404（共通の URL も返さない）。未設定なら誰にも出さない', async () => {
    const e: Env = { ...env, NOTEBOOK_URL: url2 };
    expect((await send('PUT', `/companies/${id}/notebook`, { url }, e)).status).toBe(201);
    const me = async (c: string, en: Env) => MeResponseSchema.parse(await (await app.fetch(new Request('http://x/api/me', { headers: { cookie: c } }), en, ctx)).json());
    expect((await me(cookie, e)).notebook).toBe(true);

    // 同じドメインの別の人: 画面のフラグは false、API は読み出し・登録・削除のどれも 404
    const otherCookie = await sessionCookie('other@daijob.com');
    expect((await me(otherCookie, e)).notebook).toBe(false);
    const asOther = (method: string, body?: unknown) =>
      app.fetch(new Request(`http://x/api/companies/${id}/notebook`, { method, headers: jsonHeaders({ cookie: otherCookie }), body: body === undefined ? undefined : JSON.stringify(body) }), e, ctx);
    const read = await asOther('GET');
    expect(read.status).toBe(404);
    expect(await read.text()).not.toContain('notebook/');
    expect((await asOther('PUT', { url: url2 })).status).toBe(404);
    expect((await asOther('DELETE')).status).toBe(404);
    expect(rows()).toEqual([{ company_id: Number(id), url, updated_by: 'cs@daijob.com' }]);

    // 未設定・空なら、誰にも出さない（アプリの許可リストとは逆）
    for (const v of [undefined, '', '  ']) {
      const none: Env = { ...e, NOTEBOOK_ALLOWED_EMAILS: v };
      expect((await me(cookie, none)).notebook).toBe(false);
      expect((await get(`/companies/${id}/notebook`, none)).status).toBe(404);
      expect((await send('PUT', `/companies/${id}/notebook`, { url: url2 }, none)).status).toBe(404);
    }
    // 複数・大文字・ドメインの書き方
    expect(notebookAllowed({ NOTEBOOK_ALLOWED_EMAILS: 'a@daijob.com, CS@Daijob.com' }, { email: 'cs@daijob.com', verified: true })).toBe(true);
    expect(notebookAllowed({ NOTEBOOK_ALLOWED_EMAILS: '@daijob.com' }, { email: 'other@daijob.com', verified: true })).toBe(true);
    expect(notebookAllowed({ NOTEBOOK_ALLOWED_EMAILS: '@daijob.com' }, { email: 'x@example.com', verified: true })).toBe(false);
    expect(notebookAllowed({ NOTEBOOK_ALLOWED_EMAILS: 'cs@daijob.com' }, { email: 'cs@daijob.com.example.com', verified: true })).toBe(false);
    // Google ログインで確かめていない人（モックの仮の利用者）は、メールが一致しても出さない
    expect(notebookAllowed({ NOTEBOOK_ALLOWED_EMAILS: 'cs@daijob.com' }, { email: 'cs@daijob.com', verified: false })).toBe(false);
    expect(notebookAllowed({ NOTEBOOK_ALLOWED_EMAILS: 'cs@daijob.com' }, null)).toBe(false);

    // /api/health には、設定の有無と件数だけ（値は出さない）
    const health = await (await get('/health', e)).text();
    expect(JSON.parse(health)).toMatchObject({ notebook: { urlConfigured: true, allowCount: 1 } });
    expect(health).not.toContain('cs@daijob.com');
    expect(health).not.toContain('notebook/');
    expect(JSON.parse(await (await get('/health', { ...googleEnv })).text())).toMatchObject({ notebook: { urlConfigured: false, allowCount: 0 } });
  });

  it('共通のノートブック（NOTEBOOK_URL）: 企業に登録が無いときの開く先として返す。形の合わない値は無いものとして扱う。notebook.google.com も登録できる', async () => {
    const g = 'https://notebook.google.com/notebook/11111111-2222-4333-8444-555555555555';
    const e: Env = { ...env, NOTEBOOK_URL: `${g}?authuser=0` };
    expect(await saved(`/companies/${id}/notebook`)).toMatchObject({ url: null, defaultUrl: null });
    expect(NotebookResponseSchema.parse(await (await get(`/companies/${id}/notebook`, e)).json())).toEqual({ companyId: id, url: null, defaultUrl: g, registrable: true, updatedBy: null, updatedAt: null });
    const created = await send('PUT', `/companies/${id}/notebook`, { url: g }, e);
    expect(created.status).toBe(201);
    expect(NotebookResponseSchema.parse(await created.json())).toMatchObject({ url: g, defaultUrl: g });
    expect(rows()).toEqual([{ company_id: Number(id), url: g, updated_by: 'cs@daijob.com' }]);
    expect(NotebookResponseSchema.parse(await (await send('DELETE', `/companies/${id}/notebook`, undefined, e)).json())).toMatchObject({ url: null, defaultUrl: g });
    for (const bad of ['https://example.com/notebook/abc', 'javascript:alert(1)', 'not a url']) {
      expect(NotebookResponseSchema.parse(await (await get(`/companies/${id}/notebook`, { ...env, NOTEBOOK_URL: bad })).json()).defaultUrl, bad).toBeNull();
    }
  });

  it('Google ログインなし（モックの仮の利用者）には出さない。別オリジンからの書き込みも通さない', async () => {
    expect((await send('PUT', `/companies/${id}/notebook`, { url })).status).toBe(201);
    const mock: Env = { ...baseEnv, CMS_DB: d1 as unknown as D1Database, NOTEBOOK_ALLOWED_EMAILS: 'cs@daijob.com,preview@daijob.com' };
    expect((await app.fetch(new Request(`http://x/api/companies/${id}/notebook`), mock, ctx)).status).toBe(404);
    expect((await app.fetch(new Request(`http://x/api/companies/${id}/notebook`, { method: 'PUT', headers: jsonHeaders(), body: JSON.stringify({ url: url2 }) }), mock, ctx)).status).toBe(404);
    expect((await app.fetch(new Request(`http://x/api/companies/${id}/notebook`, { method: 'DELETE', headers: jsonHeaders() }), mock, ctx)).status).toBe(404);
    const cross = await app.fetch(new Request(`http://x/api/companies/${id}/notebook`, { method: 'DELETE', headers: { cookie, 'sec-fetch-site': 'cross-site' } }), env, ctx);
    expect(cross.status).toBe(403);
    expect(rows()).toEqual([{ company_id: Number(id), url, updated_by: 'cs@daijob.com' }]);
  });

  it('D1 に形の合わない URL が入っていても、リンクとして返さない（読むときにも確かめる）。削除はできる', async () => {
    // CHECK を通る形だが、ノートブックの URL ではない行（Worker を通さずに入った場合）
    d1.raw.prepare('INSERT INTO company_notebooks (company_id, url, updated_by, updated_at) VALUES (?, ?, ?, ?)').run(Number(id), 'https://notebooklm.google.com/notebook/a/../../evil?x=<script>', 'x@daijob.com', '2026-12-01T00:00:00.000Z');
    expect((await saved(`/companies/${id}/notebook`)).url).toBeNull();
    expect((await send('DELETE', `/companies/${id}/notebook`)).status).toBe(200);
    expect(rows()).toEqual([]);
    // 表の CHECK: 別のサイトの URL は入らない
    expect(() => d1.raw.prepare('INSERT INTO company_notebooks (company_id, url, updated_by, updated_at) VALUES (?, ?, ?, ?)').run(Number(id), 'https://example.com/notebook/abc', 'x', 'x')).toThrow();
  });

  it('表がまだ無い D1（マイグレーション 0009 の前）・D1 が無い環境でも、読み出しは 200（登録なし）', async () => {
    d1.raw.exec('DROP TABLE company_notebooks');
    // 共通のノートブックは開ける。企業ごとの登録はできない（registrable = false → 画面は登録のボタンを出さない）
    const res = await get(`/companies/${id}/notebook`, { ...env, NOTEBOOK_URL: url2 });
    expect(res.status).toBe(200);
    expect(NotebookResponseSchema.parse(await res.json())).toMatchObject({ url: null, defaultUrl: url2, registrable: false });
    const noDb: Env = { ...googleEnv, NOTEBOOK_ALLOWED_EMAILS: 'cs@daijob.com' };
    expect(NotebookResponseSchema.parse(await (await get(`/companies/${id}/notebook`, noDb)).json())).toMatchObject({ url: null, registrable: false });
    expect((await send('PUT', `/companies/${id}/notebook`, { url }, noDb)).status).toBe(503);
  });

  it('マイグレーション 0009: それまでの監査ログを引き継ぎ、entity に company_notebooks を足す', () => {
    const dir = new URL('../../d1/migrations/', import.meta.url);
    const sql = readFileSync(new URL('0009_company_notebooks.sql', dir), 'utf8');
    // 0009 の前の状態に戻す（0007 を適用した当時の監査ログの形 = company_notebooks が無い）
    d1.raw.exec('DROP TABLE company_notebooks');
    d1.raw.exec('DROP TABLE audit_log');
    const v7 = readFileSync(new URL('0007_cs_decks.sql', dir), 'utf8');
    d1.raw.exec(v7.slice(v7.indexOf('CREATE TABLE audit_log_v7'), v7.indexOf('INSERT INTO audit_log_v7')).replace('audit_log_v7', 'audit_log').replace(", 'company_notebooks'", ''));
    d1.raw.prepare("INSERT INTO audit_log (at, actor_email, action, entity, entity_id, company_id) VALUES ('2026-12-01T00:00:00.000Z', 'x@daijob.com', 'create', 'cs_decks', '1:2026-11:regular', 1)").run();
    expect(() => d1.raw.prepare("INSERT INTO audit_log (at, actor_email, action, entity, entity_id) VALUES ('t', 'x', 'create', 'company_notebooks', '1')").run()).toThrow();
    d1.raw.exec(sql);
    expect(d1.raw.prepare('SELECT entity, entity_id FROM audit_log').all()).toEqual([{ entity: 'cs_decks', entity_id: '1:2026-11:regular' }]);
    d1.raw.prepare("INSERT INTO audit_log (at, actor_email, action, entity, entity_id) VALUES ('t', 'x', 'create', 'company_notebooks', '1')").run();
    expect(() => d1.raw.prepare("INSERT INTO audit_log (at, actor_email, action, entity, entity_id) VALUES ('t', 'x', 'create', 'other', '1')").run()).toThrow();
  });

  it('マイグレーション 0010: それまでの行を引き継ぎ、notebook.google.com の URL も入るようにする', () => {
    const dir = new URL('../../d1/migrations/', import.meta.url);
    const v9 = readFileSync(new URL('0009_company_notebooks.sql', dir), 'utf8');
    d1.raw.exec('DROP TABLE company_notebooks');
    d1.raw.exec(v9.slice(v9.indexOf('CREATE TABLE IF NOT EXISTS company_notebooks'), v9.indexOf('-- audit_log の entity')));
    const g = 'https://notebook.google.com/notebook/11111111-2222-4333-8444-555555555555';
    const ins = (cid: number, u: string) => d1.raw.prepare('INSERT INTO company_notebooks (company_id, url, updated_by, updated_at) VALUES (?, ?, ?, ?)').run(cid, u, 'x@daijob.com', '2026-12-23T00:00:00.000Z');
    ins(1, url);
    expect(() => ins(2, g)).toThrow();
    d1.raw.exec(readFileSync(new URL('0010_company_notebooks_host.sql', dir), 'utf8'));
    expect(d1.raw.prepare('SELECT company_id, url, updated_by FROM company_notebooks').all()).toEqual([{ company_id: 1, url, updated_by: 'x@daijob.com' }]);
    ins(2, g);
    expect(() => ins(3, 'https://example.com/notebook/abc')).toThrow();
    expect(() => ins(4, 'https://notebook.google.com.example.com/notebook/abc')).toThrow();
  });
});
