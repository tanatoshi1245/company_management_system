import type { DeckMonth } from '../../../../../../shared/csDeck/insights';

/** 「推移」の文言と、グラフの並び（直すときはここだけ） */
export const TEXT = {
  kicker: (n: number) => `直近 ${n} か月の推移`,
  lead: (m: number, apps: string, replies: string) => `${m}月のご応募は ${apps} 件、スカウトの興味あり返信は ${replies} 件でした。`,
  partial: (m: number, d: string) => `${m}月は ${d} までの値`,
  source: (d: string) => `Daijob.com の利用実績（${d} 時点）`,
} as const;

/** グラフ 4 枚（左上 → 右下）。指標ごとに 1 枚（桁の違う指標を 1 つの軸に重ねない） */
export const CHARTS: { key: keyof Pick<DeckMonth, 'views' | 'apps' | 'sent' | 'intReply'>; label: string; unit: string }[] = [
  { key: 'views', label: '閲覧件数', unit: '件' },
  { key: 'apps', label: '応募件数', unit: '件' },
  { key: 'sent', label: 'スカウト送信数', unit: '通' },
  { key: 'intReply', label: '興味あり返信数', unit: '件' },
];
