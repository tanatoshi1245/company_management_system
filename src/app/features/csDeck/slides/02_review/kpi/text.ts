import type { DeckMonth } from '../../../../../../shared/csDeck/insights';

/** 「今月の実績」の文言と、カードの並び（直すときはここだけ） */
export const TEXT = {
  kicker: (m: number) => `${m}月の実績`,
  lead: (m: number, views: string, apps: string) => `${m}月は、求人の閲覧 ${views} 件から ${apps} 件のご応募がありました。`,
  leadPartial: (m: number, d: number, views: string, apps: string) => `${m}月は ${d}日までに、求人の閲覧 ${views} 件から ${apps} 件のご応募がありました。`,
  prev: (v: string, unit: string) => `前月 ${v} ${unit}`,
  mom: '前月比',
  prevPartial: (v: string, unit: string) => `前月（1 か月）${v} ${unit}`,
  rates: (cvr: string, reply: string) => `CV 率（応募 ÷ 閲覧）${cvr}　／　スカウトの返信率（興味あり返信 ÷ 送信）${reply}`,
  source: (d: string) => `Daijob.com の利用実績（${d} 時点）`,
} as const;

/** カード 5 枚（左から）。数値の定義は docs/月次レポート.md「数値の出所」 */
export const CARDS: { key: keyof Pick<DeckMonth, 'jobs' | 'views' | 'apps' | 'sent' | 'intReply'>; label: string; unit: string }[] = [
  { key: 'jobs', label: '求人掲載数', unit: '件' },
  { key: 'views', label: '閲覧件数', unit: '件' },
  { key: 'apps', label: '応募件数', unit: '件' },
  { key: 'sent', label: 'スカウト送信数', unit: '通' },
  { key: 'intReply', label: '興味あり返信数', unit: '件' },
];
