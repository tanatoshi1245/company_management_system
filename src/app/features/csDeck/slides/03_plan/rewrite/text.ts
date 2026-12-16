import type { CsDeckLang } from '../../../../../../shared/csDeck/schema';

/** 「求人・スカウトの改善例」の文言（直すときはここだけ） */
export const TEXT: Record<CsDeckLang, { kicker: string; lead: string; before: string; after: string }> = {
  ja: { kicker: '求人・スカウトの改善例', lead: '次のように書き換えることを、ご提案します。', before: '現在', after: 'ご提案' },
  en: { kicker: 'Suggested rewrites', lead: 'We suggest rewriting as follows.', before: 'Current', after: 'Suggested' },
};
