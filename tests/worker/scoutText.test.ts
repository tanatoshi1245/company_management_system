import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import app from '../../src/worker/index';
import { baseEnv, ctx, googleEnv } from '../helpers/env';
import { sessionCookie } from '../helpers/login';
import type { Env } from '../../src/worker/env';
import { installFakeCache, uninstallFakeCache } from '../helpers/fakeCache';
import { SCOUT_TEXT_MAX_TEMPLATES, ScoutTextResponseSchema } from '../../src/shared/schema/scoutText';
import { STAGED_SCOUT_TEXT_MARTS, toStagingScript, toStagingSql } from '../../src/shared/marts';
import { scoutTextCompanyOccQuery, scoutTextSegmentsQuery, scoutTextTemplatesQuery } from '../../src/worker/sql/scoutText';
import { parseTop } from '../../src/worker/services/scoutTextService';

describe('/api/companies/:id/scout-text（モック）', () => {
  // 見られるのは、変数 NOTEBOOK_ALLOWED_EMAILS の人だけ（Google ログインで確かめたメール）
  const env: Env = { ...googleEnv, NOTEBOOK_ALLOWED_EMAILS: 'cs@daijob.com' };
  let cookie: string;
  beforeAll(async () => {
    installFakeCache();
    cookie = await sessionCookie('cs@daijob.com');
  });
  afterAll(() => uninstallFakeCache());
  const get = (path: string, e: Env = env, c: string = cookie) => app.fetch(new Request(`http://x/api/companies/${path}`, { headers: { cookie: c } }), e, ctx);

  it('見られる人でなければ 404（文面も企業の情報も返さない）。未設定なら誰にも出さない。Google ログインなし（モックの仮の利用者）にも出さない', async () => {
    const other = await sessionCookie('other@daijob.com');
    const denied = await get('1001/scout-text', env, other);
    expect(denied.status).toBe(404);
    expect(await denied.text()).not.toContain('templates');
    for (const v of [undefined, '', '  ']) expect((await get('1001/scout-text', { ...env, NOTEBOOK_ALLOWED_EMAILS: v })).status).toBe(404);
    expect((await app.fetch(new Request('http://x/api/companies/1001/scout-text'), { ...baseEnv, NOTEBOOK_ALLOWED_EMAILS: 'cs@daijob.com,preview@daijob.com' }, ctx)).status).toBe(404);
    // ドメインで書けば、そのドメインの全員に出せる
    // （別の企業で確かめる。下のテストが 1001 の 1 回目 = キャッシュなし を見るため）
    expect((await get('1002/scout-text', { ...env, NOTEBOOK_ALLOWED_EMAILS: '@daijob.com' }, other)).status).toBe(200);
  });

  it('存在する企業: 企業の情報・期間・職種別の実績・文面（送信の多い順）と 文面 × 職種 の内訳。2 回目はキャッシュ', async () => {
    const res = await get('1001/scout-text');
    expect(res.status).toBe(200);
    expect(res.headers.get('x-cache')).toBe('MISS');
    expect(res.headers.get('cache-control')).toBe('private, no-store');
    const text = await res.text();
    const body = ScoutTextResponseSchema.parse(JSON.parse(text));
    expect(body.company.id).toBe('1001');
    expect(body.company.name.length).toBeGreaterThan(0);
    expect(body.window).not.toBeNull();
    expect(body.templates.length).toBeGreaterThan(0);
    expect(body.templates.length).toBeLessThanOrEqual(SCOUT_TEXT_MAX_TEMPLATES);
    expect(body.templatesTotal).toBeGreaterThanOrEqual(body.templates.length);
    // 送信の多い順・順位は 1 から・文面 ID は重複しない
    expect(body.templates.map((t) => t.rank)).toEqual(body.templates.map((_, i) => i + 1));
    for (let i = 1; i < body.templates.length; i++) expect(body.templates[i].sends).toBeLessThanOrEqual(body.templates[i - 1].sends);
    expect(new Set(body.templates.map((t) => t.key)).size).toBe(body.templates.length);
    for (const t of body.templates) {
      expect(t.key).toMatch(/^[0-9a-z]{8}$/);
      // 文面の合計 = 職種ごとの内訳の合計
      expect(t.segments.reduce((a, s) => a + s.sends, 0)).toBe(t.sends);
      expect(t.segments.reduce((a, s) => a + s.replies, 0)).toBe(t.replies);
      for (const s of t.segments) {
        expect(s.replies).toBeLessThanOrEqual(s.sends);
        expect(s.occMid.reduce((a, x) => a + x.n, 0)).toBeLessThanOrEqual(s.sends);
      }
    }
    // 企業 × 職種 の全体は、文面を載せているスカウトの数以上
    for (const o of body.occupations) {
      const withText = body.templates.reduce((a, t) => a + (t.segments.find((s) => s.occ === o.occ)?.sends ?? 0), 0);
      expect(o.sendsWithText).toBe(withText);
      expect(o.sends).toBeGreaterThanOrEqual(o.sendsWithText);
    }
    // 会員を特定する値は返さない
    expect(text).not.toMatch(/member_?id|memberId|scout_?id|scoutId/i);
    const again = await get('1001/scout-text');
    expect(again.headers.get('x-cache')).toBe('HIT');
    expect(await again.text()).toBe(text);
    expect((await get('1001/scout-text?refresh=1')).headers.get('x-cache')).toBe('MISS');
  });

  it('期間内にスカウトが無い企業: window は null、文面も職種も空（200）', async () => {
    const res = await get('1005/scout-text');
    expect(res.status).toBe(200);
    const body = ScoutTextResponseSchema.parse(await res.json());
    expect(body.window).toBeNull();
    expect(body.templates).toEqual([]);
    expect(body.occupations).toEqual([]);
    expect(body.templatesTotal).toBe(0);
  });

  it('無い企業・形の違う ID は 404、refresh の値が違えば 400', async () => {
    expect((await get('99999999/scout-text')).status).toBe(404);
    expect((await get('abc/scout-text')).status).toBe(404);
    expect((await get('1001%20OR%201=1/scout-text')).status).toBe(404);
    expect((await get('1001/scout-text?refresh=yes')).status).toBe(400);
  });

  it('マートの JSON 列が壊れていても落ちない（空にする）', () => {
    expect(parseTop('[{"v":"日本","n":3}]')).toEqual([{ v: '日本', n: 3 }]);
    expect(parseTop('{')).toEqual([]);
    expect(parseTop('[{"v":1}]')).toEqual([]);
    expect(parseTop(null)).toEqual([]);
  });
});

