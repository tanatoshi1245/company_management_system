import { useMemo } from 'react';
import type { AttributesResponse, CompanyDetailResponse, JobRow, JobsResponse, SeriesResponse } from '../../../shared/schema/company';
import { MAX_DAY_RANGE, rangeDays, type Grain } from '../../../shared/calendar/buckets';
import type { BenchRow } from '../../../shared/schema/board';
import { makeContext, scoreCompany, type ScoredCompany } from '../../../shared/metrics/score';
import { IN_SELECTION_KEYS, LEVEL_ATTRIBUTES, SELECTION_CARD_KEYS } from '../../../shared/labels';
import { addDays, endOfMonth, isYmd, monthOf, startOfWeek } from '../../../shared/calendar/periods';
import type { PieMode } from './components/AttributePiePanel';

export interface SeriesByMonth {
  /** x 軸のキー: 月別は月（YYYY-MM）、週別 / 日別はバケツの最初の日（YYYY-MM-DD） */
  months: string[];
  /** 表示期間の最初の月 */
  fromMonth: string;
  /** 契約開始がマートの窓（直近 13 か月 + 当月）より前で、表示の起点を窓の先頭にしている */
  truncated: boolean;
  /** 当月（最後の点）は途中経過 */
  partialLast: boolean;
}

/** 属性 1 値の件数（円グラフの 1 スライス） */
export interface AttributeBreakdown {
  value: string;
  count: number;
}

/** 選択期間（契約期間中・窓内の月）・選択アカウントの累積 */
export interface Totals {
  months: string[];
  fromMonth: string;
  truncated: boolean;
  /** 期間に掲載期間が重なる求人数（set_id で重複排除。jobs の一覧から数える） */
  jobsDistinct: number | null;
  views: number;
  apps: number;
  hiresApp: number;
  sent: number;
  intReply: number;
  hiresScout: number;
  /** 現在の選考中（期間の終了月に応募 / 興味あり返信した人の現ステータス件数） */
  inSel: number;
}

export interface CompanyModel {
  scored: ScoredCompany;
  months: string[];
  /** 表示期間（from〜to のうち契約期間に入る月） */
  period: string[];
  totals: Totals;
  /** 閲覧件数・応募件数の単月推移（求人選択時はその求人） */
  viewsApps: SeriesByMonth & { views: number[]; apps: number[] };
  /** スカウト送信数・興味あり返信数（返信月基準）の単月推移（求人フィルタは効かない） */
  scoutTrend: SeriesByMonth & { sent: number[]; intReply: number[] };
  /** 選考状況のカード: 期間中に応募 / 興味あり返信した人の、今のステータス別の人数（st06〜st11。求人選択時は応募側だけ） */
  selection: Record<string, number>;
  /** 選択中の求人（求人 API の集約行）。未選択・期間内にデータ無しは null */
  jobRow: JobRow | null;
  /** 期間の粒度（月別 / 週別 / 日別） */
  grain: Grain;
  /** 週別 / 日別: バケツの最初の日 → 最後の日（目盛・ツールチップの表示用）。月別は空 */
  bucketEnd: Record<string, string>;
  /** 週別 / 日別で、推移のデータ（/series）をまだ取得できていない（数値は 0 のまま） */
  seriesPending: boolean;
}

export type CompanyTab = 'jobs' | 'scout' | 'selection';
export const COMPANY_TABS: { key: CompanyTab; label: string }[] = [
  { key: 'jobs', label: '求人の実績' },
  { key: 'scout', label: 'スカウトの実績' },
  { key: 'selection', label: '選考状況' },
];

export interface PeriodSelection {
  /** 月別の期間（月）。週別 / 日別では dfrom / dto の月 */
  from: string;
  to: string;
  /** 期間の粒度: month = 月別（既定）/ week = 週別（月曜始まり）/ day = 日別（最大 93 日） */
  grain: Grain;
  /** 週別 / 日別の期間（日付）。月別のときは期間の最初の月の 1 日〜最後の月の末日（当月はデータ最終日） */
  dfrom: string;
  dto: string;
  /** '' = 全体、それ以外はアカウント種別（直接 / 紹介 / 派遣） */
  account: string;
  /** '' = 全求人、それ以外は求人キー（set_id / job_id、または 'direct'） */
  job: string;
}

interface Agg {
  jobs: number;
  sent: number;
  intReply: number;
  apps: number;
  views: number;
  hiresApp: number;
  hiresScout: number;
  inSel: number;
}

