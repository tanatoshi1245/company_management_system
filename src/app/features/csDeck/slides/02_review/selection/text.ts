import type { SelectionStage } from '../../../../../../shared/csDeck/schema';

/** 「現時点の選考状況」の文言（直すときはここだけ） */
export const TEXT = {
  kicker: '現時点の選考状況',
  lead: (active: number, offer: number) => (offer > 0 ? `選考中の方が ${active} 名、内定・入社予定の方が ${offer} 名です。` : `${active} 名の方が選考中です。`),
  leadNone: '現在、選考中の方はいらっしゃいません。',
  columns: ['ポジション', '選考の段階', '人数', '補足'],
  people: (n: number) => `${n} 名`,
  source: (d: string | null) => (d ? `貴社へのヒアリング（${d} 時点）` : '貴社へのヒアリング'),
} as const;

/** 選考中として数える段階 / 内定・入社予定として数える段階（「見送り」は数えない） */
export const ACTIVE_STAGES: readonly SelectionStage[] = ['書類選考', '一次面接', '二次面接', '最終面接'];
export const OFFER_STAGES: readonly SelectionStage[] = ['内定', '入社予定'];
