import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import app from '../../src/worker/index';
import { baseEnv, ctx } from '../helpers/env';
import { installFakeCache, uninstallFakeCache } from '../helpers/fakeCache';
import { createFakeD1 } from '../helpers/fakeD1';
import { AttributesResponseSchema, CompanyDetailResponseSchema, JobsResponseSchema, SeriesResponseSchema } from '../../src/shared/schema/company';
import { BoardResponseSchema } from '../../src/shared/schema/board';
import { ScoutUnusedStatsResponseSchema } from '../../src/shared/schema/scoutUnused';
import { addDays, addMonths, endOfMonth, monthOf, startOfWeek, todayJst } from '../../src/shared/calendar/periods';
import { MAX_DAY_RANGE } from '../../src/shared/calendar/buckets';
import { CONTRACT_PLANS, SELECTION_CARD_KEYS } from '../../src/shared/labels';
import { buildScoutUnusedStats } from '../../src/worker/services/scoutUnusedService';
import { contractPlanOf } from '../../src/worker/services/boardService';
import type { ScoutUnusedRow } from '../../src/worker/d1/scoutUnusedRepo';

describe('週別 / 日別（日付版のマート。モック）', () => {
  beforeAll(() => installFakeCache());
  afterAll(() => uninstallFakeCache());
  const get = (path: string, env = baseEnv) => app.fetch(new Request(`http://x/api/companies/${path}`), env, ctx);
  const pickCompany = async () => {
    const board = BoardResponseSchema.parse(await (await app.fetch(new Request('http://x/api/board'), baseEnv, ctx)).json());
    return board.companies.find((x) => x.limits.job && x.limits.job > 0 && x.m.apps > 0 && x.m.sent > 0)!;
  };
  const prev = addMonths(monthOf(todayJst()), -1);
  const prevFrom = `${prev}-01`;
  const prevTo = endOfMonth(prevFrom);

  it('/series: 日別は連続した日のバケツ（0 埋め）で、前月 1 か月の合計が月次の値に一致する。週別は月曜始まりで先頭・末尾を期間で切る', async () => {
    const c = await pickCompany();
    const res = await get(`${c.id}/series?from=${prevFrom}&to=${prevTo}&grain=day`);
    expect(res.status).toBe(200);
    expect(res.headers.get('x-cache')).toBe('MISS');
    const day = SeriesResponseSchema.parse(await res.json());
    expect(day).toMatchObject({ from: prevFrom, to: prevTo, grain: 'day', account: null, job: null });
    expect(day.buckets).toHaveLength(Number(prevTo.slice(8)));
    expect(day.buckets[0]).toMatchObject({ start: prevFrom, end: prevFrom });
    const detail = CompanyDetailResponseSchema.parse(await (await get(`${c.id}?month=${monthOf(todayJst())}`)).json());
    const m = detail.monthly.find((x) => x.month === prev)!;
    const sum = (f: (b: (typeof day.buckets)[number]) => number) => day.buckets.reduce((a, b) => a + f(b), 0);
    expect(sum((b) => b.views)).toBe(m.views);
    expect(sum((b) => b.apps)).toBe(m.apps);
    expect(sum((b) => b.sent)).toBe(m.sent);
    expect(sum((b) => b.intReply)).toBe(m.intReply);
    expect(sum((b) => b.hiresApp)).toBe(m.hiresApp);
    expect(sum((b) => b.hiresScout)).toBe(m.hiresScout);
    for (const k of SELECTION_CARD_KEYS) expect(sum((b) => b.st[k])).toBe(m.st[k]);
    expect((await get(`${c.id}/series?from=${prevFrom}&to=${prevTo}&grain=day`)).headers.get('x-cache')).toBe('HIT');
    // 週別: 合計は同じ。バケツは月曜始まりで、最初と最後は期間で切れる
    const week = SeriesResponseSchema.parse(await (await get(`${c.id}/series?from=${prevFrom}&to=${prevTo}&grain=week`)).json());
    expect(week.buckets.reduce((a, b) => a + b.views, 0)).toBe(m.views);
    expect(week.buckets[0].start).toBe(prevFrom);
    expect(week.buckets[week.buckets.length - 1].end).toBe(prevTo);
    for (const b of week.buckets.slice(1)) expect(startOfWeek(b.start)).toBe(b.start);
    for (const b of week.buckets.slice(0, -1)) expect(b.end).toBe(addDays(startOfWeek(b.start), 6));
  });

  it('/series: job を付けると 閲覧 / 応募 がその求人の分（/jobs の日付指定の行と一致）、スカウトは企業の値のまま', async () => {
    const c = await pickCompany();
    const jobs = JobsResponseSchema.parse(await (await get(`${c.id}/jobs?from=${prevFrom}&to=${prevTo}`)).json());
    expect(jobs).toMatchObject({ from: prevFrom, to: prevTo, monthly: [] });
    const job = jobs.rows.find((r) => !r.direct && r.views > 0)!;
    const all = SeriesResponseSchema.parse(await (await get(`${c.id}/series?from=${prevFrom}&to=${prevTo}&grain=week`)).json());
    const one = SeriesResponseSchema.parse(await (await get(`${c.id}/series?from=${prevFrom}&to=${prevTo}&grain=week&job=${job.key}`)).json());
    expect(one.job).toBe(job.key);
    expect(one.buckets.reduce((a, b) => a + b.views, 0)).toBe(job.views);
    expect(one.buckets.reduce((a, b) => a + b.apps, 0)).toBe(job.apps);
    expect(one.buckets.map((b) => b.sent)).toEqual(all.buckets.map((b) => b.sent));
    // 日付指定の /jobs の合計 = 日別の合計。行には更新日と掲載中フラグが付く
    expect(jobs.rows.reduce((a, r) => a + r.views, 0)).toBe(all.buckets.reduce((a, b) => a + b.views, 0));
    expect(jobs.rows.reduce((a, r) => a + r.apps, 0)).toBe(all.buckets.reduce((a, b) => a + b.apps, 0));
    expect(job.updatedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(typeof job.live).toBe('boolean');
    expect(jobs.rows.find((r) => r.direct)?.updatedOn ?? null).toBeNull();
  });

  it('/attributes: 日付の期間でも同じ形で返る（kind = scout / view / application）。求人指定時はスカウトを含まない', async () => {
    const c = await pickCompany();
    const body = AttributesResponseSchema.parse(await (await get(`${c.id}/attributes?from=${prevFrom}&to=${prevTo}`)).json());
    expect(body).toMatchObject({ from: prevFrom, to: prevTo, account: null, job: null });
    expect(new Set(body.rows.map((r) => r.kind))).toEqual(new Set(['scout', 'view', 'application']));
    const jobs = JobsResponseSchema.parse(await (await get(`${c.id}/jobs?from=${prevFrom}&to=${prevTo}`)).json());
    const withJob = AttributesResponseSchema.parse(await (await get(`${c.id}/attributes?from=${prevFrom}&to=${prevTo}&job=${jobs.rows.find((r) => !r.direct)!.key}`)).json());
    expect(withJob.rows.some((r) => r.kind === 'scout')).toBe(false);
  });

  it('検証: 月と日付の混在・窓の外・逆順・日別 93 日超・不正な grain は 400', async () => {
    const c = await pickCompany();
    const today = todayJst();
    expect((await get(`${c.id}/series?from=${prevFrom}&to=${prevTo}`)).status).toBe(400);
    expect((await get(`${c.id}/series?from=${prevFrom}&to=${prevTo}&grain=month`)).status).toBe(400);
    expect((await get(`${c.id}/series?from=${prevTo}&to=${prevFrom}&grain=day`)).status).toBe(400);
    expect((await get(`${c.id}/series?from=${addDays(today, -(MAX_DAY_RANGE + 5))}&to=${today}&grain=day`)).status).toBe(400);
    expect((await get(`${c.id}/series?from=${addDays(today, -(MAX_DAY_RANGE + 5))}&to=${today}&grain=week`)).status).toBe(200);
    expect((await get(`${c.id}/series?from=2020-01-01&to=2020-01-31&grain=day`)).status).toBe(400);
    expect((await get(`${c.id}/series?from=${today}&to=${addDays(today, 3)}&grain=day`)).status).toBe(400);
    expect((await get(`${c.id}/jobs?from=${prev}&to=${prevTo}`)).status).toBe(400);
    expect((await get(`${c.id}/attributes?from=${prevFrom}&to=${prev}`)).status).toBe(400);
    expect((await get(`${c.id}/series?from=${prevFrom}&to=${prevTo}&grain=day&job=abc`)).status).toBe(400);
  });
});

describe('契約体系（企業種別マスター基準）', () => {
  beforeAll(() => installFakeCache());
  afterAll(() => uninstallFakeCache());

  it('contractPlanOf: マスターの契約プラン → キー。プラン不明でも契約種別があれば ad / success。列が無いときだけ旧ロジック', () => {
    expect(contractPlanOf('広告掲載型', '広告掲載型')).toBe('ad');
    expect(contractPlanOf('採用成功報酬型', '成果報酬（導入金あり）')).toBe('success_fee');
    expect(contractPlanOf('採用成功報酬型', '成果報酬（導入金なし）')).toBe('success_nofee');
    expect(contractPlanOf('社内', '社内')).toBe('internal');
    expect(contractPlanOf('採用成功報酬型', '不明')).toBe('success');
    expect(contractPlanOf('広告掲載型', '不明')).toBe('ad');
    expect(contractPlanOf('不明', '不明')).toBe('unknown');
    // マートに列が無い（null）ときは旧ロジック（プロファイルの契約種別 → SF のプラン名）
    expect(contractPlanOf(null, null, '広告掲載型', 'DJ_成果報酬')).toBe('ad');
    expect(contractPlanOf(null, null, null, 'DJ_成果報酬')).toBe('success');
    expect(contractPlanOf(null, null, null, null)).toBe('unknown');
  });

  it('/api/board と /api/companies/:id: contractPlan / contractKind / contractSrc が返り、kind は plan から決まる', async () => {
    const board = BoardResponseSchema.parse(await (await app.fetch(new Request('http://x/api/board'), baseEnv, ctx)).json());
    const plans = new Set(board.companies.map((c) => c.contractPlan));
    expect(plans.has('ad')).toBe(true);
    expect(plans.has('success_fee')).toBe(true);
    expect(plans.has('success_nofee')).toBe(true);
    for (const c of board.companies) {
      expect((CONTRACT_PLANS as readonly string[]).includes(c.contractPlan)).toBe(true);
      expect(c.contractKind).toBe(c.contractPlan === 'ad' ? 'ad' : c.contractPlan.startsWith('success') ? 'success' : c.contractPlan);
      expect(['master', 'htdb_contract']).toContain(c.contractSrc);
    }
    const c = board.companies[0];
    const detail = CompanyDetailResponseSchema.parse(await (await app.fetch(new Request(`http://x/api/companies/${c.id}`), baseEnv, ctx)).json());
    expect(detail.company).toMatchObject({ contractPlan: c.contractPlan, contractSrc: c.contractSrc, service: c.service });
  });
});

describe('/api/scout-unused/stats（ダッシュボードの集計）', () => {
  beforeAll(() => installFakeCache());
  afterAll(() => uninstallFakeCache());

  it('月 × 理由 × CS 担当 × 種別 × プラン の企業数。months は古い順、D1 無しでも返る', async () => {
    const res = await app.fetch(new Request('http://x/api/scout-unused/stats'), baseEnv, ctx);
    expect(res.status).toBe(200);
    const body = ScoutUnusedStatsResponseSchema.parse(await res.json());
    expect(body.months.length).toBeGreaterThan(6);
    expect([...body.months].sort()).toEqual(body.months);
    expect(body.rows.some((r) => r.reason === null)).toBe(true);
    expect(body.rows.every((r) => r.n > 0)).toBe(true);
    const withD1 = await app.fetch(new Request('http://x/api/scout-unused/stats'), { ...baseEnv, CMS_DB: createFakeD1() as unknown as D1Database }, ctx);
    expect(ScoutUnusedStatsResponseSchema.parse(await withD1.json()).rows.reduce((a, r) => a + r.n, 0)).toBe(body.rows.reduce((a, r) => a + r.n, 0));
  });

  it('buildScoutUnusedStats: D1 の登録は同じ企業・月のマートの行を置き換え、無ければ足す（担当・種別はマスタから）。D1 で削除した月はアプリの行だけ外す', () => {
    const mart = [
      { month_ym: '2026-09', entity_key: '1', company_id: '1', sales_rep: '田辺', unused_reason: '7. その他の理由', source: 'sheet', company_type: '直接', contract_plan_unified: '広告掲載型' },
      { month_ym: '2026-09', entity_key: '2', company_id: '2', sales_rep: '田辺', unused_reason: null, source: 'sheet', company_type: '直接', contract_plan_unified: '広告掲載型' },
      { month_ym: '2026-10', entity_key: '3', company_id: '3', sales_rep: '八木', unused_reason: '5. 応募で十分間に合うのでスカウト不要', source: 'app', company_type: '紹介', contract_plan_unified: '成果報酬（導入金なし）' },
      { month_ym: '2026-10', entity_key: 'n:名前だけ', company_id: null, sales_rep: null, unused_reason: '7. その他の理由', source: 'sheet', company_type: null, contract_plan_unified: null },
    ];
    const owners = [{ company_id: '9', cs_owner_name_default: '高柳 瑞沙', company_type: '派遣', contract_plan_unified: '成果報酬（導入金あり）' }];
    const d1 = (company_id: number, target_month: string, reason: string | null, deleted = false): ScoutUnusedRow => ({ company_id, target_month, reason, remarks: null, created_by: 'a', created_at: 't', updated_by: 'a', updated_at: 't', deleted_at: deleted ? 't' : null, bq_synced_at: null, bq_error: null });
    const out = buildScoutUnusedStats(mart, owners, [d1(2, '2026-09', '1. 企業担当者の作業時間取れず未利用'), d1(9, '2026-10', '6. 既に採用でき、案件クローズ'), d1(3, '2026-10', null, true), d1(1, '2026-09', null, true)]);
    expect(out.months).toEqual(['2026-09', '2026-10']);
    const find = (month: string, reason: string | null) => out.rows.filter((r) => r.month === month && r.reason === reason);
    // 2 は D1 の理由に置き換わる（担当はマートの行のまま、出所は app）
    expect(find('2026-09', '1. 企業担当者の作業時間取れず未利用')).toEqual([{ month: '2026-09', reason: '1. 企業担当者の作業時間取れず未利用', rep: '田辺', type: '直接', plan: '広告掲載型', source: 'app', n: 1 }]);
    expect(find('2026-09', null)).toEqual([]);
    // 9 はマートに無いので足す（担当・種別・プランはマスタから）
    expect(find('2026-10', '6. 既に採用でき、案件クローズ')).toEqual([{ month: '2026-10', reason: '6. 既に採用でき、案件クローズ', rep: '高柳 瑞沙', type: '派遣', plan: '成果報酬（導入金あり）', source: 'app', n: 1 }]);
    // 3 はアプリの行を D1 で削除済み → 外す。1 はシートの行なので D1 の削除では消えない
    expect(find('2026-10', '5. 応募で十分間に合うのでスカウト不要')).toEqual([]);
    expect(find('2026-09', '7. その他の理由')).toHaveLength(1);
    expect(out.rows.reduce((a, r) => a + r.n, 0)).toBe(4);
  });
});