/** 値の先頭の番号（"6. ネイティヴ" → 6）。無ければ null */
function levelNo(v: string): number | null {
  const m = /^(\d+)\./.exec(v);
  return m ? Number(m[1]) : null;
}

/** 属性の値を並べる: 語学レベルは番号の降順、他は件数順。(未入力) は末尾 */
function sortBreakdown(type: string, rows: AttributeBreakdown[]): AttributeBreakdown[] {
  return rows.sort((a, b) => {
    if (a.value === '(未入力)') return 1;
    if (b.value === '(未入力)') return -1;
    if (LEVEL_ATTRIBUTES.has(type)) return (levelNo(b.value) ?? -1) - (levelNo(a.value) ?? -1) || b.count - a.count;
    return b.count - a.count;
  });
}

/** 期間の既定: 開始 = 契約開始月（窓より前なら窓の先頭）、終了 = 当月（API の month） */
export function defaultPeriod(d: CompanyDetailResponse): { from: string; to: string } {
  const start = monthOf(d.company.contract.from);
  const first = d.meta.months[0];
  return { from: start > first ? (start > d.meta.month ? d.meta.month : start) : first, to: d.meta.month };
}

/** 日付で選べる範囲: 窓の最初の月の 1 日 〜 データ最終日（マートは前日分まで。無ければ今日） */
export function dateWindow(d: CompanyDetailResponse): { min: string; max: string } {
  const min = `${d.meta.months[0]}-01`;
  const max = d.meta.dataDate >= min ? d.meta.dataDate : d.meta.asOf;
  return { min, max };
}

/** 週別の既定の週数（直近 12 週）と、日別の既定の日数（直近 30 日） */
export const DEFAULT_WEEKS = 12;
export const DEFAULT_DAYS = 30;

/** 週別 / 日別の期間を確定させる（窓の外は窓に寄せる。週別は月曜〜日曜に揃える。日別は最大 93 日） */
export function resolveDateRange(d: CompanyDetailResponse, grain: 'week' | 'day', dfrom: string, dto: string): { dfrom: string; dto: string } {
  const { min, max } = dateWindow(d);
  const clamp = (v: string) => (v < min ? min : v > max ? max : v);
  let to = isYmd(dto) ? clamp(dto) : max;
  let from = isYmd(dfrom) ? clamp(dfrom) : grain === 'week' ? addDays(startOfWeek(to), -7 * (DEFAULT_WEEKS - 1)) : addDays(to, -(DEFAULT_DAYS - 1));
  if (from > to) from = to;
  if (grain === 'week') {
    from = clamp(startOfWeek(from));
    to = clamp(addDays(startOfWeek(to), 6));
  } else if (rangeDays(from, to) > MAX_DAY_RANGE) {
    from = addDays(to, -(MAX_DAY_RANGE - 1));
  }
  return { dfrom: clamp(from), dto: to };
}

/** 期間のクイック選択（プリセット）1 件。月別は from / to（月）、週別 / 日別は dfrom / dto（日付） */
export interface PeriodPreset {
  key: string;
  /** 個数（か月 / 週 / 日）。0 = 既定（月別の「契約開始から」）・当月など個数で表さないもの */
  n: number;
  from?: string;
  to?: string;
  dfrom?: string;
  dto?: string;
}

/** 粒度ごとのクイック選択。月別 = 契約開始から（既定）/ 直近 3・6・12 か月、週別 = 直近 4・12・26 週、日別 = 直近 7・30・90 日。終わりはいつも最新（当月 / データ最終日） */
export function periodPresets(d: CompanyDetailResponse, grain: Grain): PeriodPreset[] {
  const months = d.meta.months;
  const { min, max } = dateWindow(d);
  if (grain === 'month') {
    const last = months[months.length - 1];
    const start = monthOf(d.company.contract.from);
    const contractFrom = start > months[0] ? (start > last ? last : start) : months[0];
    const back = (n: number) => months[Math.max(0, months.length - n)];
    return [{ key: 'contract', n: 0, from: contractFrom, to: last }, ...[3, 6, 12].map((n) => ({ key: `m${n}`, n, from: back(n), to: last }))];
  }
  if (grain === 'week') {
    return [4, 12, 26].map((n) => {
      const from = addDays(startOfWeek(max), -7 * (n - 1));
      return { key: `w${n}`, n, dfrom: from < min ? min : from, dto: max };
    });
  }
  return [7, 30, 90].map((n) => {
    const from = addDays(max, -(n - 1));
    return { key: `d${n}`, n, dfrom: from < min ? min : from, dto: max };
  });
}

