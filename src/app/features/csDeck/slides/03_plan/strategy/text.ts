/** 「来月の戦略」の文言（直すときはここだけ） */
export const TEXT = {
  kicker: (m: number) => `${m}月の戦略`,
  lead: (m: number, n: number) => (n === 1 ? `${m}月は、次の 1 点に取り組みます。` : `${m}月は、次の ${n} 点に取り組みます。`),
  goal: '目安',
} as const;
