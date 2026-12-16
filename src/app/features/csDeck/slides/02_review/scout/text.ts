import type { CsDeckLang } from '../../../../../../shared/csDeck/schema';

/** 「スカウトの実績」の文言（直すときはここだけ） */
export const TEXT: Record<
  CsDeckLang,
  {
    kicker: (n: number) => string;
    lead: (sent: string, replies: string, rate: string) => string;
    leadNone: string;
    unit: (u: string) => string;
    charts: { sent: [string, string]; replies: [string, string]; rate: [string, string] };
    cards: { rate: string; bench: string; benchNote: string; usage: string; usageNote: (sent: string, limit: string) => string; none: string };
  }
> = {
  ja: {
    kicker: (n) => `スカウトの実績（${n} か月）`,
    lead: (sent, replies, rate) => `この期間のスカウトは、送信 ${sent} 通に対して興味あり返信 ${replies} 件（返信率 ${rate}）でした。`,
    leadNone: 'この期間は、スカウトの送信がありませんでした。',
    unit: (u) => `単位：${u}`,
    charts: { sent: ['スカウト送信数', '通'], replies: ['興味あり返信数', '件'], rate: ['返信率（興味あり返信 ÷ 送信）', '%'] },
    cards: { rate: '期間の返信率', bench: '同じ業種・種別の中央値', benchNote: '対象月の、同じ業種・企業種別の契約企業の中央値', usage: '対象月のスカウト枠の利用', usageNote: (sent, limit) => `${sent} 通 / ${limit} 通`, none: '–' },
  },
  en: {
    kicker: (n) => `Scout results (${n} months)`,
    lead: (sent, replies, rate) => `In this period, ${sent} scouts drew ${replies} "interested" replies (reply rate ${rate}).`,
    leadNone: 'No scouts were sent in this period.',
    unit: (u) => (u === '%' ? 'Unit: %' : ''),
    charts: { sent: ['Scouts sent', ''], replies: ['"Interested" replies', ''], rate: ['Reply rate ("interested" ÷ sent)', '%'] },
    cards: { rate: 'Reply rate (period)', bench: 'Median of similar companies', benchNote: 'Median of contracted companies in the same industry and type, for the month', usage: 'Scout quota used (month)', usageNote: (sent, limit) => `${sent} of ${limit}`, none: '–' },
  },
};