/** いまの期間がプリセットと同じか */
export function isPresetActive(sel: PeriodSelection, p: PeriodPreset): boolean {
  return sel.grain === 'month' ? sel.from === p.from && sel.to === p.to : sel.dfrom === p.dfrom && sel.dto === p.dto;
}

/** 期間の長さ（月別 = 月数、週別 = 週数、日別 = 日数） */
export function periodLength(d: CompanyDetailResponse, sel: PeriodSelection): number {
  if (sel.grain === 'month') return d.meta.months.filter((m) => m >= sel.from && m <= sel.to).length;
  const days = rangeDays(sel.dfrom, sel.dto);
  return sel.grain === 'week' ? Math.ceil(rangeDays(startOfWeek(sel.dfrom), sel.dto) / 7) : days;
}

/**
 * 期間を同じ長さだけ前（dir = -1）/ 後（+1）へずらす。窓（月別 = マートの月、週別 / 日別 = 窓の最初の月の 1 日〜データ最終日）の外へは出さない。
 * 動かせないときは null（ボタンを無効にする）
 */
export function shiftPeriod(d: CompanyDetailResponse, sel: PeriodSelection, dir: -1 | 1): { from?: string; to?: string; dfrom?: string; dto?: string } | null {
  if (sel.grain === 'month') {
    const months = d.meta.months;
    const i = months.indexOf(sel.from);
    const j = months.indexOf(sel.to);
    if (i < 0 || j < 0) return null;
    const len = j - i + 1;
    const ni = i + dir * len;
    const nj = j + dir * len;
    // 端に当たるときは、端までの分だけずらす（長さは保つ）
    const shift = dir < 0 ? Math.max(ni, 0) - i : Math.min(nj, months.length - 1) - j;
    if (shift === 0) return null;
    return { from: months[i + shift], to: months[j + shift] };
  }
  const { min, max } = dateWindow(d);
  if (sel.grain === 'week') {
    const s = startOfWeek(sel.dfrom);
    const weeks = Math.ceil(rangeDays(s, sel.dto) / 7);
    const ns = addDays(s, dir * 7 * weeks);
    const ne = addDays(ns, 7 * weeks - 1);
    if (dir < 0 && addDays(s, -1) < min) return null;
    if (dir > 0 && sel.dto >= max) return null;
    return { dfrom: ns < min ? min : ns, dto: ne > max ? max : ne };
  }
  const len = rangeDays(sel.dfrom, sel.dto);
  if (dir < 0 && sel.dfrom <= min) return null;
  if (dir > 0 && sel.dto >= max) return null;
  let ns = addDays(sel.dfrom, dir * len);
  let ne = addDays(sel.dto, dir * len);
  if (ns < min) {
    ns = min;
    ne = addDays(min, len - 1);
  }
  if (ne > max) {
    ne = max;
    ns = addDays(max, -(len - 1));
  }
  return { dfrom: ns < min ? min : ns, dto: ne };
}

/** URL の from / to / account / grain / dfrom / dto を検証して確定させる（窓の外・逆順・無いアカウントは既定に戻す） */
export function resolvePeriod(d: CompanyDetailResponse, url: { from: string; to: string; account: string; job?: string; grain?: string; dfrom?: string; dto?: string }): PeriodSelection {
  const def = defaultPeriod(d);
  const months = d.meta.months;
  const account = d.accounts.length > 1 && d.accounts.some((a) => a.type === url.account) ? url.account : '';
  const job = /^(\d{1,12}|direct)$/.test(url.job ?? '') ? (url.job as string) : '';
  if (url.grain === 'week' || url.grain === 'day') {
    const r = resolveDateRange(d, url.grain, url.dfrom ?? '', url.dto ?? '');
    return { from: monthOf(r.dfrom), to: monthOf(r.dto), grain: url.grain, dfrom: r.dfrom, dto: r.dto, account, job };
  }
  const to = months.includes(url.to) ? url.to : def.to;
  let from = months.includes(url.from) ? url.from : def.from;
  if (from > to) from = to;
  const { max } = dateWindow(d);
  const end = endOfMonth(`${to}-01`);
  return { from, to, grain: 'month', dfrom: `${from}-01`, dto: end > max && `${to}-01` <= max ? max : end, account, job };
}

