import type { CsDeckLang } from '../../../../../../shared/csDeck/schema';

/** 「施策・オプションの効果」の文言（直すときはここだけ） */
export const TEXT: Record<CsDeckLang, { kicker: string; lead: (n: number) => string; columns: [string, string, string] }> = {
  ja: { kicker: '施策・オプションの効果', lead: (n) => `この期間に実施した ${n} つの施策と、その結果です。`, columns: ['施策', '実施時期', '結果・所見'] },
  en: { kicker: 'Effect of initiatives and options', lead: (n) => `The ${n} initiative(s) carried out in this period, and their results.`, columns: ['Initiative', 'When', 'Result'] },
};
