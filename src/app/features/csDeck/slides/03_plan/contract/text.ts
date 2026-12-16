import type { CsDeckLang } from '../../../../../../shared/csDeck/schema';

/** 「ご提案プラン」（前金・更新）の文言（直すときはここだけ）。時期の決め方は src/shared/csDeck/renewal.ts（Salesforce の契約更新商談の自動作成と同じ） */
export const TEXT: Record<CsDeckLang, { kicker: string; lead: (to: string) => string; leadPlans: (to: string, n: number) => string; leadManual: string; current: string; proposal: string; same: string; nextPeriod: string; note: string }> = {
  ja: {
    kicker: 'ご提案プラン',
    lead: (to) => `現在のご契約は ${to} に満了します。同じ内容でのご更新をご提案します。`,
    leadPlans: (to, n) => `現在のご契約は ${to} に満了します。次の ${n} 案をご提案します。`,
    leadManual: '今後のご契約について、ご提案します。',
    current: '現在のご契約',
    proposal: 'ご提案',
    same: '現在と同じ',
    nextPeriod: 'ご更新後の期間',
    note: '補足',
  },
  en: {
    kicker: 'Proposed plan',
    lead: (to) => `Your current contract ends on ${to}. We propose renewing with the same contents.`,
    leadPlans: (to, n) => `Your current contract ends on ${to}. We propose the following ${n} options.`,
    leadManual: 'Here is our proposal for your next contract.',
    current: 'Current contract',
    proposal: 'Proposal',
    same: 'Same as now',
    nextPeriod: 'Period after renewal',
    note: 'Note',
  },
};