/** 属性 API の応答 → 円グラフ用の内訳（mode × 属性種別 → 値と件数） */
export function buildBreakdown(attrs: AttributesResponse | null): Record<PieMode, Record<string, AttributeBreakdown[]>> {
  const acc: Record<PieMode, Map<string, Map<string, number>>> = { sent: new Map(), replied: new Map(), viewed: new Map(), applied: new Map() };
  const add = (mode: PieMode, type: string, value: string, n: number) => {
    if (n <= 0) return;
    const t = acc[mode].get(type) ?? new Map<string, number>();
    t.set(value, (t.get(value) ?? 0) + n);
    acc[mode].set(type, t);
  };
  for (const a of attrs?.rows ?? []) {
    if (a.kind === 'view') add('viewed', a.type, a.value, a.count);
    else if (a.kind === 'application') add('applied', a.type, a.value, a.count);
    else {
      add('sent', a.type, a.value, a.count);
      add('replied', a.type, a.value, a.interested);
    }
  }
  const out = { sent: {}, replied: {}, viewed: {}, applied: {} } as Record<PieMode, Record<string, AttributeBreakdown[]>>;
  for (const mode of ['sent', 'replied', 'viewed', 'applied'] as PieMode[]) {
    for (const [type, vals] of acc[mode]) out[mode][type] = sortBreakdown(type, Array.from(vals, ([value, count]) => ({ value, count })));
  }
  return out;
}

/** 日付の期間 start〜end に掲載期間が重なる求人数（set_id で重複排除）。週別 / 日別用 */
export function countJobsRange(jobs: CompanyDetailResponse['jobs'], start: string, end: string, account: string): number {
  const keys = new Set<string>();
  for (const j of jobs) {
    if (account && j.account !== account) continue;
    if (j.from <= end && (j.to === null || j.to >= start)) keys.add(j.key);
  }
  return keys.size;
}

/** 期間に掲載期間が重なる求人数（set_id で重複排除）。アカウント指定ならそのアカウントの求人だけ */
export function countJobs(jobs: CompanyDetailResponse['jobs'], from: string, to: string, account: string, asOf: string): number {
  const start = `${from}-01`;
  const end = to === monthOf(asOf) ? asOf : endOfMonth(`${to}-01`);
  const keys = new Set<string>();
  for (const j of jobs) {
    if (account && j.account !== account) continue;
    if (j.from <= end && (j.to === null || j.to >= start)) keys.add(j.key);
  }
  return keys.size;
}

