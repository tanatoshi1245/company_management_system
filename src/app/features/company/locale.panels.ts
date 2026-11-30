import { byLang } from '../../../shared/i18n/lang';
import { fmtInt } from '../../lib/format';

/**
 * 企業詳細のパネル（タブ / 属性の円グラフ / 掲載した求人の条件 / 選考状況 / スカウト未利用状況 / 目標との比較）の文言。
 * 書き方は src/app/i18n/README.md。複数の画面で使う文言（データなし・単位・「表で見る」など）は `tc()`（src/app/i18n/common.ts）を使う。
 * 使い方: 描画の中で `const t = tp();`。
 */
const ja = {
  /** CompanyTabs。キーは companyModel.ts の COMPANY_TABS の key（日本語は COMPANY_TABS の label と同じ） */
  tabs: { jobs: '求人の実績', scout: 'スカウトの実績', selection: '選考状況' },
  tabsAria: '企業詳細のタブ',
  /** AttributePiePanel の対象の切替（日本語は PIE_MODE_LABEL と同じ） */
  pieMode: { sent: '送信', replied: '興味あり', viewed: '閲覧', applied: '応募' },
  attr: {
    modeAria: (title: string) => `${title}の対象`,
    tabsAria: (title: string) => `${title}の属性`,
    loadError: '属性の内訳を取得できませんでした',
    chartAria: (attribute: string, mode: string) => `${attribute} の内訳（${mode}）`,
  },
  cond: {
    title: '掲載した求人の条件',
    help: '選択期間に閲覧か応募があった求人（日英のセットは 1 件）の条件の内訳。求人 1 件 = 1。日本語 / 英語レベルは求人に設定された必要レベル、勤務地は 国が日本なら都道府県・それ以外は国名、職種は大分類、年収幅は求人の最低年収（日本円。「経験と能力に基づく」= 応相談、円以外の通貨 = 円以外）。円は同じ大きさで、8% 以上のスライスに構成比を表示。上位 7 件以外は「その他」。求人を選ぶとその求人の条件を一覧で表示',
    leadJob: (range: string, job: string) => `${range} の分・求人: ${job}`,
    leadCount: (range: string, n: number) => `${range} の分・${fmtInt(n)} 件`,
    jobNo: (key: string) => `求人 ${key}`,
    oneAria: (title: string) => `${title} の条件`,
    directNoCond: '企業への直接応募には求人の条件がありません',
    jobNoData: 'この期間にデータが無い求人です',
    tabsAria: '掲載した求人の条件の項目',
    bqPending: '求人単位のデータは BigQuery の権限付与待ちです（README の作業 8）',
    loadError: '求人の条件を取得できませんでした',
    chartAria: (item: string) => `${item} の内訳（掲載した求人）`,
    empty: 'この期間に閲覧か応募があった求人がありません',
  },
  selection: {
    title: '選考状況',
    /** byJob = 求人を選んでいる（応募経由だけ） */
    help: (byJob: boolean) => `選択期間に応募した人と「興味あり」返信した人のうち、今の選考ステータスが各段階にある人数（現在値のみ。ステータスの履歴は無いので「通過した人数」ではない）。辞退・見送り・不採用・連絡前は出さない。${byJob ? '求人を選んでいるので応募経由だけ' : '応募とスカウトの両方'}`,
    leadJob: (lead: string, job: string) => `${lead}・求人: ${job}（応募経由のみ）`,
  },
  unused: {
    title: 'スカウト未利用状況',
    help: 'スカウトを使わなかった月について CS が記入した理由と補足。シート取込（scout_unused_companies_monthly）と、このアプリの登録ページで入力したもの（アプリ）を合わせ、同じ月はアプリを優先。契約期間に入る月をすべて、新しい月から表示',
    lead: (n: number) => `${n} 件（契約期間中）`,
    register: '理由を登録する',
    tableAria: 'スカウト未利用の記録',
    col: { month: '対象月', reason: '理由', remarks: '補足', source: '出所' },
    source: { app: 'アプリ', sheet: 'シート' },
    empty: '未利用の記録はありません',
  },
  target: {
    title: '契約時の目標との比較',
    help: '期待値 = 月の目標 × 営業日消化率。達成率 = 実績 ÷ 期待値。色はヒートマップと同じ 5 段階',
    edit: '目標を編集',
    emptyTitle: 'この月の目標は未登録です',
    emptyBody: '契約時に合意したスカウト送信数・応募数などを登録すると、ボードの「目標比」とここで進捗が見えます',
    tableAria: '目標と実績',
    col: { metric: '指標', target: '目標', expected: '期待（今日時点）', actual: '実績', rate: '達成率', progress: '進捗' },
    rateTitle: (rate: string) => `達成率 ${rate}`,
    updated: (at: string, by: string) => `最終更新 ${at} ${by}`,
  },
};

