import { byLang } from '../../../shared/i18n/lang';
import { fmtInt } from '../../lib/format';

/**
 * ホーム（契約企業ボード）だけの文言（日本語 / 英語）。複数の画面で使う文言は `src/app/i18n/common.ts`（`tc()`）。
 * 使い方: 描画の中で `const t = tHome();`（今の言語の辞書が返る）。値を埋め込む文言は関数。
 * 列の見出し・KPI の見出し・契約終了 / あり・なし の表示名は `src/shared/metrics/board.ts` の関数（`boardColumnLabel` など）、
 * ツールチップの指標（参考）の名前と式は `src/shared/metrics/definitions.ts` の `metricLabel` / `metricFormula`。
 */

/** 件数つきの名詞（英語だけ単複を分ける） */
const plural = (n: number, one: string, many: string) => `${fmtInt(n)} ${n === 1 ? one : many}`;

const ja = {
  title: '契約企業ボード',
  /** 見出しの下の一行（月・営業日の進み・データの最終日） */
  context: (month: string, elapsed: number, total: number, pct: number, dataDate: string) => `${month}（契約中の企業・営業日 ${elapsed}/${total} 経過・${pct}%）・データは ${dataDate} まで`,
  refresh: '最新に更新',
  refreshTitle: 'キャッシュを捨てて取り直す',
  refreshFailed: (dataVersion: string) => `今朝のマート更新に失敗しています。表示は前回（${dataVersion}）のデータです`,
  footer: (n: number) => `${fmtInt(n)} 社を表示（契約中の企業のみ）。行をクリックすると企業の詳細（契約・推移・スカウト対象・選考状況）へ。`,
  /** 並べる値の区切り（アカウント種別など） */
  listSep: '・',
  kpi: {
    groupLabel: '全体の指標',
    /** 大きい数字の右の単位（空なら出さない） */
    unit: '社',
    rate: (rate: string) => `（${rate}）`,
    companies: (n: number) => `${fmtInt(n)} 社`,
    unknownPlan: (n: number) => `契約体系が不明の ${fmtInt(n)} 社は内訳に含めない（合計には含む）`,
    splitLabel: '契約体系の内訳',
  },
  filter: {
    mineNone: 'ログイン中のメールが担当になっている企業がありません（設定で担当を上書きできます）',
    mineTitle: '自分が担当の企業だけ',
    ending: '契約終了',
    jobs: '求人掲載',
    sent: 'スカウト送信',
    searchName: '企業名で検索',
  },
  board: {
    tableLabel: '契約企業の実績一覧',
    companies: (n: number) => `企業（${fmtInt(n)} 社）`,
    type: '種別',
    name: '企業名',
    openDetail: (name: string) => `${name} の詳細を開く`,
    /** 種別セルのツールチップ。accounts = アカウント種別の表示名（1 つなら企業種別だけ） */
    typeTitle: (type: string, accounts: string[]) => (accounts.length > 1 ? `企業種別: ${type}。アカウント ${accounts.length}（${accounts.join('・')}）` : `企業種別: ${type}`),
    ownerTitle: (name: string, overridden: boolean) => `担当: ${name}${overridden ? '（画面で上書き）' : ''}`,
    ownerNone: '担当未設定',
    nameTitle: (name: string, plan: string) => `${name}（${plan}）`,
    showMore: (n: number) => `さらに表示（残り ${fmtInt(n)} 社）`,
    noRecord: '記録なし',
    noEnd: '無期限',
    ended: '終了',
    days: (n: number) => `${fmtInt(n)} 日`,
    cellTitle: (label: string, value: string, secondary: string | null) => `${label}: ${value}${secondary ? `（${secondary}）` : ''}`,
    /** 送信 / 枠 のツールチップ。expected = 期待消化数（無ければ null） */
    sentTitle: (util: string, expected: string | null, pace: string) => `消化率 ${util}${expected === null ? '' : `・期待 ${expected}`}・ペース: ${pace}`,
    intReplyTitle: 'その月に「興味あり」返信があったスカウト数（質問・開封のみは含まない。送信月は問わない）',
    loginTitle: (days30: string) => `直近 30 日のログイン日数 ${days30} 日。CT 画面（2026-05-15 以降）`,
    /** 最終ログインの見出しの注釈。from = ログインのデータがある最初の日 */
    loginNote: (from: string) => `CT 画面へのログイン（GA4）。データは ${from} 以降のみ。それ以前のログインは「記録なし」になる。前日分は速報値（3 日以内に確定値で置き換え）`,
    /** 指標（参考）の名前と式を添える一行（セル / 見出し） */
    metricRefCell: (label: string, formula: string) => `参考: ${label} = ${formula}`,
    metricRefHead: (label: string, formula: string) => `参考: ${label}（${formula}）`,
  },
  legend: {
    label: '色の意味',
    zero: (days: number) => `掲載・閲覧・応募・スカウト送信が 0 件、または ${days} 日以上ログインなし（記録なしを含む）`,
    ad: '広告掲載型の企業（契約体系。Daijob プロファイルの contract_type、無ければ SF のプラン名で判定。成功報酬型は無印）',
    note: (m: { isCurrentMonth: boolean; elapsed: number; total: number; dataDate: string }) =>
      `契約中の企業のみ${m.isCurrentMonth ? `・営業日 ${m.elapsed}/${m.total} 日経過（データは ${m.dataDate} まで）` : '・月の全期間'}・興味あり返信は返信月基準（その月に「興味あり」返信があった数。質問・開封のみは含まず、送信月は問わない）・ログインは 2026-05-15 以降の CT 画面（直接・紹介・派遣は社内 @daijob.com のログインを除く）`,
  },
  empty: {
    title: '該当する企業がありません',
    withFilters: '絞り込みを変えるか、クリアしてください',
    noCompanies: 'この月に契約中の企業が見つかりません',
    clear: '絞り込みをクリア',
  },
};

