import type { AttributesResponse, CompanyDetailResponse, JobsResponse } from '../../../shared/schema/company';
import { addMonths, monthOf } from '../../../shared/calendar/periods';
import { ATTRIBUTE_LABEL, type AttributeType } from '../../../shared/labels';
import { indexBenchmarks, lookupBenchmark } from '../../../shared/metrics/benchmark';
import { countJobs } from '../company/companyModel';
import { buildInsights, type DeckMonth, type Insights } from '../../../shared/csDeck/insights';
import { renewalDue, renewalEligibility, renewalPlan, type RenewalPlan, type RenewalReason } from '../../../shared/csDeck/renewal';
import { DECK_PRESETS, kindOfContract, type SlideLevel } from '../../../shared/csDeck/presets';
import { CsDeckInputSchema, CS_DECK_TEMPLATES, emptyCsDeckInput, type CsDeckInput, type CsDeckKind, type CsDeckLang, type CsDeckPlan, type CsDeckScene, type CsDeckTemplateId } from '../../../shared/csDeck/schema';
import { dMd, dNum } from '../../../shared/csDeck/format';

/**
 * 月次レポートの、画面を持たない部分: 企業詳細・属性・求人の応答 → スライドに出す数値、入力 → 保存できる形、どのスライドを出すか。
 * 数値は企業ページと同じ API・同じ数え方なので、企業ページと食い違わない（docs/月次レポート.md §3）。
 */

/** 月別の表・推移に出す月数の上限（対象月を含む。スライドに入る列の数） */
export const PERIOD_MONTHS_MAX = 12;
/** 求人別の表に出す件数（1 枚に入る行の数） */
export const JOBS_ROWS = 12;
/** 属性ごとに出す上位の数 */
export const AUDIENCE_TOP = 3;
/** 属性のスライドに出す切り口（マートにあるもの。国籍・業種は無い） */
export const AUDIENCE_TYPES: AttributeType[] = ['japanese_level', 'english_level', 'residence_prefecture', 'age_group', 'current_income_range', 'experienced_occupation'];
export const AUDIENCE_LABEL_EN: Record<AttributeType, string> = {
  japanese_level: 'Japanese level',
  english_level: 'English level',
  residence_prefecture: 'Residence',
  experienced_occupation: 'Experienced occupation',
  desired_occupation: 'Desired occupation',
  current_income_range: 'Current income',
  desired_income_range: 'Desired income',
  age_group: 'Age',
};
export const audienceLabel = (lang: CsDeckLang, t: AttributeType): string => (lang === 'en' ? AUDIENCE_LABEL_EN[t] : ATTRIBUTE_LABEL[t]);

/** 選考状況の参考（システムのいまのステータス別の件数）に出す段階 */
export const SYSTEM_STAGES: { key: string; label: string }[] = [
  { key: 'st06_interview_adjusting', label: '面接調整中' },
  { key: 'st07_interview_1st', label: '一次面接' },
  { key: 'st08_interview_2nd', label: '二次面接' },
  { key: 'st09_interview_3rd', label: '三次面接' },
  { key: 'st10_interview_final', label: '最終面接' },
  { key: 'st11_hired', label: '採用' },
];

export interface AudienceBlock {
  type: AttributeType;
  /** 上位の値と、その切り口の中での割合（0〜1。未入力も分母に入れる） */
  rows: { value: string; share: number }[];
}
export interface JobLine {
  key: string;
  title: string;
  views: number;
  apps: number;
  direct: boolean;
  hot: boolean;
}

