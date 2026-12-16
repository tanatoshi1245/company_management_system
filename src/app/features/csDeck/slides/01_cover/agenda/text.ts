import type { CsDeckLang } from '../../../../../../shared/csDeck/schema';

/** アジェンダの文言（直すときはここだけ）。項目は、資料に入っているスライドの名前から自動で作る */
export const TEXT: Record<CsDeckLang, { kicker: string; lead: (n: number) => string }> = {
  ja: { kicker: '本日のアジェンダ', lead: (n) => `本日は、次の ${n} 点をご報告・ご相談します。` },
  en: { kicker: 'Agenda', lead: (n) => `Today we will cover the following ${n} topics.` },
};
