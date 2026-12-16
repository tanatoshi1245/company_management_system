import type { CsDeckLang } from '../../../../../../shared/csDeck/schema';

/**
 * 「プランの比較と試算」（成果報酬・更新）の文言（直すときはここだけ）。
 * 計算は src/shared/csDeck/simulation.ts（総コスト = 固定の料金 + 想定年収 × 料率 × 採用人数）。前提は CS が入れ、スライドに書く。
 */
export const TEXT: Record<CsDeckLang, { kicker: string; lead: (n: number) => string; rows: { term: string; fixed: string; rate: string; total: (n: number) => string; perHire: string }; premise: (salary: string) => string }> = {
  ja: {
    kicker: 'プランの比較と試算',
    lead: (n) => `${n} つのプランを、採用人数ごとの総コストで比べました。`,
    rows: { term: '期間', fixed: '固定の料金', rate: '成功報酬の料率', total: (n) => `${n} 名採用の総コスト`, perHire: '1 名あたり' },
    premise: (salary) => `試算の前提: 想定年収 ${salary}。総コスト = 固定の料金 + 想定年収 × 料率 × 採用人数。金額は税抜`,
  },
  en: {
    kicker: 'Plan comparison and estimate',
    lead: (n) => `We compared ${n} plan(s) by total cost for each number of hires.`,
    rows: { term: 'Term', fixed: 'Fixed fee', rate: 'Success fee rate', total: (n) => `Total cost with ${n} hire${n === 1 ? '' : 's'}`, perHire: 'per hire' },
    premise: (salary) => `Assumptions: annual salary of ${salary}. Total cost = fixed fee + salary × rate × number of hires. Prices exclude tax`,
  },
};
