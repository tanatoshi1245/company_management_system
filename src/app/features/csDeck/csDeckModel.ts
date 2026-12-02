import type { CompanyDetailResponse } from '../../../shared/schema/company';
import { addMonths, monthOf } from '../../../shared/calendar/periods';
import { countJobs } from '../company/companyModel';
import { buildInsights, type DeckMonth, type Insights } from '../../../shared/csDeck/insights';
import { renewalDue, renewalEligibility, renewalPlan, type RenewalPlan, type RenewalReason } from '../../../shared/csDeck/renewal';
import { CsDeckInputSchema, CS_DECK_TEMPLATES, emptyCsDeckInput, type CsDeckInput, type CsDeckTemplateId } from '../../../shared/csDeck/schema';

/**
 * 月次レポートの、画面を持たない部分: 企業詳細の応答 → スライドに出す数値、入力 → 保存できる形、どのスライドを出すか。
 * 数値は企業ページの実績カードと同じ値（同じ API・同じ数え方）なので、企業ページと食い違わない。
 */

/** 推移に出す月数（対象月を含む） */
export const TREND_MONTHS = 6;
/** 選考状況の参考（システムのいまのステータス別の件数）に出す段階 */
export const SYSTEM_STAGES: { key: string; label: string }[] = [
  { key: 'st06_interview_adjusting', label: '面接調整中' },
  { key: 'st07_interview_1st', label: '一次面接' },
  { key: 'st08_interview_2nd', label: '二次面接' },
  { key: 'st09_interview_3rd', label: '三次面接' },
  { key: 'st10_interview_final', label: '最終面接' },
  { key: 'st11_hired', label: '採用' },
];

export interface DeckData {
  company: {
    id: string;
    name: string;
    plan: string | null;
    type: string;
    contractKind: string;
    service: string | null;
    contract: { from: string; to: string | null };
    /** 月あたりのスカウト枠（契約期間の合計で持つ企業・枠なしは null） */
    scoutLimitMonthly: number | null;
    scoutLimit: number | null;
    scoutLimitPeriod: 'month' | 'contract';
    jobLimit: number | null;
    /** CS 担当の名前（表紙の担当。無ければ出さない） */
    ownerName: string | null;
  };
  month: string;
  /** 今日（JST）と、データの最終日 */
  asOf: string;
  dataDate: string;
  /** 対象月がまだ途中（当月） */
  partial: boolean;
  /** 数値が見本（サンプルデータ） */
  sample: boolean;
  cur: DeckMonth;
  prev: DeckMonth | null;
  /** 推移（古い月 → 対象月。マートの窓にある月だけ） */
  trend: DeckMonth[];
  /** システムのいまのステータス別の件数（対象月に応募・興味あり返信した人。参考） */
  systemSelection: { label: string; count: number }[];
  renewal: { reason: RenewalReason; plan: RenewalPlan | null; due: boolean };
}

/** 選べる対象月（マートの窓のうち、契約が始まった月以降。新しい順） */
export function deckMonths(d: CompanyDetailResponse): string[] {
  const start = monthOf(d.company.contract.from);
  const inContract = d.meta.months.filter((m) => m >= start);
  return [...(inContract.length ? inContract : d.meta.months)].sort().reverse();
}

/** 既定の対象月: 月の前半（15 日まで）は前月（締まった月を振り返る）、後半は当月 */
export function defaultDeckMonth(d: CompanyDetailResponse): string {
  const months = deckMonths(d);
  const cur = monthOf(d.meta.asOf);
  const want = Number(d.meta.asOf.slice(8, 10)) <= 15 ? addMonths(cur, -1) : cur;
  return months.includes(want) ? want : (months[0] ?? cur);
}

export function buildDeckData(d: CompanyDetailResponse, month: string, sample: boolean): DeckData {
  const asOf = d.meta.asOf;
  const byMonth = new Map(d.monthly.map((m) => [m.month, m]));
  const row = (ym: string): DeckMonth | null => {
    const m = byMonth.get(ym);
    if (!m) return null;
    return { month: ym, jobs: countJobs(d.jobs, ym, ym, '', asOf), newJobs: m.newJobs, views: m.views, apps: m.apps, sent: m.sent, intReply: m.intReply, hires: m.hires };
  };
  const zero: DeckMonth = { month, jobs: 0, newJobs: 0, views: 0, apps: 0, sent: 0, intReply: 0, hires: 0 };
  const cur = row(month) ?? zero;
  const prev = row(addMonths(month, -1));
  const trend: DeckMonth[] = [];
  for (let i = TREND_MONTHS - 1; i >= 0; i--) {
    const r = row(addMonths(month, -i));
    if (r) trend.push(r);
  }
  const st = byMonth.get(month)?.st ?? {};
  const c = d.company;
  const period = c.limits.period;
  const reason = renewalEligibility({ contractKind: c.contractKind, service: c.service, from: c.contract.from, to: c.contract.to });
  const plan = reason === 'ok' && c.contract.to ? renewalPlan(c.contract.from, c.contract.to) : null;
  return {
    company: {
      id: c.id,
      name: c.name,
      plan: c.plan,
      type: c.type,
      contractKind: c.contractKind,
      service: c.service,
      contract: { from: c.contract.from, to: c.contract.to },
      scoutLimitMonthly: period === 'month' ? c.limits.scout : null,
      scoutLimit: c.limits.scout,
      scoutLimitPeriod: period,
      jobLimit: c.limits.job,
      ownerName: c.owner.name,
    },
    month,
    asOf,
    dataDate: d.meta.dataDate,
    partial: month === monthOf(asOf),
    sample,
    cur,
    prev,
    trend,
    systemSelection: SYSTEM_STAGES.map((s) => ({ label: s.label, count: Number(st[s.key] ?? 0) })),
    renewal: { reason, plan, due: Boolean(plan && c.contract.to && renewalDue(plan, c.contract.to, asOf)) },
  };
}