const en: typeof ja = {
  title: 'Contracted company board',
  context: (month, elapsed, total, pct, dataDate) => `${month} (contracted companies · ${elapsed}/${total} business days elapsed · ${pct}%) · data through ${dataDate}`,
  refresh: 'Refresh',
  refreshTitle: 'Discard the cache and reload',
  refreshFailed: (dataVersion) => `This morning's mart refresh failed. Showing data from the previous refresh (${dataVersion})`,
  footer: (n) => `Showing ${plural(n, 'company', 'companies')} (contracted companies only). Click a row to open the company details (contract, trends, scout targets, selection status).`,
  listSep: ', ',
  kpi: {
    groupLabel: 'Overall metrics',
    unit: '',
    rate: (rate) => `(${rate})`,
    companies: (n) => fmtInt(n),
    unknownPlan: (n) => (n === 1 ? '1 company with an unknown contract plan is left out of the breakdown (included in the total)' : `${fmtInt(n)} companies with an unknown contract plan are left out of the breakdown (included in the total)`),
    splitLabel: 'Breakdown by contract plan',
  },
  filter: {
    mineNone: 'No company has your sign-in email as its owner (you can override the owner in Settings)',
    mineTitle: 'Only companies you own',
    ending: 'Contract end',
    jobs: 'Job postings',
    sent: 'Scouts sent',
    searchName: 'Search by company name',
  },
  board: {
    tableLabel: 'Results by contracted company',
    companies: (n) => `Companies (${fmtInt(n)})`,
    type: 'Type',
    name: 'Company',
    openDetail: (name) => `Open details for ${name}`,
    typeTitle: (type, accounts) => (accounts.length > 1 ? `Company type: ${type}. ${accounts.length} accounts (${accounts.join(', ')})` : `Company type: ${type}`),
    ownerTitle: (name, overridden) => `Owner: ${name}${overridden ? ' (overridden in this app)' : ''}`,
    ownerNone: 'No owner set',
    nameTitle: (name, plan) => `${name} (${plan})`,
    showMore: (n) => `Show more (${fmtInt(n)} remaining)`,
    noRecord: 'No record',
    noEnd: 'No end',
    ended: 'Ended',
    days: (n) => plural(n, 'day', 'days'),
    cellTitle: (label, value, secondary) => `${label}: ${value}${secondary ? ` (${secondary})` : ''}`,
    sentTitle: (util, expected, pace) => `Utilization ${util}${expected === null ? '' : ` · expected ${expected}`} · pace: ${pace}`,
    intReplyTitle: 'Scouts that received an "interested" reply in the month (questions and opens only are not counted; the send month does not matter)',
    loginTitle: (days30) => `Login days in the last 30 days: ${days30}. CT, the company admin tool (from 2026-05-15)`,
    loginNote: (from) => `Logins to CT, the company admin tool (GA4). Data is available only from ${from}; earlier logins show as "No record". The previous day's figures are preliminary (replaced with final figures within 3 days)`,
    metricRefCell: (label, formula) => `Reference: ${label} = ${formula}`,
    metricRefHead: (label, formula) => `Reference: ${label} (${formula})`,
  },
  legend: {
    label: 'Color legend',
    zero: (days) => `Zero postings, views, applications or scouts sent, or no login for ${days}+ days (including no record)`,
    ad: 'Ad-posting companies (contract plan; taken from contract_type in the Daijob profile, or from the Salesforce plan name if that is missing. Success-fee companies are unmarked)',
    note: (m) =>
      `Contracted companies only · ${m.isCurrentMonth ? `${m.elapsed}/${m.total} business days elapsed (data through ${m.dataDate})` : 'full month'} · "Interested" replies are counted by reply month (replies marked "interested" in that month; questions and opens only are excluded, and the send month does not matter) · Logins are to CT, the company admin tool, from 2026-05-15 (for Direct, Agency and Staffing companies, internal @daijob.com logins are excluded)`,
  },
  empty: {
    title: 'No matching companies',
    withFilters: 'Change the filters or clear them',
    noCompanies: 'No contracted companies found for this month',
    clear: 'Clear filters',
  },
};

/** ホームの文言（今の言語） */
export const t = () => byLang(ja, en);
