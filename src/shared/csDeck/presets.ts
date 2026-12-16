import type { CsDeckKind, CsDeckLang, CsDeckScene, CsDeckTemplateId } from './schema';

/**
 * 資料の 4 つの型（契約体系 × 場面）ごとの、スライドの既定の並び（docs/月次レポート_構成案.md §3）。
 * CS の実際の資料 33 件の並び（docs/CS資料の項目と要素.md §2）に合わせてある。
 *   must     = 必ず入る（外せない）
 *   default  = 既定で入る（外せる）
 *   optional = 既定では入らない（足せる）
 * ここに無いテンプレートは、その型では使わない。入力が空の部品は、入っていても自動で外れる（csDeckModel.ts の planSlides）。
 */
export type SlideLevel = 'must' | 'default' | 'optional';
export interface PresetItem {
  id: CsDeckTemplateId;
  level: SlideLevel;
}
const m = (id: CsDeckTemplateId): PresetItem => ({ id, level: 'must' });
const d = (id: CsDeckTemplateId): PresetItem => ({ id, level: 'default' });
const o = (id: CsDeckTemplateId): PresetItem => ({ id, level: 'optional' });

export const DECK_PRESETS: Record<CsDeckKind, Record<CsDeckScene, PresetItem[]>> = {
  prepaid: {
    // ① 前金・定例: 聞き取り → 当月 → 月別の表 → スカウト → 属性 → 現状と課題 → 今後の取り組み
    regular: [m('cover'), o('agenda'), d('review.selection'), m('review.kpi'), m('review.monthly'), o('review.trend'), d('review.scout'), d('review.audience'), o('review.options'), m('review.points'), o('plan.rewrite'), d('plan.strategy'), o('review.jobs'), o('guide.refresh'), o('guide.support')],
    // ② 前金・更新: 契約期間の実績 → 根拠 → 成果と課題 → ご提案プラン → 日程
    renewal: [m('cover'), o('agenda'), m('review.monthly'), d('review.trend'), d('review.scout'), d('review.audience'), o('review.options'), o('review.jobs'), d('review.selection'), m('review.points'), d('plan.strategy'), o('plan.rewrite'), m('plan.contract'), m('renewal.schedule')],
  },
  success: {
    // ③ 成果報酬・定例: スカウト → 閲覧・応募 → 応募者属性 → 求人別 → 定型の案内（数字 + 定型が既定）
    regular: [m('cover'), o('agenda'), m('review.scout'), m('review.trend'), d('review.points'), m('review.audience'), m('review.jobs'), d('review.selection'), o('plan.strategy'), o('plan.rewrite'), d('guide.refresh'), d('guide.support'), o('review.kpi'), o('review.monthly')],
    // ④ 成果報酬・更新: 契約期間の実績 → 採用状況の確認 → 契約条件 → 更新料 →（試算）→ 日程
    renewal: [m('cover'), o('agenda'), m('review.monthly'), o('review.trend'), d('review.scout'), d('review.audience'), d('review.jobs'), m('review.selection'), o('review.points'), o('plan.strategy'), m('renewal.terms'), m('renewal.fee'), o('renewal.simulation'), d('renewal.schedule'), o('guide.refresh'), o('guide.support')],
  },
};

/** テンプレートの名前（一覧・アジェンダ・プレビューの見出し） */
export const TEMPLATE_NAME: Record<CsDeckTemplateId, Record<CsDeckLang, string>> = {
  cover: { ja: '表紙', en: 'Cover' },
  agenda: { ja: 'アジェンダ', en: 'Agenda' },
  'review.selection': { ja: '採用状況の確認', en: 'Hiring status check' },
  'review.kpi': { ja: '今月の実績', en: 'This month at a glance' },
  'review.monthly': { ja: '月別の実績', en: 'Monthly results' },
  'review.trend': { ja: '閲覧・応募の推移', en: 'Views and applications trend' },
  'review.scout': { ja: 'スカウトの実績', en: 'Scout results' },
  'review.audience': { ja: '閲覧者・応募者の属性', en: 'Viewer and applicant profiles' },
  'review.jobs': { ja: '求人別の実績', en: 'Results by job' },
  'review.options': { ja: '施策・オプションの効果', en: 'Effect of initiatives and options' },
  'review.points': { ja: '現状と課題', en: 'Current status and issues' },
  'plan.rewrite': { ja: '求人・スカウトの改善例', en: 'Suggested rewrites' },
  'plan.strategy': { ja: '今後の取り組み', en: 'Next steps' },
  'guide.refresh': { ja: '求人リフレッシュのご案内', en: 'How to refresh job postings' },
  'guide.support': { ja: '注力求人へのサポートのご案内', en: 'Support for priority jobs' },
  'renewal.terms': { ja: '現在のご契約条件', en: 'Current contract terms' },
  'renewal.fee': { ja: '採用成功とご更新料', en: 'Hires and renewal fee' },
  'renewal.simulation': { ja: 'プランの比較と試算', en: 'Plan comparison and estimate' },
  'plan.contract': { ja: 'ご提案プラン', en: 'Proposed plan' },
  'renewal.schedule': { ja: 'ご更新までの日程', en: 'Schedule to renewal' },
};

/** 場面・契約体系の名前（作成ページと表紙） */
export const SCENE_NAME: Record<CsDeckScene, Record<CsDeckLang, string>> = { regular: { ja: '定例', en: 'Regular' }, renewal: { ja: '更新', en: 'Renewal' } };
export const KIND_NAME: Record<CsDeckKind, Record<CsDeckLang, string>> = { prepaid: { ja: '前金', en: 'Prepaid' }, success: { ja: '成果報酬', en: 'Success fee' } };

/** 企業の契約体系（企業種別マスター）→ 資料の契約体系。成功報酬だけ success、ほか（広告掲載・社内・不明）は prepaid */
export const kindOfContract = (contractKind: string): CsDeckKind => (contractKind === 'success' ? 'success' : 'prepaid');
