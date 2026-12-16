import type { CsDeckLang, CsDeckScene } from '../../../../../../shared/csDeck/schema';

/** 「求人別の実績」の文言（直すときはここだけ）。出す件数は csDeckModel.ts の JOBS_ROWS */
export const TEXT: Record<CsDeckLang, { kicker: string; lead: (all: number, shown: number) => string; leadAll: (all: number) => string; columns: [string, string, string, string, string]; hot: string; range: Record<CsDeckScene, (a: string, b: string) => string>; note: string }> = {
  ja: {
    kicker: '求人別の実績',
    lead: (all, shown) => `閲覧のあった ${all} 件の求人のうち、閲覧の多い ${shown} 件です。`,
    leadAll: (all) => `閲覧・応募のあった ${all} 件の求人の実績です。`,
    columns: ['求人 ID', '求人名', '閲覧数', '応募数', '応募率'],
    hot: 'Hot Job',
    range: { regular: (_a, b) => `${b}の実績`, renewal: (a, b) => `${a}〜${b}の実績` },
    note: '日本語・英語の両方で掲載している求人は 1 件として数える',
  },
  en: {
    kicker: 'Results by job',
    lead: (all, shown) => `The ${shown} most-viewed of the ${all} jobs that were viewed.`,
    leadAll: (all) => `Results for the ${all} job(s) that were viewed or applied to.`,
    columns: ['Job ID', 'Job title', 'Views', 'Applications', 'Application rate'],
    hot: 'Hot Job',
    range: { regular: (_a, b) => `Results for ${b}`, renewal: (a, b) => `Results for ${a} – ${b}` },
    note: 'A job posted in both Japanese and English is counted once',
  },
};
