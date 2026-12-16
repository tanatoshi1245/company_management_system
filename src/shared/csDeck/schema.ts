import { z } from 'zod';
import { CompanyIdSchema, MonthSchema } from '../schema/common';

/**
 * 月次レポート（CS が企業へ出すスライド）の入力と保存の形（docs/月次レポート.md）。
 * 数値（求人掲載数・閲覧・応募・スカウト・属性・求人別）は、画面が企業詳細の API から組み立てるので、ここには持たない。
 * ここに持つのは、CS が決める・書く内容（資料の言語、聞き取った内容、現状と課題、今後の取り組み、提案するプラン、期限など）と、スライドの出し入れ・並び。
 *
 * 版: v1（2026-12-02。7 枚）→ **v2（2026-12-16。4 つの型と部品の組み合わせ・英語版）**。v1 の行は `migrateCsDeckInput` で読み替える。
 */

/** 資料の場面。regular = 定例（月次の振り返り）/ renewal = 更新（契約更新の提案） */
export const CS_DECK_SCENES = ['regular', 'renewal'] as const;
export type CsDeckScene = (typeof CS_DECK_SCENES)[number];
/** 契約体系。prepaid = 前金（広告掲載型）/ success = 成果報酬 */
export const CS_DECK_KINDS = ['prepaid', 'success'] as const;
export type CsDeckKind = (typeof CS_DECK_KINDS)[number];
/** スライドの言語（画面の表示言語とは別。企業に合わせて CS が選ぶ） */
export const CS_DECK_LANGS = ['ja', 'en'] as const;
export type CsDeckLang = (typeof CS_DECK_LANGS)[number];

/**
 * スライドのテンプレート ID（<章>.<名前>。保存済みの入力が参照するので変えない）。
 * 並びは、型ごとの既定（presets.ts）で決まる。ここは一覧だけ。
 */
export const CS_DECK_TEMPLATES = [
  'cover',
  'agenda',
  'review.selection',
  'review.kpi',
  'review.monthly',
  'review.trend',
  'review.scout',
  'review.audience',
  'review.jobs',
  'review.options',
  'review.points',
  'plan.rewrite',
  'plan.strategy',
  'guide.refresh',
  'guide.support',
  'renewal.terms',
  'renewal.fee',
  'renewal.simulation',
  'plan.contract',
  'renewal.schedule',
] as const;
export type CsDeckTemplateId = (typeof CS_DECK_TEMPLATES)[number];
const TemplateIdSchema = z.enum(CS_DECK_TEMPLATES);

/** 選考の段階（先方へのヒアリングで聞く単位） */
export const SELECTION_STAGES = ['書類選考', '一次面接', '二次面接', '最終面接', '内定', '入社予定', '見送り'] as const;
export type SelectionStage = (typeof SELECTION_STAGES)[number];

/** 文字数・行数の上限（スライドに入る量。本文 14pt を保てる量にする） */
export const CS_DECK_LIMITS = {
  questions: 4,
  question: 70,
  selectionRows: 8,
  position: 40,
  selectionNote: 60,
  hearingMemo: 200,
  points: 4,
  point: 90,
  strategyRows: 4,
  strategyTitle: 28,
  strategyAction: 100,
  strategyWhen: 28,
  strategyGoal: 44,
  requests: 3,
  request: 80,
  rewrites: 2,
  rewriteLabel: 24,
  rewriteText: 130,
  audienceNotes: 3,
  audienceNote: 70,
  options: 5,
  optionName: 40,
  optionWhen: 28,
  optionResult: 90,
  plans: 3,
  planName: 24,
  planCell: 44,
  planNote: 140,
  scheduleNote: 120,
  term: 70,
  feeNote: 120,
  simPlans: 3,
} as const;
const L = CS_DECK_LIMITS;

/** 1 行の文字（改行・制御文字は入れない） */
const line = (min: number, max: number) =>
  z
    .string()
    .trim()
    .min(min)
    .max(max)
    .refine((s) => !/[\u0000-\u001f\u007f]/.test(s), '改行・制御文字は使えません');
const ymdOrEmpty = z.string().regex(/^(\d{4}-\d{2}-\d{2})?$/);

export const CsDeckSelectionRowSchema = z.object({ position: line(1, L.position), stage: z.enum(SELECTION_STAGES), count: z.number().int().min(0).max(999), note: line(0, L.selectionNote) }).strict();
export type CsDeckSelectionRow = z.infer<typeof CsDeckSelectionRowSchema>;

