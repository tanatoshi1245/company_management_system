import type { CsDeckLang, CsDeckScene } from '../../../../../../shared/csDeck/schema';

/** 「今後の取り組み」の文言（直すときはここだけ）。2026-12-16 に「来月の戦略」から変えた */
export const TEXT: Record<CsDeckLang, { kicker: Record<CsDeckScene, string>; lead: (n: number) => string; leadRequests: string; when: string; goal: string; requests: string }> = {
  ja: {
    kicker: { regular: '今後の取り組み', renewal: '次のご契約期間の取り組み' },
    lead: (n) => (n === 1 ? '次の 1 点に取り組みます。' : `次の ${n} 点に取り組みます。`),
    leadRequests: '次の点について、ご協力をお願いします。',
    when: '時期',
    goal: '目安',
    requests: 'お願い事項',
  },
  en: {
    kicker: { regular: 'Next steps', renewal: 'Plan for the next contract period' },
    lead: (n) => (n === 1 ? 'We will work on the following point.' : `We will work on the following ${n} points.`),
    leadRequests: 'We would appreciate your help with the following.',
    when: 'When',
    goal: 'Target',
    requests: 'Requests',
  },
};
