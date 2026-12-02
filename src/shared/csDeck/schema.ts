import { z } from 'zod';
import { CompanyIdSchema, MonthSchema } from '../schema/common';

/**
 * 月次レポート（CS が企業へ出すスライド）の入力と保存の形（docs/月次レポート.md）。
 * 数値（求人掲載数・閲覧・応募・スカウト送信・興味あり返信）は企業詳細の API から画面が組み立てるので、ここには持たない。
 * ここに持つのは、CS が入力する内容（ヒアリングした選考状況・良かった点・改善できる点・来月の戦略・契約のご提案の補足）と、外すスライド。
 */

/** スライドのテンプレート ID（<章>.<名前>。保存済みの入力が参照するので変えない） */
export const CS_DECK_TEMPLATES = ['cover', 'review.kpi', 'review.trend', 'review.selection', 'review.points', 'plan.strategy', 'plan.contract'] as const;
export type CsDeckTemplateId = (typeof CS_DECK_TEMPLATES)[number];

/** 選考の段階（先方へのヒアリングで聞く単位） */
export const SELECTION_STAGES = ['書類選考', '一次面接', '二次面接', '最終面接', '内定', '入社予定', '見送り'] as const;
export type SelectionStage = (typeof SELECTION_STAGES)[number];

/** 文字数の上限（スライドに入る量。slide_creator の文字ルール: 本文 14pt を保てる量にする） */
export const CS_DECK_LIMITS = {
  selectionRows: 8,
  position: 40,
  selectionNote: 60,
  points: 4,
  point: 80,
  strategyRows: 4,
  strategyTitle: 24,
  strategyAction: 90,
  strategyGoal: 40,
  contractPrice: 40,
  contractNote: 120,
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

export const CsDeckSelectionRowSchema = z.object({ position: line(1, L.position), stage: z.enum(SELECTION_STAGES), count: z.number().int().min(0).max(999), note: line(0, L.selectionNote) }).strict();
export type CsDeckSelectionRow = z.infer<typeof CsDeckSelectionRowSchema>;

export const CsDeckStrategySchema = z.object({ title: line(1, L.strategyTitle), action: line(1, L.strategyAction), goal: line(0, L.strategyGoal) }).strict();
export type CsDeckStrategy = z.infer<typeof CsDeckStrategySchema>;

export const CsDeckInputSchema = z
  .object({
    v: z.literal(1),
    /** 選考状況を聞いた日（YYYY-MM-DD。空 = 書かない） */
    hearingDate: z.string().regex(/^(\d{4}-\d{2}-\d{2})?$/),
    selection: z.array(CsDeckSelectionRowSchema).max(L.selectionRows),
    good: z.array(line(1, L.point)).max(L.points),
    improve: z.array(line(1, L.point)).max(L.points),
    strategy: z.array(CsDeckStrategySchema).max(L.strategyRows),
    contract: z
      .object({
        /** 契約のご提案のスライド: auto = 提案の時期に入ったら出す / on = 必ず出す / off = 出さない */
        include: z.enum(['auto', 'on', 'off']),
        /** ご提案の金額（任意。マートに金額が無いので CS が書く。税込で書く） */
        price: line(0, L.contractPrice),
        note: line(0, L.contractNote),
      })
      .strict(),
    /** 資料から外すスライド */
    omit: z.array(z.enum(CS_DECK_TEMPLATES)).max(CS_DECK_TEMPLATES.length),
  })
  .strict();
export type CsDeckInput = z.infer<typeof CsDeckInputSchema>;

export const emptyCsDeckInput = (): CsDeckInput => ({ v: 1, hearingDate: '', selection: [], good: [], improve: [], strategy: [], contract: { include: 'auto', price: '', note: '' }, omit: [] });

/** GET / PUT /api/companies/:id/cs-deck/:month の応答 */
export const CsDeckSavedResponseSchema = z.object({
  companyId: CompanyIdSchema,
  month: MonthSchema,
  /** 保存した入力（まだ無ければ null） */
  input: CsDeckInputSchema.nullable(),
  updatedBy: z.string().nullable(),
  updatedAt: z.string().nullable(),
});
export type CsDeckSavedResponse = z.infer<typeof CsDeckSavedResponseSchema>;