export function useCompanyModel(d: CompanyDetailResponse | null, sel: PeriodSelection | null, jobs: JobsResponse | null = null, seriesRes: SeriesResponse | null = null): CompanyModel | null {
  return useMemo(() => {
    if (!d || !sel) return null;
    const month = d.meta.month;
    const benchForMonth: BenchRow[] = d.benchSeries.filter((b) => b.month === month);
    const ctx = makeContext(benchForMonth, d.meta.benchMinN, d.meta.bizDays.rate, d.meta.bizDays.elapsed, d.meta.isCurrentMonth);
    const scored = scoreCompany(d.company, ctx);
    const months = d.monthly.map((m) => m.month);
    // 週別 / 日別: /series のバケツ（期間・アカウント・求人で集計済み）から組み立てる。月次のマートと同じ fact の日付版なので、月で足せば月別の値に一致する
    if (sel.grain !== 'month') {
      const ready = seriesRes !== null && seriesRes.grain === sel.grain && seriesRes.from === sel.dfrom && seriesRes.to === sel.dto && (seriesRes.account ?? '') === sel.account && (seriesRes.job ?? '') === sel.job;
      const buckets = ready ? seriesRes.buckets : [];
      const keys = buckets.map((b) => b.start);
      const sumOf = (f: (b: SeriesResponse['buckets'][number]) => number) => buckets.reduce((a, b) => a + f(b), 0);
      const jobOn = sel.job !== '';
      const jobRow = jobOn && jobs !== null ? (jobs.rows.find((r) => r.key === sel.job) ?? null) : null;
      const selection: Record<string, number> = {};
      for (const k of SELECTION_CARD_KEYS) selection[k] = sumOf((b) => b.st[k] ?? 0);
      const last = buckets[buckets.length - 1];
      // 週別の最後の週がまだ日曜まで来ていなければ途中経過
      const partialLast = sel.grain === 'week' && Boolean(last) && last.end < addDays(startOfWeek(last.start), 6);
      const base = { months: keys, fromMonth: keys[0] ?? sel.dfrom, truncated: false, partialLast };
      const totals: Totals = {
        months: keys,
        fromMonth: base.fromMonth,
        truncated: false,
        jobsDistinct: jobOn ? (jobRow ? 1 : 0) : countJobsRange(d.jobs, sel.dfrom, sel.dto, sel.account),
        views: sumOf((b) => b.views),
        apps: sumOf((b) => b.apps),
        hiresApp: sumOf((b) => b.hiresApp),
        sent: sumOf((b) => b.sent),
        intReply: sumOf((b) => b.intReply),
        hiresScout: sumOf((b) => b.hiresScout),
        // 週別 / 日別の「選考中」は、期間中に応募 / 興味あり返信した人のうち今 選考中（面接調整中〜最終面接）の人数
        inSel: IN_SELECTION_KEYS.reduce((a, k) => a + (selection[k] ?? 0), 0),
      };
      return {
        scored,
        months,
        period: keys,
        totals,
        viewsApps: { ...base, views: buckets.map((b) => b.views), apps: buckets.map((b) => b.apps) },
        scoutTrend: { ...base, sent: buckets.map((b) => b.sent), intReply: buckets.map((b) => b.intReply) },
        selection,
        jobRow,
        grain: sel.grain,
        bucketEnd: Object.fromEntries(buckets.map((b) => [b.start, b.end])),
        seriesPending: !ready,
      };
    }
    // 選択期間 from〜to の月をそのまま使う（契約期間で切らない。既定の開始は契約開始月だが、前に広げれば前回の契約期間の実績も見られる。2026-11-04〜）
    const startMonth = monthOf(d.company.contract.from);
    const period = months.filter((m) => m >= sel.from && m <= sel.to);
    const truncated = startMonth < months[0] && sel.from === months[0];
    const partialLast = d.meta.isCurrentMonth && period[period.length - 1] === month;
    const base = { months: period, fromMonth: period[0] ?? sel.from, truncated, partialLast };
    // 値の元: 全体は monthly、アカウント指定は accountMonthly のその種別の行
    const byMonth = new Map<string, Agg>();
    if (sel.account) {
      for (const r of d.accountMonthly) if (r.account === sel.account) byMonth.set(r.month, r);
    } else {
      for (const r of d.monthly) byMonth.set(r.month, r);
    }
    const series = (k: keyof Agg) => period.map((m) => byMonth.get(m)?.[k] ?? 0);
    const sum = (xs: number[]) => xs.reduce((a, v) => a + v, 0);
    // 求人フィルタ: 求人 API の月次（応募側だけ）で閲覧・応募・採用（応募経由）・選考状況を差し替える。スカウトは求人に紐付かないのでそのまま
    const jobOn = sel.job !== '' && jobs !== null && jobs.job === sel.job;
    const jobRow = jobOn ? (jobs.rows.find((r) => r.key === sel.job) ?? null) : null;
    const jobByMonth = new Map<string, JobsResponse['monthly'][number]>();
    if (jobOn) for (const r of jobs.monthly) jobByMonth.set(r.month, r);
    const jobSeries = (k: 'views' | 'apps' | 'hiresApp') => period.map((m) => jobByMonth.get(m)?.[k] ?? 0);
    const stSource = (m: string): Record<string, number> => (jobOn ? jobByMonth.get(m)?.st : sel.account ? d.accountMonthly.find((r) => r.account === sel.account && r.month === m)?.st : d.monthly.find((r) => r.month === m)?.st) ?? {};
    const selection: Record<string, number> = {};
    for (const k of SELECTION_CARD_KEYS) selection[k] = period.reduce((a, m) => a + (stSource(m)[k] ?? 0), 0);
    const totals: Totals = {
      months: period,
      fromMonth: base.fromMonth,
      truncated,
      jobsDistinct: jobOn ? (jobRow ? 1 : 0) : countJobs(d.jobs, sel.from, sel.to, sel.account, d.meta.asOf),
      views: jobOn ? sum(jobSeries('views')) : sum(series('views')),
      apps: jobOn ? sum(jobSeries('apps')) : sum(series('apps')),
      hiresApp: jobOn ? sum(jobSeries('hiresApp')) : sum(series('hiresApp')),
      sent: sum(series('sent')),
      intReply: sum(series('intReply')),
      hiresScout: sum(series('hiresScout')),
      inSel: byMonth.get(sel.to)?.inSel ?? 0,
    };
    return {
      scored,
      months,
      period,
      totals,
      viewsApps: { ...base, views: jobOn ? jobSeries('views') : series('views'), apps: jobOn ? jobSeries('apps') : series('apps') },
      scoutTrend: { ...base, sent: series('sent'), intReply: series('intReply') },
      selection,
      jobRow,
      grain: 'month',
      bucketEnd: {},
      seriesPending: false,
    };
  }, [d, sel, jobs, seriesRes]);
}
