import type { CsDeckLang, SelectionStage } from '../../../../../../shared/csDeck/schema';

/** 「採用状況の確認」の文言（直すときはここだけ） */
export const TEXT: Record<
  CsDeckLang,
  { kicker: string; lead: (active: number, offer: number) => string; leadAsk: string; questions: string; status: string; memo: string; columns: string[]; people: (n: number) => string; source: (d: string | null) => string; stage: Record<SelectionStage, string> }
> = {
  ja: {
    kicker: '採用状況の確認',
    lead: (active, offer) => (offer > 0 ? `選考中の方が ${active} 名、内定・入社予定の方が ${offer} 名です。` : `${active} 名の方が選考中です。`),
    leadAsk: '現在の採用状況について、お聞かせください。',
    questions: 'お伺い事項',
    status: '選考の状況',
    memo: 'メモ',
    columns: ['ポジション', '選考の段階', '人数', '補足'],
    people: (n) => `${n} 名`,
    source: (d) => (d ? `貴社へのヒアリング（${d} 時点）` : '貴社へのヒアリング'),
    stage: { 書類選考: '書類選考', 一次面接: '一次面接', 二次面接: '二次面接', 最終面接: '最終面接', 内定: '内定', 入社予定: '入社予定', 見送り: '見送り' },
  },
  en: {
    kicker: 'Hiring status check',
    lead: (active, offer) => (offer > 0 ? `${active} candidate(s) are in selection, and ${offer} have an offer or are due to join.` : `${active} candidate(s) are in selection.`),
    leadAsk: 'Please tell us about your current hiring status.',
    questions: 'Questions for you',
    status: 'Selection status',
    memo: 'Notes',
    columns: ['Position', 'Stage', 'People', 'Note'],
    people: (n) => String(n),
    source: (d) => (d ? `As told by your team (as of ${d})` : 'As told by your team'),
    stage: { 書類選考: 'Screening', 一次面接: '1st interview', 二次面接: '2nd interview', 最終面接: 'Final interview', 内定: 'Offer', 入社予定: 'Joining', 見送り: 'Not proceeding' },
  },
};

/** 選考中として数える段階 / 内定・入社予定として数える段階（「見送り」は数えない） */
export const ACTIVE_STAGES: readonly SelectionStage[] = ['書類選考', '一次面接', '二次面接', '最終面接'];
export const OFFER_STAGES: readonly SelectionStage[] = ['内定', '入社予定'];
