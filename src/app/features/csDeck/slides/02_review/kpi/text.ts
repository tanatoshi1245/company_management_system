import type { DeckMonth } from '../../../../../../shared/csDeck/insights';
import type { CsDeckLang } from '../../../../../../shared/csDeck/schema';

type Key = keyof Pick<DeckMonth, 'jobs' | 'views' | 'apps' | 'sent' | 'intReply'>;

/** 「今月の実績」の文言と、カードの並び（直すときはここだけ） */
export const TEXT: Record<CsDeckLang, { kicker: (m: string) => string; lead: (m: string, views: string, apps: string) => string; leadPartial: (m: string, d: string, views: string, apps: string) => string; prev: (v: string, unit: string) => string; mom: string; prevPartial: (v: string, unit: string) => string; rates: (cvr: string, reply: string) => string; label: Record<Key, string>; unit: Record<Key, string> }> = {
  ja: {
    kicker: (m) => `${m}の実績`,
    lead: (m, views, apps) => `${m}は、求人の閲覧 ${views} 件から ${apps} 件のご応募がありました。`,
    leadPartial: (m, d, views, apps) => `${m}は ${d} までに、求人の閲覧 ${views} 件から ${apps} 件のご応募がありました。`,
    prev: (v, unit) => `前月 ${v} ${unit}`,
    mom: '前月比',
    prevPartial: (v, unit) => `前月（1 か月）${v} ${unit}`,
    rates: (cvr, reply) => `応募率（応募 ÷ 閲覧）${cvr}　／　スカウトの返信率（興味あり返信 ÷ 送信）${reply}`,
    label: { jobs: '求人掲載数', views: '閲覧数', apps: '応募数', sent: 'スカウト送信数', intReply: '興味あり返信数' },
    unit: { jobs: '件', views: '件', apps: '件', sent: '通', intReply: '件' },
  },
  en: {
    kicker: (m) => `Results for ${m}`,
    lead: (m, views, apps) => `In ${m}, ${views} job views led to ${apps} applications.`,
    leadPartial: (m, d, views, apps) => `In ${m} (through ${d}), ${views} job views led to ${apps} applications.`,
    prev: (v) => `Last month ${v}`,
    mom: 'MoM',
    prevPartial: (v) => `Last month (full) ${v}`,
    rates: (cvr, reply) => `Application rate (applications ÷ views) ${cvr}  /  Scout reply rate ("interested" ÷ sent) ${reply}`,
    label: { jobs: 'Jobs posted', views: 'Views', apps: 'Applications', sent: 'Scouts sent', intReply: '"Interested" replies' },
    unit: { jobs: '', views: '', apps: '', sent: '', intReply: '' },
  },
};

/** カード 5 枚（左から）。数値の定義は docs/月次レポート.md「数値の出所」 */
export const CARDS: Key[] = ['jobs', 'views', 'apps', 'sent', 'intReply'];
