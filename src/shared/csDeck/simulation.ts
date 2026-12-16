import type { CsDeckSimPlan } from './schema';

/**
 * 成果報酬企業向けの「プランの比較と試算」の計算（税抜）。
 * CS の実際の資料と同じ式（docs/CS資料の項目と要素.md §6.2）:
 *   総コスト = 固定の料金 + 想定年収 × 料率 × 採用人数
 *   1 名あたりの単価 = 総コスト ÷ 採用人数
 * 前提（想定年収・固定の料金・料率）は CS が入れる。ここは計算だけで、値を作らない。
 */
export const SIM_HEADCOUNTS = [1, 2, 3] as const;

export interface SimCell {
  hires: number;
  total: number;
  perHire: number;
}

export function simulatePlan(plan: Pick<CsDeckSimPlan, 'fixed' | 'ratePct'>, salary: number): SimCell[] {
  return SIM_HEADCOUNTS.map((hires) => {
    const total = Math.round(plan.fixed + salary * (plan.ratePct / 100) * hires);
    return { hires, total, perHire: Math.round(total / hires) };
  });
}
