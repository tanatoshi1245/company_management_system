import type { CsDeckLang } from '../../../../../../shared/csDeck/schema';

/** 「現状と課題」の文言（直すときはここだけ）。2026-12-16 に「良かった点と改善できる点」から変えた（CS の実際の資料の言い方に合わせる） */
export const TEXT: Record<CsDeckLang, { kicker: string; lead: string; leadFactsOnly: string; leadIssuesOnly: string; facts: string; issues: string; none: string }> = {
  ja: {
    kicker: '現状と課題',
    lead: '現状の数字から見える課題に、次の取り組みで対応します。',
    leadFactsOnly: '現状の数字は、次のとおりです。',
    leadIssuesOnly: '次の課題に、今後の取り組みで対応します。',
    facts: '現状',
    issues: '課題',
    none: '（該当なし）',
  },
  en: {
    kicker: 'Current status and issues',
    lead: 'The numbers point to the following issues, which the next steps will address.',
    leadFactsOnly: 'The current numbers are as follows.',
    leadIssuesOnly: 'The next steps will address the following issues.',
    facts: 'Current status',
    issues: 'Issues',
    none: '(None)',
  },
};