export const CsDeckStrategySchema = z.object({ title: line(1, L.strategyTitle), action: line(1, L.strategyAction), when: line(0, L.strategyWhen), goal: line(0, L.strategyGoal) }).strict();
export type CsDeckStrategy = z.infer<typeof CsDeckStrategySchema>;

export const CsDeckRewriteSchema = z.object({ label: line(1, L.rewriteLabel), before: line(1, L.rewriteText), after: line(1, L.rewriteText) }).strict();
export type CsDeckRewrite = z.infer<typeof CsDeckRewriteSchema>;

export const CsDeckOptionSchema = z.object({ name: line(1, L.optionName), when: line(0, L.optionWhen), result: line(0, L.optionResult) }).strict();
export type CsDeckOption = z.infer<typeof CsDeckOptionSchema>;

/** ご提案プラン 1 案（前金）。数値ではなく、スライドに出す文字として持つ（「12 か月」「50 件」「100 通 / 月」「660,000 円」） */
export const CsDeckPlanSchema = z.object({ name: line(1, L.planName), term: line(0, L.planCell), jobs: line(0, L.planCell), scouts: line(0, L.planCell), extras: line(0, L.planCell), price: line(0, L.planCell) }).strict();
export type CsDeckPlan = z.infer<typeof CsDeckPlanSchema>;

/** 試算の 1 案（成果報酬）。固定の料金は円、料率は % */
export const CsDeckSimPlanSchema = z.object({ name: line(1, L.planName), term: line(0, L.planCell), fixed: z.number().int().min(0).max(1_000_000_000), ratePct: z.number().min(0).max(100) }).strict();
export type CsDeckSimPlan = z.infer<typeof CsDeckSimPlanSchema>;

export const CsDeckInputSchema = z
  .object({
    v: z.literal(2),
    /** スライドの言語 */
    lang: z.enum(CS_DECK_LANGS),
    /** 契約体系。auto = 企業の契約体系から決める（広告掲載型 = 前金、成功報酬 = 成果報酬） */
    kind: z.enum(['auto', ...CS_DECK_KINDS]),

    // ---- 採用状況の確認（review.selection）----
    /** 聞いた日（YYYY-MM-DD。空 = 書かない） */
    hearingDate: ymdOrEmpty,
    /** お伺い事項（打ち合わせで聞くこと） */
    questions: z.array(line(1, L.question)).max(L.questions),
    selection: z.array(CsDeckSelectionRowSchema).max(L.selectionRows),
    hearingMemo: line(0, L.hearingMemo),

    // ---- 現状と課題（review.points）----
    /** 現状（数字の変化。候補を自動で出す） */
    facts: z.array(line(1, L.point)).max(L.points),
    /** 課題と原因（CS が書く。候補を自動で出す） */
    issues: z.array(line(1, L.point)).max(L.points),

    // ---- 今後の取り組み（plan.strategy）----
    strategy: z.array(CsDeckStrategySchema).max(L.strategyRows),
    /** 顧客へのお願い事項 */
    requests: z.array(line(1, L.request)).max(L.requests),

    // ---- そのほかの部品 ----
    /** 求人・スカウトの改善例（現在 / ご提案） */
    rewrites: z.array(CsDeckRewriteSchema).max(L.rewrites),
    /** 属性のスライドの注目点 */
    audienceNotes: z.array(line(1, L.audienceNote)).max(L.audienceNotes),
    /** 施策・オプションの効果 */
    options: z.array(CsDeckOptionSchema).max(L.options),

    // ---- 更新: 前金 ----
    /** 現在のご契約の金額（任意。税抜で書く） */
    currentPrice: line(0, L.planCell),
    /** ご提案プラン（1〜3 案。空 = 「現在と同じ内容」の 1 案を自動で出す） */
    plans: z.array(CsDeckPlanSchema).max(L.plans),
    planNote: line(0, L.planNote),
    /** 日程。空の日付は、Salesforce の契約更新商談と同じロジックの日付を使う */
    schedule: z.object({ feedbackBy: ymdOrEmpty, applyBy: ymdOrEmpty, note: line(0, L.scheduleNote) }).strict(),

    // ---- 更新: 成果報酬 ----
    /** 現在のご契約条件のうち、マートに無いもの */
    terms: z.object({ rate: line(0, L.term), minFee: line(0, L.term), payment: line(0, L.term), renewalFee: line(0, L.term) }).strict(),
    /** 採用成功とご更新料。hired = 現在の契約期間に採用成功（内定承諾）があったか */
    fee: z.object({ hired: z.enum(['', 'yes', 'no']), nextFee: line(0, L.term), note: line(0, L.feeNote) }).strict(),
    /** プランの比較と試算。salary = 想定年収（円） */
    simulation: z.object({ salary: z.number().int().min(0).max(1_000_000_000), plans: z.array(CsDeckSimPlanSchema).max(L.simPlans) }).strict(),

    // ---- スライドの出し入れ・並び ----
    /** 外したスライド */
    omit: z.array(TemplateIdSchema).max(CS_DECK_TEMPLATES.length),
    /** 足したスライド（その型の既定では入らないもの） */
    add: z.array(TemplateIdSchema).max(CS_DECK_TEMPLATES.length),
    /** 並べ替えた順（空 = 型の既定の順） */
    order: z.array(TemplateIdSchema).max(CS_DECK_TEMPLATES.length),
  })
  .strict();