export interface DeckData {
  lang: CsDeckLang;
  scene: CsDeckScene;
  kind: CsDeckKind;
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
  /** 期間の月（古い月 → 対象月）。契約の開始月から。長い契約は直近 12 か月 */
  months: DeckMonth[];
  /** 期間の合計 */
  totals: Omit<DeckMonth, 'month' | 'jobs'>;
  /** 期間が契約の開始月より後から始まっている（マートの窓か、列の数の上限で切れた） */
  truncated: boolean;
  /** 同じ業種 × 企業種別の、対象月のスカウト返信率の中央値（無ければ null） */
  benchReplyRate: number | null;
  /** 属性（読み込み中・取れなかったときは null）。期間は、定例 = 対象月、更新 = 期間全体 */
  audience: { viewers: AudienceBlock[]; applicants: AudienceBlock[] } | null;
  /** 求人別（閲覧の多い順。読み込み中・取れなかったときは null） */
  jobs: JobLine[] | null;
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

/** 期間の最初の月: 契約の開始月。ただし、マートの窓と、列の数の上限（12 か月）で切る */
export function periodStart(d: CompanyDetailResponse, month: string): string {
  const contract = monthOf(d.company.contract.from);
  const windowStart = [...d.meta.months].sort()[0] ?? month;
  const cap = addMonths(month, -(PERIOD_MONTHS_MAX - 1));
  return [contract, windowStart, cap].sort().pop()!;
}

/** 属性・求人の API に渡す期間（月）。定例 = 対象月だけ、更新 = 期間全体 */
export const detailRange = (d: CompanyDetailResponse, month: string, scene: CsDeckScene): { from: string; to: string } => ({ from: scene === 'renewal' ? periodStart(d, month) : month, to: month });

export function buildAudience(res: AttributesResponse | null): DeckData['audience'] {
  if (!res) return null;
  const block = (kind: 'view' | 'application'): AudienceBlock[] =>
    AUDIENCE_TYPES.map((type) => {
      const rows = res.rows.filter((r) => r.kind === kind && r.type === type);
      const total = rows.reduce((a, r) => a + r.count, 0);
      const top = rows
        .filter((r) => r.value && r.value !== '(未入力)' && r.count > 0)
        .sort((a, b) => b.count - a.count)
        .slice(0, AUDIENCE_TOP)
        .map((r) => ({ value: r.value, share: total > 0 ? r.count / total : 0 }));
      return { type, rows: top };
    }).filter((b) => b.rows.length > 0);
  return { viewers: block('view'), applicants: block('application') };
}

export function buildJobs(res: JobsResponse | null): JobLine[] | null {
  if (!res) return null;
  return [...res.rows].sort((a, b) => b.views - a.views || b.apps - a.apps).map((r) => ({ key: r.key, title: r.title, views: r.views, apps: r.apps, direct: r.direct, hot: Boolean(r.hot) }));
}

export interface BuildArgs {
  detail: CompanyDetailResponse;
  month: string;
  scene: CsDeckScene;
  input: Pick<CsDeckInput, 'lang' | 'kind'>;
  sample: boolean;
  attributes?: AttributesResponse | null;
  jobs?: JobsResponse | null;
}

export function buildDeckData({ detail: d, month, scene, input, sample, attributes = null, jobs = null }: BuildArgs): DeckData {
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
  const start = periodStart(d, month);
  const months: DeckMonth[] = [];
  for (let ym = start; ym <= month; ym = addMonths(ym, 1)) {
    const r = row(ym);
    if (r) months.push(r);
  }
  const sum = (k: keyof Omit<DeckMonth, 'month'>) => months.reduce((a, r) => a + r[k], 0);
  const st = byMonth.get(month)?.st ?? {};
  const c = d.company;
  const period = c.limits.period;
  const reason = renewalEligibility({ contractKind: c.contractKind, service: c.service, from: c.contract.from, to: c.contract.to });
  // 日付の目安（ご提案の開始・お申込みの目安・更新後の期間）は、契約に終了日があれば出す。自動のご提案の対象か（reason）は別に持つ
  const plan = c.contract.to && c.contract.to >= c.contract.from ? renewalPlan(c.contract.from, c.contract.to) : null;
  const bench = lookupBenchmark(indexBenchmarks(d.benchSeries.filter((b) => b.month === month)), c.ind, c.type, 'reply_rate', d.meta.benchMinN);
  return {
    lang: input.lang,
    scene,
    kind: input.kind === 'auto' ? kindOfContract(c.contractKind) : input.kind,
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
    months,
    totals: { newJobs: sum('newJobs'), views: sum('views'), apps: sum('apps'), sent: sum('sent'), intReply: sum('intReply'), hires: sum('hires') },
    truncated: start > monthOf(c.contract.from),
    benchReplyRate: bench.row?.median ?? null,
    audience: buildAudience(attributes),
    jobs: buildJobs(jobs),
    systemSelection: SYSTEM_STAGES.map((s) => ({ label: s.label, count: Number(st[s.key] ?? 0) })),
    renewal: { reason, plan, due: Boolean(plan && reason === 'ok' && c.contract.to && renewalDue(plan, c.contract.to, asOf)) },
  };
}

export const deckInsights = (data: DeckData): Insights => buildInsights({ cur: data.cur, prev: data.prev, partial: data.partial, scoutLimit: data.company.scoutLimitMonthly, lang: data.lang });

/** お伺い事項のひな形（場面ごと。CS が直す）。1 つ 70 文字まで（CS_DECK_LIMITS.question。超えると保存できない） */
export const QUESTION_TEMPLATES: Record<CsDeckScene, Record<CsDeckLang, string[]>> = {
  regular: {
    ja: ['現在、選考中の候補者はいらっしゃいますか（どの段階でしょうか）', '応募者・スカウト返信者の質について、お感じの点はありますか'],
    en: ['Are any candidates in your selection process now? At which stage?', 'How do you find the quality of applicants and scout respondents?'],
  },
  renewal: {
    ja: ['このご契約期間で、ご成約（内定承諾）に至った方は何名いらっしゃいますか', '現在、選考中の候補者はいらっしゃいますか（どの段階でしょうか）', '母集団形成でお困りの点はありますか'],
    en: ['How many hires (accepted offers) did you make in this contract term?', 'Are any candidates in your selection process now? At which stage?', 'Is there anything you find difficult in building your candidate pool?'],
  },
};

/** 候補を入力へ入れる（空の欄だけ。CS が書いた内容は上書きしない） */
export function fillSuggestions(input: CsDeckInput, s: Insights, scene: CsDeckScene): CsDeckInput {
  const has = (a: string[]) => a.some((x) => x.trim());
  return {
    ...input,
    facts: has(input.facts) ? input.facts : s.facts,
    issues: has(input.issues) ? input.issues : s.issues,
    strategy: input.strategy.some((x) => x.title.trim() || x.action.trim()) ? input.strategy : s.strategy,
    questions: has(input.questions) ? input.questions : QUESTION_TEMPLATES[scene][input.lang],
  };
}

/** Hot Job を設定した求人を、施策・オプションの行にする（結果の欄は CS が書く） */
export function hotJobOptions(data: DeckData, hotRows: { title: string; from: string | null; to: string }[]): CsDeckInput['options'] {
  return hotRows.slice(0, 5).map((h) => ({ name: `Hot Job: ${h.title}`.slice(0, 40), when: `${h.from ? dMd(h.from) : ''}${data.lang === 'en' ? '–' : '〜'}${dMd(h.to)}`, result: '' }));
}

/** 保存できる形にそろえる（前後の空白を取り、空の行を落とす） */
export function cleanInput(input: CsDeckInput): CsDeckInput {
  const tr = (s: string) => s.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim();
  const lines = (a: string[]) => a.map(tr).filter(Boolean);
  const num = (v: number, max: number) => (Number.isFinite(v) ? Math.max(0, Math.min(max, v)) : 0);
  const ids = (a: CsDeckTemplateId[]) => CS_DECK_TEMPLATES.filter((id) => a.includes(id));
  return {
    v: 2,
    lang: input.lang,
    kind: input.kind,
    hearingDate: input.hearingDate,
    questions: lines(input.questions),
    selection: input.selection.map((r) => ({ position: tr(r.position), stage: r.stage, count: Math.round(num(r.count, 999)), note: tr(r.note) })).filter((r) => r.position),
    hearingMemo: tr(input.hearingMemo),
    facts: lines(input.facts),
    issues: lines(input.issues),
    strategy: input.strategy.map((r) => ({ title: tr(r.title), action: tr(r.action), when: tr(r.when), goal: tr(r.goal) })).filter((r) => r.title && r.action),
    requests: lines(input.requests),
    rewrites: input.rewrites.map((r) => ({ label: tr(r.label), before: tr(r.before), after: tr(r.after) })).filter((r) => r.label && r.before && r.after),
    audienceNotes: lines(input.audienceNotes),
    options: input.options.map((r) => ({ name: tr(r.name), when: tr(r.when), result: tr(r.result) })).filter((r) => r.name),
    currentPrice: tr(input.currentPrice),
    plans: input.plans.map((p) => ({ name: tr(p.name), term: tr(p.term), jobs: tr(p.jobs), scouts: tr(p.scouts), extras: tr(p.extras), price: tr(p.price) })).filter((p) => p.name),
    planNote: tr(input.planNote),
    schedule: { feedbackBy: input.schedule.feedbackBy, applyBy: input.schedule.applyBy, note: tr(input.schedule.note) },
    terms: { rate: tr(input.terms.rate), minFee: tr(input.terms.minFee), payment: tr(input.terms.payment), renewalFee: tr(input.terms.renewalFee) },
    fee: { hired: input.fee.hired, nextFee: tr(input.fee.nextFee), note: tr(input.fee.note) },
    simulation: { salary: Math.round(num(input.simulation.salary, 1_000_000_000)), plans: input.simulation.plans.map((p) => ({ name: tr(p.name), term: tr(p.term), fixed: Math.round(num(p.fixed, 1_000_000_000)), ratePct: num(p.ratePct, 100) })).filter((p) => p.name) },
    omit: ids(input.omit),
    add: ids(input.add),
    // 並びは、入れた順を保つ（重複は落とす）
    order: input.order.filter((id, i, a) => (CS_DECK_TEMPLATES as readonly string[]).includes(id) && a.indexOf(id) === i),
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
export const toEditable = (saved: CsDeckInput | null, lang: CsDeckLang = 'ja'): CsDeckInput => (saved ? (JSON.parse(JSON.stringify(saved)) as CsDeckInput) : emptyCsDeckInput(lang));

export const sameInput = (a: CsDeckInput, b: CsDeckInput): boolean => JSON.stringify(cleanInput(a)) === JSON.stringify(cleanInput(b));

/** ご提案プランの列。CS が 1 案も入れていなければ、「現在と同じ内容」の 1 案を出す */
export function proposedPlans(data: DeckData, input: CsDeckInput, text: { same: string; proposal: string }): CsDeckPlan[] {
  if (input.plans.length) return input.plans;
  return [{ name: text.proposal, term: '', jobs: text.same, scouts: text.same, extras: '', price: '' }];
}

/**
 * スライドの状態。
 *   shown = 出す / omitted = CS が外した / empty = 中身が無いので出さない（入力すれば出る）/ optional = この型の既定では入らない（足せる）
 */
export type SlideState = 'shown' | 'omitted' | 'empty' | 'optional';

export interface SlidePlan {
  id: CsDeckTemplateId;
  level: SlideLevel;
  state: SlideState;
}

/** 中身があるか（入力・データが無い部品は出さない） */
function hasContent(id: CsDeckTemplateId, data: DeckData, c: CsDeckInput): boolean {
  switch (id) {
    case 'review.selection':
      return c.questions.length + c.selection.length > 0 || c.hearingMemo !== '';
    case 'review.monthly':
      return data.months.length >= 1;
    case 'review.trend':
    case 'review.scout':
      return data.months.length >= 2;
    case 'review.audience':
      return Boolean(data.audience && (data.audience.applicants.length || (data.kind === 'prepaid' && data.audience.viewers.length)));
    case 'review.jobs':
      return Boolean(data.jobs && data.jobs.some((j) => !j.direct));
    case 'review.options':
      return c.options.length > 0;
    case 'review.points':
      return c.facts.length + c.issues.length > 0;
    case 'plan.rewrite':
      return c.rewrites.length > 0;
    case 'plan.strategy':
      return c.strategy.length + c.requests.length > 0;
    case 'renewal.simulation':
      return c.simulation.plans.length > 0 && c.simulation.salary > 0;
    case 'renewal.schedule':
      return Boolean(data.renewal.plan || c.schedule.feedbackBy || c.schedule.applyBy || c.schedule.note);
    default:
      return true;
  }
}

/** 型の既定の並びを、CS が並べ替えた順（order）で並べ直す。order に無いものは、既定の位置のまま後ろへ */
export function orderedPreset(kind: CsDeckKind, scene: CsDeckScene, order: CsDeckTemplateId[]): { id: CsDeckTemplateId; level: SlideLevel }[] {
  const preset = DECK_PRESETS[kind][scene];
  if (!order.length) return preset;
  const rank = new Map(order.map((id, i) => [id, i]));
  const base = new Map(preset.map((p, i) => [p.id, i]));
  return [...preset].sort((a, b) => (rank.get(a.id) ?? 1000 + base.get(a.id)!) - (rank.get(b.id) ?? 1000 + base.get(b.id)!));
}

/** 資料の並びと、それぞれを出すか */
export function planSlides(data: DeckData, input: CsDeckInput): SlidePlan[] {
  const c = cleanInput(input);
  return orderedPreset(data.kind, data.scene, c.order).map(({ id, level }) => {
    let state: SlideState;
    if (level !== 'must' && c.omit.includes(id)) state = 'omitted';
    else if (level === 'optional' && !c.add.includes(id)) state = 'optional';
    else state = hasContent(id, data, c) ? 'shown' : 'empty';
    return { id, level, state };
  });
}

export const shownSlides = (plan: SlidePlan[]): CsDeckTemplateId[] => plan.filter((p) => p.state === 'shown').map((p) => p.id);

/** スライドを 1 つ上 / 下へ動かした並び（一覧に出ている全部の順を order に持つ） */
export function moveSlide(plan: SlidePlan[], id: CsDeckTemplateId, dir: -1 | 1): CsDeckTemplateId[] {
  const ids = plan.map((p) => p.id);
  const i = ids.indexOf(id);
  const j = i + dir;
  // 表紙は先頭のまま
  if (i <= 0 || j <= 0 || j >= ids.length) return ids;
  [ids[i], ids[j]] = [ids[j], ids[i]];
  return ids;
}

/** PDF のファイル名（企業名の、ファイル名に使えない文字は置き換える） */
export function pdfFilename(companyName: string, month: string, scene: CsDeckScene = 'regular', lang: CsDeckLang = 'ja'): string {
  const safe = companyName.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '_').trim().slice(0, 60) || 'company';
  const head = lang === 'en' ? (scene === 'renewal' ? 'RenewalProposal' : 'MonthlyReport') : scene === 'renewal' ? '更新のご提案' : '月次レポート';
  return `${head}_${safe}_${month}.pdf`;
}

/** 数の書き方（入力欄の初期値などで使う） */
export const fmtCount = (lang: CsDeckLang, v: number | null): string => (v === null ? '' : dNum(lang, v));
