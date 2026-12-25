import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import app from '../../src/worker/index';
import { baseEnv, ctx, googleEnv } from '../helpers/env';
import { sessionCookie } from '../helpers/login';
import type { Env } from '../../src/worker/env';
import { installFakeCache, uninstallFakeCache } from '../helpers/fakeCache';
import { SCOUT_TEXT_MAX_TEMPLATES, ScoutTextResponseSchema } from '../../src/shared/schema/scoutText';
import { STAGED_SCOUT_TEXT_MARTS, toStagingScript, toStagingSql } from '../../src/shared/marts';
import { SCOUT_TEXT_ALL_FROM, SCOUT_TEXT_ALL_TO, scoutTextCompanyOccQuery, scoutTextTemplatesQuery } from '../../src/worker/sql/scoutText';
import { parseOccJson } from '../../src/worker/services/scoutTextService';
import { mockAccountTypes, mockCompanies } from '../../src/worker/bq/fixtures/board';
import { addDays } from '../../src/shared/calendar/periods';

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

  it('期間の指定なし: 企業の情報・マートの期間・職種の中央値・文面（送信の多い順）と送り先の職種の内訳。2 回目はキャッシュ', async () => {
    const res = await get('1001/scout-text');
    expect(res.status).toBe(200);
    expect(res.headers.get('x-cache')).toBe('MISS');
    expect(res.headers.get('cache-control')).toBe('private, no-store');
    const text = await res.text();
    const body = ScoutTextResponseSchema.parse(JSON.parse(text));
    expect(body.company.id).toBe('1001');
    expect(body.window).not.toBeNull();
    expect(body.period).toBeNull();
    expect(body.account).toBeNull();
    expect(body.templates.length).toBeGreaterThan(0);
    expect(body.templates.length).toBeLessThanOrEqual(SCOUT_TEXT_MAX_TEMPLATES);
    expect(body.templatesTotal).toBeGreaterThanOrEqual(body.templates.length);
    // 送信の多い順・番号は 1 から・文面 ID は重複しない
    expect(body.templates.map((t) => t.rank)).toEqual(body.templates.map((_, i) => i + 1));
    for (let i = 1; i < body.templates.length; i++) expect(body.templates[i].sends).toBeLessThanOrEqual(body.templates[i - 1].sends);
    expect(new Set(body.templates.map((t) => t.key)).size).toBe(body.templates.length);
    for (const t of body.templates) {
      expect(t.key).toMatch(/^[0-9a-z]{8}$/);
      // 文面の合計 = 職種ごとの内訳の合計
      expect(t.segments.reduce((a, s) => a + s.sends, 0)).toBe(t.sends);
      expect(t.segments.reduce((a, s) => a + s.replies, 0)).toBe(t.replies);
      for (const s of t.segments) expect(s.replies).toBeLessThanOrEqual(s.sends);
      // 送り先の職種は、企業の職種の一覧（中央値つき）にある
      for (const s of t.segments) expect(body.occupations.map((o) => o.occ)).toContain(s.occ);
      // 期間の指定なし = マートの期間すべて なので、直近 1 年の数字（year）は一覧の数字と同じ
      expect(t.year).toEqual({ sends: t.sends, replies: t.replies, segments: t.segments });
    }
    // 載せるのは、画面と貼る文面が使う項目だけ（受信者の属性の構成・契約の情報・採用数は返さない）
    // 企業名・企業種別・本文の字数・最初 / 最後の送信日・中央値の企業数は、どこも使わないので返さない
    expect(Object.keys(body.company).sort()).toEqual(['id', 'industry']);
    expect(Object.keys(body.templates[0]).sort()).toEqual(['body', 'key', 'rank', 'replies', 'segments', 'sends', 'subject', 'year']);
    expect(Object.keys(body.occupations[0]).sort()).toEqual(['benchRate', 'occ']);
    expect(text).not.toMatch(/occMid|nationality|residence|contractPlan|contractFrom|autoSends|hires|firstSent|lastSent|benchCompanies|"chars"|"name"|"type"/);
    // 会員を特定する値は返さない
    expect(text).not.toMatch(/member_?id|memberId|scout_?id|scoutId/i);
    const again = await get('1001/scout-text');
    expect(again.headers.get('x-cache')).toBe('HIT');
    expect(await again.text()).toBe(text);
    expect((await get('1001/scout-text?refresh=1')).headers.get('x-cache')).toBe('MISS');
  });

  it('期間（送信日 from〜to）で絞る: その期間に 1 通以上送った文面だけ。送信・興味あり・職種の内訳は期間の数字。直近 1 年の数字（year）は期間で変わらない', async () => {
    const all = ScoutTextResponseSchema.parse(await (await get('1001/scout-text')).json());
    // 期間を 2 つに割る（前半 + 後半 = 全体になる）。割る日は、いちばん送信の多い文面が前半・後半の両方に出る日を探す
    const top = all.templates[0];
    let cut = '';
    for (let k = 1; k < 24 && !cut; k++) {
      const day = addDays(all.window!.from, k * 15);
      const first = ScoutTextResponseSchema.parse(await (await get(`1001/scout-text?from=${all.window!.from}&to=${day}`)).json());
      const n = first.templates.find((x) => x.key === top.key)?.sends ?? 0;
      if (n > 0 && n < top.sends) cut = day;
    }
    expect(cut).not.toBe('');
    const [a, b] = await Promise.all([get(`1001/scout-text?from=${all.window!.from}&to=${cut}`), get(`1001/scout-text?from=${addDays(cut, 1)}&to=${all.window!.to}`)]);
    expect(a.status).toBe(200);
    const [pa, pb] = [ScoutTextResponseSchema.parse(await a.json()), ScoutTextResponseSchema.parse(await b.json())];
    expect(pa.period).toEqual({ from: all.window!.from, to: cut });
    expect(pb.period).toEqual({ from: addDays(cut, 1), to: all.window!.to });
    // マートの期間（直近 1 年）は、絞り込みに関係なく同じ
    expect(pa.window).toEqual(all.window);
    for (const p of [pa, pb]) {
      expect(p.templates.map((t) => t.rank)).toEqual(p.templates.map((_, i) => i + 1));
      expect(p.templatesTotal).toBe(p.templates.length);
      for (const t of p.templates) {
        expect(t.sends).toBeGreaterThan(0);
        expect(t.segments.reduce((x, s) => x + s.sends, 0)).toBe(t.sends);
        expect(t.segments.every((s) => s.sends > 0)).toBe(true);
        // 直近 1 年の数字は、期間で絞っても同じ（貼る文面の「直し方」が、選ぶ期間で変わらない）
        expect(t.year).toEqual(all.templates.find((x) => x.key === t.key)!.year);
        expect(t.year.sends).toBeGreaterThanOrEqual(t.sends);
      }
    }
    // 前半 + 後半 = 全体（文面ごとの送信・興味あり）
    for (const t of all.templates) {
      const [ta, tb] = [pa.templates.find((x) => x.key === t.key), pb.templates.find((x) => x.key === t.key)];
      expect((ta?.sends ?? 0) + (tb?.sends ?? 0)).toBe(t.sends);
      expect((ta?.replies ?? 0) + (tb?.replies ?? 0)).toBe(t.replies);
      // 件名・本文は期間に関係なく同じ
      for (const x of [ta, tb]) if (x) expect([x.subject, x.body]).toEqual([t.subject, t.body]);
    }
    // いちばん多い文面は、前半にも後半にも出る。どちらも通数が減っている
    for (const p of [pa, pb]) {
      const x = p.templates.find((y) => y.key === top.key)!;
      expect(x.sends).toBeGreaterThan(0);
      expect(x.sends).toBeLessThan(top.sends);
      expect(x.year.sends).toBe(top.sends);
    }
    // 期間ごとに別のキャッシュ
    expect((await get(`1001/scout-text?from=${all.window!.from}&to=${cut}`)).headers.get('x-cache')).toBe('HIT');
    expect((await get(`1001/scout-text?from=${all.window!.from}&to=${addDays(cut, -1)}`)).headers.get('x-cache')).toBe('MISS');
  });

  it('期間に送信が無い・期間がマートの期間（直近 1 年）の外: エラーにせず、文面は空（window はそのまま返すので、画面が断りを出せる）', async () => {
    const all = ScoutTextResponseSchema.parse(await (await get('1001/scout-text')).json());
    for (const [from, to] of [
      ['2020-01-01', '2020-12-31'],
      [addDays(all.window!.to, 1), addDays(all.window!.to, 30)],
    ]) {
      const res = await get(`1001/scout-text?from=${from}&to=${to}`);
      expect(res.status).toBe(200);
      const body = ScoutTextResponseSchema.parse(await res.json());
      expect(body.templates).toEqual([]);
      expect(body.templatesTotal).toBe(0);
      expect(body.window).toEqual(all.window);
      expect(body.period).toEqual({ from, to });
      expect(body.occupations.length).toBeGreaterThan(0);
    }
    // 期間がマートの期間をまたぐ: ある分だけ返す
    const over = ScoutTextResponseSchema.parse(await (await get(`1001/scout-text?from=2020-01-01&to=${addDays(all.window!.to, 30)}`)).json());
    expect(over.templates.map((t) => [t.key, t.sends])).toEqual(all.templates.map((t) => [t.key, t.sends]));
  });

  it('アカウント種別（account）で絞る: そのアカウントのプロファイルが送った文面だけ。アカウントごとの合計 = 企業全体', async () => {
    // 直接 + 紹介 の 2 アカウントを運用していて、スカウトのある企業
    const co = mockCompanies().find((c) => mockAccountTypes(c).length === 2 && c.id % 5 !== 0)!;
    expect(co).toBeTruthy();
    const all = ScoutTextResponseSchema.parse(await (await get(`${co.id}/scout-text`)).json());
    const parts = await Promise.all(mockAccountTypes(co).map(async (a) => ScoutTextResponseSchema.parse(await (await get(`${co.id}/scout-text?account=${encodeURIComponent(a)}`)).json())));
    expect(parts.map((p) => p.account)).toEqual(mockAccountTypes(co));
    for (const p of parts) expect(p.templates.length).toBeLessThan(all.templates.length);
    expect(parts.flatMap((p) => p.templates.map((t) => t.key)).sort()).toEqual(all.templates.map((t) => t.key).sort());
    expect(parts.reduce((a, p) => a + p.templates.reduce((x, t) => x + t.sends, 0), 0)).toBe(all.templates.reduce((x, t) => x + t.sends, 0));
    // 期間と一緒に指定できる。運用していないアカウント種別は空
    expect((await get(`${co.id}/scout-text?from=${all.window!.from}&to=${all.window!.to}&account=${encodeURIComponent('直接')}`)).status).toBe(200);
    expect(ScoutTextResponseSchema.parse(await (await get(`${co.id}/scout-text?account=${encodeURIComponent('派遣')}`)).json()).templates).toEqual([]);
  });

  it('直近 1 年にスカウトが無い企業: window は null、文面も職種も空（200）', async () => {
    const res = await get('1005/scout-text?from=2026-01-01&to=2026-01-31');
    expect(res.status).toBe(200);
    const body = ScoutTextResponseSchema.parse(await res.json());
    expect(body.window).toBeNull();
    expect(body.templates).toEqual([]);
    expect(body.occupations).toEqual([]);
    expect(body.templatesTotal).toBe(0);
  });

  it('無い企業・形の違う ID は 404。期間・アカウント・refresh の値が違えば 400（片方だけの期間・逆転した期間・無い日付も）', async () => {
    expect((await get('99999999/scout-text')).status).toBe(404);
    expect((await get('abc/scout-text')).status).toBe(404);
    expect((await get('1001%20OR%201=1/scout-text')).status).toBe(404);
    expect((await get('1001/scout-text?refresh=yes')).status).toBe(400);
    for (const q of ['from=2026-01-01', 'to=2026-01-31', 'from=2026-02-01&to=2026-01-31', 'from=2026-02-30&to=2026-03-01', 'from=2026-01&to=2026-02', "from=2026-01-01'--&to=2026-01-31", 'from=2026-01-01&to=2026-01-31&account=NW', 'account=__ALL__']) {
      expect((await get(`1001/scout-text?${q}`)).status, q).toBe(400);
    }
    // 1 日だけの期間は通る
    expect((await get('1001/scout-text?from=2026-01-01&to=2026-01-01')).status).toBe(200);
  });

  it('職種ごとの内訳の JSON が壊れていても落ちない（空にする）。数は文字列でも受ける', () => {
    expect(parseOccJson('[{"occ":"営業","sends":3,"replies":1}]')).toEqual([{ occ: '営業', sends: 3, replies: 1 }]);
    expect(parseOccJson('[{"occ":"営業","sends":"3","replies":"0"}]')).toEqual([{ occ: '営業', sends: 3, replies: 0 }]);
    expect(parseOccJson('{')).toEqual([]);
    expect(parseOccJson('[{"occ":1}]')).toEqual([]);
    expect(parseOccJson('[{"occ":"営業","sends":"x","replies":0}]')).toEqual([]);
    expect(parseOccJson(null)).toEqual([]);
  });
});