export type CsDeckInput = z.infer<typeof CsDeckInputSchema>;

export const emptyCsDeckInput = (lang: CsDeckLang = 'ja'): CsDeckInput => ({
  v: 2,
  lang,
  kind: 'auto',
  hearingDate: '',
  questions: [],
  selection: [],
  hearingMemo: '',
  facts: [],
  issues: [],
  strategy: [],
  requests: [],
  rewrites: [],
  audienceNotes: [],
  options: [],
  currentPrice: '',
  plans: [],
  planNote: '',
  schedule: { feedbackBy: '', applyBy: '', note: '' },
  terms: { rate: '', minFee: '', payment: '', renewalFee: '' },
  fee: { hired: '', nextFee: '', note: '' },
  simulation: { salary: 0, plans: [] },
  omit: [],
  add: [],
  order: [],
});

/** v1（2026-12-02 の 7 枚）の形。読み替えのためだけに残す */
const V1Schema = z
  .object({
    v: z.literal(1),
    hearingDate: z.string(),
    selection: z.array(CsDeckSelectionRowSchema),
    good: z.array(z.string()),
    improve: z.array(z.string()),
    strategy: z.array(z.object({ title: z.string(), action: z.string(), goal: z.string() })),
    contract: z.object({ include: z.string(), price: z.string(), note: z.string() }),
    omit: z.array(z.string()),
  })
  .passthrough();

/**
 * 保存してある JSON を、いまの形（v2）にする。v1 は読み替える（良かった点 → 現状、改善できる点 → 課題）。
 * どちらの形でもないものは null（保存が無いものとして扱う）。
 */
export function migrateCsDeckInput(raw: unknown): CsDeckInput | null {
  const now = CsDeckInputSchema.safeParse(raw);
  if (now.success) return now.data;
  const old = V1Schema.safeParse(raw);
  if (!old.success) return null;
  const o = old.data;
  const cut = (s: string, max: number) => s.trim().slice(0, max);
  const next: CsDeckInput = {
    ...emptyCsDeckInput(),
    hearingDate: /^\d{4}-\d{2}-\d{2}$/.test(o.hearingDate) ? o.hearingDate : '',
    selection: o.selection.slice(0, L.selectionRows),
    facts: o.good.map((s) => cut(s, L.point)).filter(Boolean).slice(0, L.points),
    issues: o.improve.map((s) => cut(s, L.point)).filter(Boolean).slice(0, L.points),
    strategy: o.strategy.map((s) => ({ title: cut(s.title, L.strategyTitle), action: cut(s.action, L.strategyAction), when: '', goal: cut(s.goal, L.strategyGoal) })).filter((s) => s.title && s.action).slice(0, L.strategyRows),
    currentPrice: '',
    planNote: cut(o.contract.note, L.planNote),
    omit: o.omit.filter((id): id is CsDeckTemplateId => (CS_DECK_TEMPLATES as readonly string[]).includes(id)),
  };
  const checked = CsDeckInputSchema.safeParse(next);
  return checked.success ? checked.data : null;
}

/** GET / PUT /api/companies/:id/cs-deck/:month/:scene の応答 */
export const CsDeckSavedResponseSchema = z.object({
  companyId: CompanyIdSchema,
  month: MonthSchema,
  scene: z.enum(CS_DECK_SCENES),
  /** 保存した入力（まだ無ければ null） */
  input: CsDeckInputSchema.nullable(),
  updatedBy: z.string().nullable(),
  updatedAt: z.string().nullable(),
});
export type CsDeckSavedResponse = z.infer<typeof CsDeckSavedResponseSchema>;
