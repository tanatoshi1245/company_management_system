import type { CsDeckLang } from '../../../../../../shared/csDeck/schema';

/**
 * 「ご更新までの日程」の文言（直すときはここだけ）。
 * 1 次のご回答・お申込みの期限は、CS が入れた日付。入れていなければ、Salesforce の契約更新商談と同じロジックの日付
 * （ご提案の開始 = 終了日から N か月前の月の 1 日、お申込みの目安 = K か月前の月の 15 日。src/shared/csDeck/renewal.ts）。
 */
export const TEXT: Record<CsDeckLang, { kicker: string; lead: (to: string, start: string) => string; leadOpen: string; steps: { propose: string; feedback: string; apply: string; end: string; start: string }; from: (d: string) => string; by: (d: string) => string; note: string }> = {
  ja: {
    kicker: 'ご更新までの日程',
    lead: (to, start) => `現在のご契約は ${to} まで、ご更新後は ${start} からです。`,
    leadOpen: 'ご更新までの日程は、次のとおりです。',
    steps: { propose: 'ご提案・ご相談', feedback: '1 次のご回答', apply: 'お申込み', end: '現在のご契約の満了', start: 'ご更新後のご契約開始' },
    from: (d) => `${d} から`,
    by: (d) => `${d} まで`,
    note: '補足',
  },
  en: {
    kicker: 'Schedule to renewal',
    lead: (to, start) => `Your current contract runs through ${to}; the renewed contract starts on ${start}.`,
    leadOpen: 'The schedule to renewal is as follows.',
    steps: { propose: 'Proposal and discussion', feedback: 'Your first feedback', apply: 'Application', end: 'Current contract ends', start: 'Renewed contract starts' },
    from: (d) => `From ${d}`,
    by: (d) => `By ${d}`,
    note: 'Note',
  },
};
