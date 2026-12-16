import type { CsDeckLang } from '../../../../../../shared/csDeck/schema';

/** 「閲覧・応募の推移」の文言（直すときはここだけ）。グラフは 4 枚（閲覧数・応募数・応募率・求人掲載数）。指標ごとに 1 枚（桁の違う指標を 1 つの軸に重ねない） */
export const TEXT: Record<CsDeckLang, { kicker: (n: number) => string; lead: (m: string, views: string, apps: string, cvr: string) => string; unit: (u: string) => string; charts: { views: [string, string]; apps: [string, string]; cvr: [string, string]; jobs: [string, string] } }> = {
  ja: {
    kicker: (n) => `閲覧・応募の推移（${n} か月）`,
    lead: (m, views, apps, cvr) => `${m}は、閲覧 ${views} 件・応募 ${apps} 件で、応募率は ${cvr} でした。`,
    unit: (u) => `単位：${u}`,
    charts: { views: ['閲覧数', '件'], apps: ['応募数', '件'], cvr: ['応募率（応募 ÷ 閲覧）', '%'], jobs: ['求人掲載数', '件'] },
  },
  en: {
    kicker: (n) => `Views and applications (${n} months)`,
    lead: (m, views, apps, cvr) => `In ${m} there were ${views} views and ${apps} applications, an application rate of ${cvr}.`,
    unit: (u) => (u === '%' ? 'Unit: %' : ''),
    charts: { views: ['Views', ''], apps: ['Applications', ''], cvr: ['Application rate (applications ÷ views)', '%'], jobs: ['Jobs posted', ''] },
  },
};
