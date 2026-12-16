import type { CsDeckLang, CsDeckScene } from '../../../../../../shared/csDeck/schema';

/** 表紙の文言（直すときはここだけ） */
export const TEXT: Record<CsDeckLang, { title: Record<CsDeckScene, string>; dear: string; org: string; month: (ym: string) => string; period: (a: string, b: string) => string; owner: (name: string) => string; asOf: (d: string) => string; sample: string }> = {
  ja: {
    title: { regular: '月次ご報告', renewal: 'ご利用状況の振り返りと、ご契約更新のご提案' },
    dear: '御中',
    org: 'ヒューマンリソシア株式会社',
    month: (ym) => `対象月：${ym}`,
    period: (a, b) => `対象期間：${a}〜${b}`,
    owner: (name) => `担当：${name}`,
    asOf: (d) => `${d} 時点の実績`,
    sample: '【サンプル】見本のデータによる表示',
  },
  en: {
    title: { regular: 'Monthly Report', renewal: 'Usage Review and Renewal Proposal' },
    dear: '',
    org: 'Human Resocia Co., Ltd.',
    month: (ym) => `Month: ${ym}`,
    period: (a, b) => `Period: ${a} – ${b}`,
    owner: (name) => `Contact: ${name}`,
    asOf: (d) => `Data as of ${d}`,
    sample: '[Sample] Shown with sample data',
  },
};