export const deckInsights = (data: DeckData): Insights => buildInsights({ cur: data.cur, prev: data.prev, partial: data.partial, scoutLimit: data.company.scoutLimitMonthly });

/** 候補を入力へ入れる（空の欄だけ。CS が書いた内容は上書きしない） */
export function fillSuggestions(input: CsDeckInput, s: Insights): CsDeckInput {
  return { ...input, good: input.good.some((x) => x.trim()) ? input.good : s.good, improve: input.improve.some((x) => x.trim()) ? input.improve : s.improve, strategy: input.strategy.some((x) => x.title.trim() || x.action.trim()) ? input.strategy : s.strategy };
}

/** 保存できる形にそろえる（前後の空白を取り、空の行を落とす） */
export function cleanInput(input: CsDeckInput): CsDeckInput {
  const tr = (s: string) => s.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim();
  return {
    v: 1,
    hearingDate: input.hearingDate,
    selection: input.selection.map((r) => ({ position: tr(r.position), stage: r.stage, count: Number.isFinite(r.count) ? Math.max(0, Math.min(999, Math.round(r.count))) : 0, note: tr(r.note) })).filter((r) => r.position),
    good: input.good.map(tr).filter(Boolean),
    improve: input.improve.map(tr).filter(Boolean),
    strategy: input.strategy.map((r) => ({ title: tr(r.title), action: tr(r.action), goal: tr(r.goal) })).filter((r) => r.title && r.action),
    contract: { include: input.contract.include, price: tr(input.contract.price), note: tr(input.contract.note) },
    omit: CS_DECK_TEMPLATES.filter((id) => input.omit.includes(id)),
  };
}

export interface InputIssue {
  path: string;
  message: string;
}

/** 保存できるか（上限を超えた欄など）。問題が無ければ、保存する形を返す */
export function validateInput(input: CsDeckInput): { ok: true; input: CsDeckInput } | { ok: false; issues: InputIssue[] } {
  const parsed = CsDeckInputSchema.safeParse(cleanInput(input));
  if (parsed.success) return { ok: true, input: parsed.data };
  return { ok: false, issues: parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })) };
}

/** 保存した入力（無ければ空）を、画面で編集する形にする */
export const toEditable = (saved: CsDeckInput | null): CsDeckInput => (saved ? { ...saved, selection: saved.selection.map((r) => ({ ...r })), strategy: saved.strategy.map((r) => ({ ...r })), contract: { ...saved.contract } } : emptyCsDeckInput());

export const sameInput = (a: CsDeckInput, b: CsDeckInput): boolean => JSON.stringify(cleanInput(a)) === JSON.stringify(cleanInput(b));

export type SlideState = 'shown' | 'omitted' | 'empty';

export interface SlidePlan {
  id: CsDeckTemplateId;
  state: SlideState;
}

/** 契約のご提案のスライドを出すか（auto = 自動のご提案の対象で、時期に入っているとき） */
export function contractShown(data: DeckData, input: CsDeckInput): boolean {
  if (input.contract.include === 'off') return false;
  if (input.contract.include === 'on') return true;
  return data.renewal.reason === 'ok' && data.renewal.due;
}

/**
 * 資料の並びと、それぞれを出すか。
 *   omitted = CS が外した / empty = 中身が無いので出さない（入力すれば出る）/ shown = 出す
 */
export function planSlides(data: DeckData, input: CsDeckInput): SlidePlan[] {
  const c = cleanInput(input);
  const has: Record<CsDeckTemplateId, boolean> = {
    cover: true,
    'review.kpi': true,
    'review.trend': data.trend.length >= 2,
    'review.selection': c.selection.length > 0,
    'review.points': c.good.length + c.improve.length > 0,
    'plan.strategy': c.strategy.length > 0,
    'plan.contract': contractShown(data, input),
  };
  return CS_DECK_TEMPLATES.map((id) => ({ id, state: input.omit.includes(id) ? 'omitted' : has[id] ? 'shown' : 'empty' }));
}

export const shownSlides = (plan: SlidePlan[]): CsDeckTemplateId[] => plan.filter((p) => p.state === 'shown').map((p) => p.id);

/** PDF のファイル名（企業名の、ファイル名に使えない文字は置き換える） */
export function pdfFilename(companyName: string, month: string): string {
  const safe = companyName.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '_').trim().slice(0, 60) || 'company';
  return `月次レポート_${safe}_${month}.pdf`;
}

/** "2026-11" → "2026年11月" */
export const ymJa = (ym: string): string => `${ym.slice(0, 4)}年${Number(ym.slice(5, 7))}月`;
/** "2026-11-05" → "2026年11月5日" */
export const ymdJa = (ymd: string): string => `${ymd.slice(0, 4)}年${Number(ymd.slice(5, 7))}月${Number(ymd.slice(8, 10))}日`;