describe('NotebookLM 用のスカウト文面データ: SQL とテスト環境の表', () => {
  const queries = [scoutTextTemplatesQuery('1001', '2026-11-01', '2026-11-30', '紹介', 50), scoutTextTemplatesQuery('1001', SCOUT_TEXT_ALL_FROM, SCOUT_TEXT_ALL_TO, null, 50), scoutTextCompanyOccQuery('1001')];

  it('読むのは cms_scout_text_* だけ。企業 ID・期間・アカウント種別・上限は @param（SQL に値を埋め込まない）、スキャン上限は既定以下', () => {
    for (const q of queries) {
      const tables = Array.from(q.sql.matchAll(/`bq-hgt\.dwh\.([a-z_]+)`/g), (m) => m[1]);
      expect(tables.length).toBeGreaterThan(0);
      for (const t of tables) expect(STAGED_SCOUT_TEXT_MARTS as readonly string[]).toContain(t);
      expect(q.sql).not.toMatch(/1001|2026|紹介|0001-01-01|9999-12-31/);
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

  it('期間で絞る照会: 送信日の表（cms_scout_text_daily）を期間・アカウント種別で絞ってから、文面の表に結ぶ。期間とアカウント種別は型つきのパラメータ', () => {
    const q = scoutTextTemplatesQuery('1001', '2026-11-01', '2026-11-30', null, 50);
    expect(q.sql).toContain('`bq-hgt.dwh.cms_scout_text_daily`');
    // 表から読むのは、その企業の行だけ（1 回）。期間・アカウント種別は、その中で絞る
    expect(q.sql.match(/`bq-hgt\.dwh\.cms_scout_text_daily`/g)).toHaveLength(1);
    expect(q.sql).toMatch(/FROM `bq-hgt\.dwh\.cms_scout_text_daily`\s+WHERE company_id = @id\s*\n\)/);
    expect(q.sql).toMatch(/FROM a\s+WHERE sent_on BETWEEN @from AND @to AND \(@account IS NULL OR account_type = @account\)/);
    // 直近 1 年の数字（year_*）は、期間・アカウント種別で絞らない
    const y = q.sql.slice(q.sql.indexOf('\ny AS ('), q.sql.indexOf('\nyd AS ('));
    expect(y).toMatch(/FROM a\s+GROUP BY template_key, occ_l/);
    expect(y).not.toMatch(/@from|@to|@account/);
    expect(q.sql).toMatch(/yd\.year_sends, yd\.year_replies, yd\.year_occ_json/);
    expect(q.sql).toMatch(/JOIN `bq-hgt\.dwh\.cms_scout_text_templates` t ON t\.template_key = pd\.template_key\s+WHERE t\.company_id = @id/);
    const by = new Map(q.params.map((x) => [x.name, x]));
    expect(by.get('from')).toEqual({ name: 'from', parameterType: { type: 'DATE' }, parameterValue: { value: '2026-11-01' } });
    expect(by.get('to')!.parameterType.type).toBe('DATE');
    expect(by.get('account')).toEqual({ name: 'account', parameterType: { type: 'STRING' }, parameterValue: { value: null } });
    expect(by.get('id')!.parameterType.type).toBe('INT64');
    expect(scoutTextTemplatesQuery('1001', '2026-11-01', '2026-11-30', '紹介', 50).params.find((x) => x.name === 'account')!.parameterValue.value).toBe('紹介');
  });

  it('マートのスクリプト → テスト用: 作る表は 4 表とも cms_stg_scout_text_*、企業マスタも cms_stg_* を読み、本番の表名は残らない', () => {
    const src = readFileSync(new URL('../../bq/scout_text/scheduled_query.sql', import.meta.url), 'utf8');
    const created = Array.from(src.matchAll(/CREATE OR REPLACE TABLE `bq-hgt\.dwh\.(cms_[a-z0-9_]+)`/g), (m) => m[1]);
    expect(created.sort()).toEqual([...STAGED_SCOUT_TEXT_MARTS].sort());
    expect(created).toHaveLength(4);
    expect(created).toContain('cms_scout_text_daily');
    // 送信日の表は、文面の表に載せる文面（tpl）だけを 文面 × 送信日 × 職種 × アカウント種別 で数える
    expect(src).toMatch(/SELECT s\.company_id, s\.template_key, s\.sent_date AS sent_on, s\.occ_l, s\.account_type,\s+COUNT\(\*\) AS sends, COUNTIF\(s\.replied\) AS replies,[\s\S]+?FROM sc_t s\s+JOIN tpl USING \(company_id, template_key\)\s+GROUP BY s\.company_id, s\.template_key, s\.sent_date, s\.occ_l, s\.account_type;/);
    // 書き込みは CREATE OR REPLACE TABLE の 4 表だけ（追記・削除・更新をしない）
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