describe('NotebookLM 用のスカウト文面データ: SQL とテスト環境の表', () => {
  const queries = [scoutTextTemplatesQuery('1001', 50), scoutTextSegmentsQuery('1001', 50), scoutTextCompanyOccQuery('1001')];

  it('読むのは cms_scout_text_* だけ。企業 ID と上限は @param、スキャン上限は既定以下', () => {
    for (const q of queries) {
      const tables = Array.from(q.sql.matchAll(/`bq-hgt\.dwh\.([a-z_]+)`/g), (m) => m[1]);
      expect(tables.length).toBeGreaterThan(0);
      for (const t of tables) expect(STAGED_SCOUT_TEXT_MARTS as readonly string[]).toContain(t);
      expect(q.sql).not.toMatch(/1001/);
      const refs = Array.from(q.sql.matchAll(/@([a-z_]+)/g), (m) => m[1]);
      for (const r of refs) expect(q.params.map((p) => p.name)).toContain(r);
      for (const p of q.params) expect(refs).toContain(p.name);
      if (q.maxBytes !== undefined) expect(q.maxBytes).toBeLessThanOrEqual(200 * 1024 ** 2);
    }
  });

  it('テスト環境では cms_stg_scout_text_* を読む', () => {
    for (const q of queries) {
      const out = toStagingSql(q.sql);
      expect(out).toMatch(/`bq-hgt\.dwh\.cms_stg_scout_text_/);
      expect(out).not.toMatch(/`bq-hgt\.dwh\.cms_scout_text_/);
    }
  });

  it('マートのスクリプト → テスト用: 作る表は 3 表とも cms_stg_scout_text_*、企業マスタも cms_stg_* を読み、本番の表名は残らない', () => {
    const src = readFileSync(new URL('../../bq/scout_text/scheduled_query.sql', import.meta.url), 'utf8');
    const created = Array.from(src.matchAll(/CREATE OR REPLACE TABLE `bq-hgt\.dwh\.(cms_[a-z0-9_]+)`/g), (m) => m[1]);
    expect(created.sort()).toEqual([...STAGED_SCOUT_TEXT_MARTS].sort());
    // 書き込みは CREATE OR REPLACE TABLE の 3 表だけ（追記・削除・更新をしない）
    expect(src).not.toMatch(/\b(INSERT INTO|DELETE FROM|MERGE|UPDATE|ALTER TABLE|DROP TABLE)\s+`/);
    const out = toStagingScript(src, 'scout-text');
    const writes = Array.from(out.matchAll(/CREATE OR REPLACE TABLE `bq-hgt\.dwh\.([a-z0-9_]+)`/g), (m) => m[1]);
    expect(writes.sort()).toEqual(STAGED_SCOUT_TEXT_MARTS.map((t) => `cms_stg_${t.slice(4)}`).sort());
    const body = out.split('\n').filter((l) => !l.trim().startsWith('--')).join('\n');
    expect(body).toContain('`bq-hgt.dwh.cms_stg_company_master`');
    expect(body).not.toMatch(/`bq-hgt\.dwh\.cms_(?!stg_)/);
    expect(out).not.toContain('cms_stg_refresh_log');
    expect(out.split('\n')[0]).toContain('npm run scout-text:staging-sql');
  });
});
