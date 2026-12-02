/** 表紙の文言（直すときはここだけ） */
export const TEXT = {
  title: '月次ご報告',
  dear: '御中',
  org: 'ヒューマンリソシア株式会社',
  month: (ym: string) => `対象月：${ym}`,
  owner: (name: string) => `担当：${name}`,
  asOf: (d: string) => `${d} 時点の実績`,
  sample: '【サンプル】見本のデータによる表示',
} as const;