const en: typeof ja = {
  tabs: { jobs: 'Job performance', scout: 'Scout performance', selection: 'Selection status' },
  tabsAria: 'Company detail tabs',
  pieMode: { sent: 'Sent', replied: 'Interested', viewed: 'Viewed', applied: 'Applied' },
  attr: {
    modeAria: (title) => `${title}: members to show`,
    tabsAria: (title) => `${title}: attributes`,
    loadError: 'Could not load the attribute breakdown',
    chartAria: (attribute, mode) => `${attribute} breakdown (${mode})`,
  },
  cond: {
    title: 'Conditions of posted jobs',
    help: 'Breakdown of the conditions of job postings that had views or applications in the selected period (a Japanese / English pair counts as 1). Each job posting counts as 1. Japanese / English level is the required level set on the posting; location is the prefecture when the country is Japan and the country name otherwise; job category is the top-level category; salary band is the posting\'s minimum annual salary (in JPY; "based on experience and ability" = Negotiable, other currencies = Non-JPY). Pies are the same size, and slices of 8% or more show their share. Everything outside the top 7 is grouped as "Other". Select a job to list that job\'s conditions',
    leadJob: (range, job) => `${range} · Job: ${job}`,
    leadCount: (range, n) => `${range} · ${fmtInt(n)} ${n === 1 ? 'job posting' : 'job postings'}`,
    jobNo: (key) => `Job ${key}`,
    oneAria: (title) => `Conditions of ${title}`,
    directNoCond: 'Direct applications to the company have no job conditions',
    jobNoData: 'This job has no data in this period',
    tabsAria: 'Conditions of posted jobs: items',
    bqPending: 'Per-job data is waiting for BigQuery access to be granted (task 8 in the README)',
    loadError: 'Could not load the job conditions',
    chartAria: (item) => `${item} breakdown (posted jobs)`,
    empty: 'No job postings had views or applications in this period',
  },
  selection: {
    title: 'Selection status',
    help: (byJob) => `Of the people who applied or replied "interested" in the selected period, the number whose current selection status is at each stage (current values only; there is no status history, so this is not the number who passed each stage). Withdrawn, to-decline, rejected and not-yet-contacted statuses are not shown. ${byJob ? 'A job is selected, so applications only' : 'Both applications and scouts'}`,
    leadJob: (lead, job) => `${lead} · Job: ${job} (applications only)`,
  },
  unused: {
    title: 'Scout non-use records',
    help: "Reasons and notes entered by CS for months in which the company did not use scouts. Combines sheet imports (scout_unused_companies_monthly) with entries made on this app's registration page (App); for the same month the app entry takes priority. Shows every month within the contract period, newest first",
    lead: (n) => `${n} ${n === 1 ? 'record' : 'records'} (within the contract period)`,
    register: 'Register a reason',
    tableAria: 'Table of scout non-use records',
    col: { month: 'Target month', reason: 'Reason', remarks: 'Note', source: 'Source' },
    source: { app: 'App', sheet: 'Sheet' },
    empty: 'No non-use records',
  },
  target: {
    title: 'Comparison with targets agreed at contract',
    help: 'Expected value = monthly target × business days elapsed (%). Attainment = actual ÷ expected value. Colors use the same 5 levels as the heatmap',
    edit: 'Edit targets',
    emptyTitle: 'No targets are registered for this month',
    emptyBody: 'Register the numbers agreed at contract (scouts sent, applications, etc.) to see progress in "vs target" on the board and here',
    tableAria: 'Targets and actuals',
    col: { metric: 'Metric', target: 'Target', expected: 'Expected (as of today)', actual: 'Actual', rate: 'Attainment', progress: 'Progress' },
    rateTitle: (rate) => `Attainment ${rate}`,
    updated: (at, by) => `Last updated ${at} by ${by}`,
  },
};

/** 企業詳細のパネルの文言（今の言語） */
export const tp = (): typeof ja => byLang(ja, en);
