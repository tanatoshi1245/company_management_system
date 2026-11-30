import type { Row } from '../parseRows';
import { addDays, addMonths, eachDay, endOfMonth, monthOf, todayJst } from '../../../shared/calendar/periods';
import { STATUS_ORDER } from '../../../shared/labels';
import { between, pick, seeded } from './random';
import { mockAccountTypes, mockCompanies, mockCompanyMaster, mockCompanyMonthly, mockCompanyLogin, mockIndustryBenchmark, mockMonths } from './board';

export function mockCompanyMasterOne(id: string, today = todayJst()): Row[] {
  const c = mockCompanies(today).find((x) => String(x.id) === id);
  const row = mockCompanyMaster(today).find((r) => r.company_id === id);
  if (!c || !row) return [];
  const jobs = mockJobs(id, today);
  return [{ ...row, profile_count: mockAccountTypes(c).length * 2, contract_from: c.from, contract_to: c.to, sf_account_name: c.owner ? `${c.name}（SF）` : null, scout_unused_json: mockScoutUnusedJson(id, today), jobs_window_distinct: new Set(jobs.map((j) => j.k)).size, accounts_json: mockAccountsJson(id, today), jobs_json: JSON.stringify(jobs) }];
}

/** accounts_json: アカウント種別ごとに 日 / 英 の 2 プロファイル */
export function mockAccountsJson(id: string, today = todayJst()): string {
  const c = mockCompanies(today).find((x) => String(x.id) === id);
  if (!c) return '[]';
  const out: { type: string; profile_id: number; profile_name: string; language: string }[] = [];
  mockAccountTypes(c).forEach((type, i) => {
    out.push({ type, profile_id: Number(id) * 10 + i * 2, profile_name: c.name, language: '日' });
    out.push({ type, profile_id: Number(id) * 10 + i * 2 + 1, profile_name: `${c.name} (EN)`, language: '英' });
  });
  return JSON.stringify(out);
}

const JOB_TITLES = ['ソフトウェアエンジニア', '営業（法人向け）', 'プロジェクトマネージャー', 'カスタマーサポート', '経理スタッフ', 'マーケティング担当', '人事（採用）', 'データアナリスト', 'バイリンガル事務', '品質保証エンジニア'];
/** 求人の条件（タイトルと同じ index で対応。occupation は jobs_all と同じ「大分類 - 小分類」の形） */
export const JOB_OCCUPATIONS = ['IT関連（オープン・WEB系） - 業務アプリケーションSE', '営業 - 法人営業', '企画/マーケティング/PR - 経営企画・事業統括・新規事業開発', 'カスタマーサービス - カスタマーサービス/カスタマーサポート', '財務/会計 - その他', '企画/マーケティング/PR - その他', '総務/人事 - 人事（その他）', 'IT関連（オープン・WEB系） - データサイエンティスト', '事務系 - 営業事務/アシスタント/一般事務/受付', 'IT関連（オープン・WEB系） - 品質保証'];
const JOB_LEVELS = ['流暢', 'ネイティヴ', 'ビジネス会話', '日常会話', '流暢', 'ビジネス会話', 'なし', '最低限のコミュニケーション', '未設定'];
const JOB_LOCATIONS = ['東京都', '東京都', '大阪府', '神奈川県', '東京都', 'ベトナム', '愛知県', 'タイ', '東京都'];
const JOB_SALARY = ['400〜600万円', '600〜800万円', '1000万円〜', '〜400万円', '800〜1000万円', '応相談', '400〜600万円', '円以外', '未設定'];
export type MockJobCond = { japanese: string; english: string; occupation: string; location: string; salary: string };
/** ホットジョブの設定期間のモック（3 件に 1 件。5 件に 1 件は記録開始前からの設定 = 開始日不明、一部は期限前に外れた） */
export type MockJobHot = { from: string | null; to: string; lastSeen: string; startUnknown: boolean } | null;
export function mockJobHot(i: number, s: string): MockJobHot {
  if (i % 3 !== 0) return null;
  const to = addDays(s, 30 + (i % 4) * 10);
  const startUnknown = i % 5 === 0;
  const endedEarly = i % 6 === 0 && !startUnknown;
  return { from: startUnknown ? null : addDays(to, -30), to, lastSeen: endedEarly ? addDays(to, -12) : to, startUnknown };
}
export function mockJobCond(i: number): MockJobCond {
  return { japanese: JOB_LEVELS[i % JOB_LEVELS.length], english: JOB_LEVELS[(i + 3) % JOB_LEVELS.length], occupation: JOB_OCCUPATIONS[i % JOB_OCCUPATIONS.length], location: JOB_LOCATIONS[(i + 1) % JOB_LOCATIONS.length], salary: JOB_SALARY[(i + 2) % JOB_SALARY.length] };
}

/** jobs_json: 窓に掛かる求人。掲載開始・終了を散らして、期間を変えると件数が変わるようにする。アカウントが 2 つなら 6:4 で分ける */
export function mockJobs(id: string, today = todayJst()): { a: string; k: number; s: string; e: string | null; title: string; cond: MockJobCond; hot: MockJobHot }[] {
  const c = mockCompanies(today).find((x) => String(x.id) === id);
  if (!c || c.jobLimit === 0) return [];
  const rand = seeded(Number(id) * 17);
  const months = mockMonths(today);
  const accounts = mockAccountTypes(c);
  const n = (c.jobLimit ?? 12) * 2 + (Number(id) % 5);
  const out: { a: string; k: number; s: string; e: string | null; title: string; cond: MockJobCond; hot: MockJobHot }[] = [];
  for (let i = 0; i < n; i++) {
    const startM = months[between(rand, 0, months.length - 1)];
    const s = `${startM}-${String(between(rand, 1, 28)).padStart(2, '0')}`;
    const open = rand() < 0.5;
    const e = open ? null : addDays(s, between(rand, 20, 120));
    const a = accounts.length > 1 ? (i % 5 < 3 ? accounts[0] : accounts[1]) : (accounts[0] ?? c.type);
    out.push({ a, k: Number(id) * 1000 + i, s, e: e && e < s ? null : e, title: `${JOB_TITLES[i % JOB_TITLES.length]}（${i + 1}）`, cond: mockJobCond(i), hot: mockJobHot(i, s) });
  }
  return out.sort((x, y) => (x.s < y.s ? 1 : -1));
}

const JOB_ST_KEYS = ['st06_interview_adjusting', 'st07_interview_1st', 'st08_interview_2nd', 'st09_interview_3rd', 'st10_interview_final', 'st11_hired'];

/**
 * cms_company_job_monthly のモック（企業 × 求人 × 月）。各月の閲覧 / 応募の合計が mockCompanyMonthlyOne の job_views / applications と一致するよう、
 * 月に掲載中の求人に按分し、残りを最後の求人に寄せる。応募の 1 割は「企業への直接応募」('(direct)') の行に
 */
export function mockJobMonthlyRows(id: string, today = todayJst()): Row[] {
  const jobs = mockJobs(id, today);
  const c = mockCompanies(today).find((x) => String(x.id) === id);
  if (!c) return [];
  const rand = seeded(Number(id) * 23);
  const out: Row[] = [];
  for (const m of mockCompanyMonthlyOne(id, today)) {
    const ym = String(m.month_ym);
    const totalViews = Number(m.job_views);
    const totalApps = Number(m.applications);
    const direct = Math.round(totalApps * 0.1);
    const active = jobs.filter((j) => j.s <= `${ym}-31` && (j.e === null || j.e >= `${ym}-01`));
    const pool = active.length ? active : jobs.slice(0, 1);
    if (!pool.length) continue;
    const weights = pool.map(() => 0.2 + rand());
    const wsum = weights.reduce((a, b) => a + b, 0);
    let leftV = totalViews;
    let leftA = totalApps - direct;
    pool.forEach((j, i) => {
      const last = i === pool.length - 1;
      const v = last ? leftV : Math.min(leftV, Math.round((totalViews * weights[i]) / wsum));
      const a = last ? leftA : Math.min(leftA, Math.round(((totalApps - direct) * weights[i]) / wsum));
      leftV -= v;
      leftA -= a;
      if (v === 0 && a === 0) return;
      const row: Row = { month_ym: ym, account_type: j.a, job_key: String(j.k), job_title: j.title, is_direct: false, publish_from: j.s, publish_to: j.e, job_views: v, applications: a, hires_from_application: a > 3 && rand() < 0.2 ? 1 : 0, job_japanese_level: j.cond.japanese, job_english_level: j.cond.english, job_occupation: j.cond.occupation, job_location: j.cond.location, job_salary_band: j.cond.salary, hotjob_from: j.hot?.from ?? null, hotjob_to: j.hot?.to ?? null, hotjob_last_seen: j.hot?.lastSeen ?? null, hotjob_start_unknown: j.hot ? j.hot.startUnknown : null, job_updated_on: addDays(j.s, 3 + (j.k % 20)) > today ? j.s : addDays(j.s, 3 + (j.k % 20)), is_published_now: j.e === null };
      JOB_ST_KEYS.forEach((k, idx) => (row[k] = Math.round(a * [0.15, 0.1, 0.05, 0.02, 0.03, 0.05][idx])));
      out.push(row);
    });
    if (direct > 0) {
      const row: Row = { month_ym: ym, account_type: jobs[0]?.a ?? c.type, job_key: '(direct)', job_title: '企業への直接応募', is_direct: true, publish_from: null, publish_to: null, job_views: 0, applications: direct, hires_from_application: 0, job_japanese_level: null, job_english_level: null, job_occupation: null, job_location: null, job_salary_band: null, hotjob_from: null, hotjob_to: null, hotjob_last_seen: null, hotjob_start_unknown: null, job_updated_on: null, is_published_now: false };
      JOB_ST_KEYS.forEach((k) => (row[k] = 0));
      out.push(row);
    }
  }
  return out;
}

function sumRows(rows: Row[], keys: string[]): Row {
  const out: Row = {};
  for (const k of keys) out[k] = rows.reduce((s, r) => s + Number(r[k] ?? 0), 0);
  return out;
}

/** company_jobs: 期間・アカウント種別で求人ごとに集約（閲覧の多い順） */
export function mockCompanyJobs(id: string, fromYmd: string, toYmd: string, account: string | null, today = todayJst()): Row[] {
  const from = monthOf(fromYmd);
  const to = monthOf(toYmd);
  const rows = mockJobMonthlyRows(id, today).filter((r) => String(r.month_ym) >= from && String(r.month_ym) <= to && (!account || r.account_type === account));
  const by = new Map<string, Row[]>();
  for (const r of rows) by.set(String(r.job_key), [...(by.get(String(r.job_key)) ?? []), r]);
  const out: Row[] = [];
  for (const [job_key, rs] of by) {
    const first = rs[0];
    const open = rs.some((r) => r.publish_from !== null && r.publish_to === null);
    out.push({ job_key, job_title: first.job_title, account_type: first.account_type, is_direct: first.is_direct, publish_from: first.publish_from, publish_to: open ? null : first.publish_to, job_japanese_level: first.job_japanese_level, job_english_level: first.job_english_level, job_occupation: first.job_occupation, job_location: first.job_location, job_salary_band: first.job_salary_band, hotjob_from: first.hotjob_from, hotjob_to: first.hotjob_to, hotjob_last_seen: first.hotjob_last_seen, hotjob_start_unknown: first.hotjob_start_unknown, job_updated_on: first.job_updated_on, is_published_now: first.is_published_now, ...sumRows(rs, ['job_views', 'applications', 'hires_from_application', ...JOB_ST_KEYS]) });
  }
  return out.sort((a, b) => Number(b.job_views) - Number(a.job_views) || Number(b.applications) - Number(a.applications));
}

/** company_job_monthly_one: 1 求人の月次（期間内） */
export function mockCompanyJobMonthlyOne(id: string, jobKey: string, fromYmd: string, toYmd: string, account: string | null, today = todayJst()): Row[] {
  const from = monthOf(fromYmd);
  const to = monthOf(toYmd);
  return mockJobMonthlyRows(id, today)
    .filter((r) => String(r.job_key) === jobKey && String(r.month_ym) >= from && String(r.month_ym) <= to && (!account || r.account_type === account))
    .map((r) => ({ month_ym: r.month_ym, ...sumRows([r], ['job_views', 'applications', 'hires_from_application', ...JOB_ST_KEYS]) }));
}

/** アカウント種別ごとの月次。2 アカウントの企業は全体を 6:4 に分ける（合計 = 全体） */
export function mockCompanyAccountMonthlyOne(id: string, today = todayJst()): Row[] {
  const c = mockCompanies(today).find((x) => String(x.id) === id);
  if (!c) return [];
  const accounts = mockAccountTypes(c);
  if (!accounts.length) return [];
  const out: Row[] = [];
  const keys = ['active_jobs_eom', 'scout_sent', 'interested_by_reply_month', 'applications', 'job_views', 'hires_from_application', 'hires_from_scout', 'in_selection', 'st06_interview_adjusting', 'st07_interview_1st', 'st08_interview_2nd', 'st09_interview_3rd', 'st10_interview_final', 'st11_hired'];
  for (const r of mockCompanyMonthlyOne(id, today)) {
    if (accounts.length === 1) {
      const row: Row = { account_type: accounts[0], month_ym: r.month_ym };
      for (const k of keys) row[k] = Number(r[k] ?? 0);
      out.push(row);
      continue;
    }
    const first: Row = { account_type: accounts[0], month_ym: r.month_ym };
    const second: Row = { account_type: accounts[1], month_ym: r.month_ym };
    for (const k of keys) {
      const total = Number(r[k] ?? 0);
      const a = Math.round(total * 0.6);
      first[k] = a;
      second[k] = total - a;
    }
    out.push(first, second);
  }
  return out;
}

const UNUSED_REASONS = ['1. 企業担当者の作業時間取れず未利用', '2. そもそもスカウト対象が1人もいなく、1通も送れない', '5. 応募で十分間に合うのでスカウト不要', '7. その他の理由', null];
const UNUSED_REMARKS = ['運用開始直後', '先方事情でスカウト送付不可', null, null];

/** スカウト未利用の記録（3 社に 1 社、直近 1〜4 か月分）。JSON 配列の文字列で返す（マートと同じ形） */
export function mockScoutUnusedJson(id: string, today = todayJst()): string {
  const n = Number(id);
  if (n % 3 !== 0) return '[]';
  const rand = seeded(n * 13);
  const months = mockMonths(today).slice(-5, -1).reverse().slice(0, 1 + between(rand, 0, 3));
  return JSON.stringify(months.map((month) => ({ month, reason: pick(rand, UNUSED_REASONS), remarks: pick(rand, UNUSED_REMARKS) })));
}

/** 月次（1 社）。ステータス別の列も付ける */
export function mockCompanyMonthlyOne(id: string, today = todayJst()): Row[] {
  const rand = seeded(Number(id));
  return mockCompanyMonthly(today)
    .filter((r) => r.company_id === id)
    .map((r) => {
      const pool = Number(r.applications) + Number(r.interested_by_send_month);
      const parts = [0.3, 0.05, 0.03, 0.2, 0.15, 0.06, 0.08, 0.04, 0.01, 0.02, 0.03, 0.03].map((w) => Math.round(pool * w * (0.6 + rand() * 0.8)));
      const keys = ['st01_no_response', 'st02_contact_planned', 'st03_pass_planned', 'st04_contacted', 'st05_rejected', 'st06_interview_adjusting', 'st07_interview_1st', 'st08_interview_2nd', 'st09_interview_3rd', 'st10_interview_final', 'st11_hired', 'st12_declined'];
      const st: Row = {};
      keys.forEach((k, i) => (st[k] = parts[i]));
      st.st11_hired = Number(r.hires);
      const hires = Number(r.hires);
      const viaScout = hires > 0 && rand() < 0.4 ? 1 : 0;
      return { ...r, ...st, hires_from_application: Math.max(0, hires - viaScout), hires_from_scout: viaScout, in_selection: parts[5] + parts[6] + parts[7] + parts[8] + parts[9] };
    });
}

export function mockCompanyLoginOne(id: string, today = todayJst()): Row[] {
  return mockCompanyLogin(today).filter((r) => r.company_id === id);
}

/** 日次（前月 + 当月、昨日まで）。月内累積付き */
export function mockDailyUsage(id: string, today = todayJst()): Row[] {
  const c = mockCompanies(today).find((x) => String(x.id) === id);
  if (!c) return [];
  const rand = seeded(Number(id) * 7);
  const prev = addMonths(monthOf(today), -1);
  const days = eachDay(`${prev}-01`, addDays(today, -1));
  const out: Row[] = [];
  let month = '';
  let cum = { sent: 0, apps: 0, int: 0, views: 0 };
  for (const d of days) {
    const m = monthOf(d);
    if (m !== month) {
      month = m;
      cum = { sent: 0, apps: 0, int: 0, views: 0 };
    }
    const dow = new Date(`${d}T00:00:00Z`).getUTCDay();
    const weekend = dow === 0 || dow === 6;
    const base = ((c.scoutLimit ?? 120) / 22) * c.activity;
    const sent = weekend ? 0 : Math.max(0, Math.round(base * (0.3 + rand() * 1.4)));
    const apps = weekend ? between(rand, 0, 1) : between(rand, 0, 3);
    const int = rand() < 0.15 ? 1 : 0;
    const views = between(rand, 5, 60);
    cum = { sent: cum.sent + sent, apps: cum.apps + apps, int: cum.int + int, views: cum.views + views };
    out.push({ usage_date: d, month_ym: m, day_of_month: Number(d.slice(8, 10)), scout_sent: sent, scout_sent_cum: cum.sent, applications: apps, applications_cum: cum.apps, interested: int, interested_cum: cum.int, job_views: views, job_views_cum: cum.views, active_jobs: Math.min(c.jobLimit ?? 12, Math.round((c.jobLimit ?? 12) * c.activity)), login_events: c.loginLag === null ? 0 : rand() < 0.4 ? between(rand, 1, 3) : 0 });
  }
  return out;
}

const COHORT_WEIGHTS = [0.25, 0.05, 0.03, 0.2, 0.18, 0.06, 0.07, 0.04, 0.01, 0.02, 0.04, 0.05];

function cohortRows(id: string, today: string, seed: number, scale: number, statusCol: string, cntCol: string): Row[] {
  const rand = seeded(seed);
  const months = mockMonths(today).slice(-8);
  const out: Row[] = [];
  for (const ym of months) {
    const total = Math.round(scale * (0.5 + rand()));
    STATUS_ORDER.forEach((s, i) => {
      const w = i < COHORT_WEIGHTS.length ? COHORT_WEIGHTS[i] : 0.02;
      const n = Math.round(total * w * (0.5 + rand()));
      if (n > 0) out.push({ month_ym: ym, [statusCol]: s, [cntCol]: n, members: n });
    });
  }
  return out;
}

export function mockScoutCohort(id: string, today = todayJst()): Row[] {
  const c = mockCompanies(today).find((x) => String(x.id) === id);
  if (!c) return [];
  return cohortRows(id, today, Number(id) * 3, ((c.scoutLimit ?? 120) * c.activity) / 8, 'status', 'cnt');
}

export function mockApplicationCohort(id: string, today = todayJst()): Row[] {
  const c = mockCompanies(today).find((x) => String(x.id) === id);
  if (!c) return [];
  return cohortRows(id, today, Number(id) * 5, (c.jobLimit ?? 12) * 2 * c.activity, 'status', 'cnt');
}

const ATTR_VALUES: Record<string, string[]> = {
  japanese_level: ['6. ネイティヴ', '5. ビジネスレベル', '4. 日常会話レベル', '3. 初級', '2. 挨拶程度', '1. なし', '(未入力)'],
  english_level: ['6. ネイティヴ', '5. ビジネスレベル', '4. 日常会話レベル', '3. 初級', '1. なし', '(未入力)'],
  residence_prefecture: ['東京都', '神奈川県', '大阪府', '千葉県', '埼玉県', '愛知県', '福岡県', '日本以外', '(未入力)'],
  last_occupation_group: ['IT関連', '営業', 'アドミン系', 'マーケティング', 'コンサルティング', 'サービス・リテール系', '金融/保険/不動産系', 'エグゼクティブ/経営', 'その他の職種'],
  experienced_occupation: ['ソフトウェア開発', 'ITインフラ', '営業', '企画', '人事', '経理', 'カスタマーサポート', 'マーケティング'],
  desired_occupation: ['ソフトウェア開発', '営業', '企画', 'プロジェクトマネジメント', 'データ分析', 'マーケティング', '人事'],
  current_income_range: ['300万円以下', '301万円〜500万円', '501万円〜800万円', '801万円以上', '(未入力)'],
  desired_income_range: ['300万円以下', '301万円〜500万円', '501万円〜800万円', '801万円以上', '(未入力)'],
  age_group: ['24歳以下', '25-34歳', '35-44歳', '45-54歳', '55歳以上'],
  target_flag: ['ターゲット', 'ターゲット外', '(未入力)'],
  member_category: ['A', 'B', 'C', 'I', 'D', 'E', 'F', '(未入力)'],
};

/**
 * 会員属性（期間 from〜to・アカウント種別で集約済み。マートの memberAttributesQuery と同じ形）。
 * 月ごとに scout / view / application の 3 種を作り、2 アカウントの企業は 6:4 に分けてから合算する
 */
export function mockMemberAttributes(id: string, fromYmd: string, toYmd: string, account: string | null, jobKey: string | null = null, today = todayJst()): Row[] {
  const c = mockCompanies(today).find((x) => String(x.id) === id);
  if (!c) return [];
  const accounts = mockAccountTypes(c);
  if (account && !accounts.includes(account)) return [];
  const accountShare = account && accounts.length > 1 ? (account === accounts[0] ? 0.6 : 0.4) : 1;
  // 求人指定: 閲覧 / 応募だけを、その求人の閲覧数の比率（窓全体）で縮める
  let jobShare = 1;
  if (jobKey !== null) {
    const all = mockJobMonthlyRows(id, today);
    const tot = all.reduce((s, r) => s + Number(r.job_views) + Number(r.applications), 0);
    const mine = all.filter((r) => String(r.job_key) === jobKey).reduce((s, r) => s + Number(r.job_views) + Number(r.applications), 0);
    if (!mine) return [];
    jobShare = Math.max(0.02, mine / Math.max(1, tot));
  }
  const share = accountShare * jobShare;
  const rand = seeded(Number(id) * 11);
  const from = monthOf(fromYmd);
  const to = monthOf(toYmd);
  const acc = new Map<string, { kind: string; attribute_type: string; attribute_value: string; scouts: number; interested_scouts: number }>();
  const add = (kind: string, type: string, value: string, n: number, interested: number) => {
    const k = `${kind}|${type}|${value}`;
    const cur = acc.get(k) ?? { kind, attribute_type: type, attribute_value: value, scouts: 0, interested_scouts: 0 };
    cur.scouts += Math.round(n * share);
    cur.interested_scouts += Math.round(interested * share);
    acc.set(k, cur);
  };
  for (const ym of mockMonths(today)) {
    const total = Math.round((c.scoutLimit ?? 120) * c.activity * (0.6 + rand() * 0.6));
    const inRange = ym >= from && ym <= to;
    for (const [type, values] of Object.entries(ATTR_VALUES)) {
      let remaining = total;
      values.forEach((v, i) => {
        const shareV = i === 0 ? 0.3 : i === values.length - 1 ? 0.08 : 0.6 / Math.max(1, values.length - 2);
        const n = Math.min(remaining, Math.round(total * shareV * (0.5 + rand())));
        remaining -= n;
        const interested = Math.round(n * (0.05 + rand() * 0.15));
        // 閲覧した会員（スカウトより多く、構成比は少し違う）、応募した会員（閲覧の 1 割弱）
        const vn = Math.round(n * (1.5 + rand() * 2) + (i % 2 === 0 ? 3 : 0));
        const an = Math.round(vn * (0.04 + rand() * 0.06));
        if (n > 0 && inRange) {
          if (jobKey === null) add('scout', type, v, n, interested);
          add('view', type, v, vn, 0);
          if (an > 0) add('application', type, v, an, 0);
        }
      });
    }
  }
  return Array.from(acc.values()).filter((r) => r.scouts > 0);
}

export function mockBenchSeries(industry: string, companyType: string, today = todayJst()): Row[] {
  const out: Row[] = [];
  for (const ym of mockMonths(today)) {
    for (const r of mockIndustryBenchmark(ym, today)) {
      const ind = String(r.industry);
      const typ = String(r.company_type);
      if ((ind === industry || ind === '__ALL__') && (typ === companyType || typ === '__ALL__')) out.push({ month_ym: ym, ...r });
    }
  }
  return out;
}

export function lastDayOf(ym: string): string {
  return endOfMonth(`${ym}-01`);
}

export function pickOne<T>(xs: readonly T[], seed: number): T {
  return pick(seeded(seed), xs);
}

// ---- 週別 / 日別（日付版のマート）のモック。月次の値を月内の日に按分する（月で足すと月次に一致） ----

/** total を n 個の整数に分ける（重みつき・最大剰余法。合計は必ず total） */
function spread(total: number, weights: number[]): number[] {
  const wsum = weights.reduce((a, b) => a + b, 0) || 1;
  const raw = weights.map((w) => (total * w) / wsum);
  const out = raw.map((x) => Math.floor(x));
  let left = total - out.reduce((a, b) => a + b, 0);
  const order = raw.map((x, i) => [x - Math.floor(x), i] as const).sort((a, b) => b[0] - a[0]);
  for (let i = 0; i < order.length && left > 0; i++, left--) out[order[i][1]] += 1;
  return out;
}

/** 月の各日（当月は昨日まで）と、平日を重くした重み */
function monthDays(ym: string, today: string, seed: number): { days: string[]; weights: number[] } {
  const end = lastDayOf(ym) > addDays(today, -1) ? addDays(today, -1) : lastDayOf(ym);
  const days = `${ym}-01` <= end ? eachDay(`${ym}-01`, end) : [];
  const rand = seeded(seed);
  const weights = days.map((d) => {
    const dow = new Date(`${d}T00:00:00Z`).getUTCDay();
    return (dow === 0 || dow === 6 ? 0.25 : 1) * (0.5 + rand());
  });
  return { days, weights };
}

const DAILY_KEYS: [string, string][] = [['job_views', 'job_views'], ['applications', 'applications'], ['scout_sent', 'scout_sent'], ['interested_by_reply_month', 'interested_by_reply'], ['hires_from_application', 'hires_from_application'], ['hires_from_scout', 'hires_from_scout'], ...JOB_ST_KEYS.map((k) => [k, k] as [string, string])];

/** company_daily: 企業（account = '__ALL__'）またはアカウント種別の月次を日に按分 */
export function mockCompanyDaily(id: string, fromYmd: string, toYmd: string, account: string | null, today = todayJst()): Row[] {
  const monthly = account && account !== '__ALL__' ? mockCompanyAccountMonthlyOne(id, today).filter((r) => r.account_type === account) : mockCompanyMonthlyOne(id, today);
  const out: Row[] = [];
  for (const m of monthly) {
    const ym = String(m.month_ym);
    const { days, weights } = monthDays(ym, today, Number(id) * 31 + Number(ym.replace('-', '')));
    if (!days.length) continue;
    const parts = DAILY_KEYS.map(([src]) => spread(Number(m[src] ?? 0), weights));
    days.forEach((d, i) => {
      if (d < fromYmd || d > toYmd) return;
      const row: Row = { usage_date: d };
      DAILY_KEYS.forEach(([, dst], k) => (row[dst] = parts[k][i]));
      if (DAILY_KEYS.some(([, dst]) => Number(row[dst]) > 0)) out.push(row);
    });
  }
  return out.sort((a, b) => String(a.usage_date).localeCompare(String(b.usage_date)));
}

const JOB_DAILY_KEYS = ['job_views', 'applications', 'hires_from_application', ...JOB_ST_KEYS];

/** 求人 × 日（mockJobMonthlyRows を日に按分） */
function mockJobDailyRows(id: string, today: string): Row[] {
  const out: Row[] = [];
  for (const r of mockJobMonthlyRows(id, today)) {
    const ym = String(r.month_ym);
    const { days, weights } = monthDays(ym, today, Number(id) * 37 + Number(ym.replace('-', '')) + String(r.job_key).length * 7 + (Number(r.job_key) || 0));
    if (!days.length) continue;
    const parts = JOB_DAILY_KEYS.map((k) => spread(Number(r[k] ?? 0), weights));
    days.forEach((d, i) => {
      const row: Row = { ...r, usage_date: d };
      JOB_DAILY_KEYS.forEach((k, j) => (row[k] = parts[j][i]));
      if (Number(row.job_views) > 0 || Number(row.applications) > 0) out.push(row);
    });
  }
  return out;
}

/** company_jobs_daily: 期間（日付）・アカウント種別で求人ごとに集約（閲覧の多い順）。形は mockCompanyJobs と同じ */
export function mockCompanyJobsDaily(id: string, fromYmd: string, toYmd: string, account: string | null, today = todayJst()): Row[] {
  const rows = mockJobDailyRows(id, today).filter((r) => String(r.usage_date) >= fromYmd && String(r.usage_date) <= toYmd && (!account || r.account_type === account));
  const by = new Map<string, Row[]>();
  for (const r of rows) by.set(String(r.job_key), [...(by.get(String(r.job_key)) ?? []), r]);
  const out: Row[] = [];
  for (const [job_key, rs] of by) {
    const { usage_date: _d, month_ym: _m, ...first } = rs[0];
    out.push({ ...first, job_key, ...sumRows(rs, JOB_DAILY_KEYS) });
  }
  return out.sort((a, b) => Number(b.job_views) - Number(a.job_views) || Number(b.applications) - Number(a.applications));
}

/** company_job_daily_one: 1 求人の日次（期間内） */
export function mockCompanyJobDailyOne(id: string, jobKey: string, fromYmd: string, toYmd: string, account: string | null, today = todayJst()): Row[] {
  const by = new Map<string, Row[]>();
  for (const r of mockJobDailyRows(id, today)) {
    if (String(r.job_key) !== jobKey || String(r.usage_date) < fromYmd || String(r.usage_date) > toYmd || (account && r.account_type !== account)) continue;
    by.set(String(r.usage_date), [...(by.get(String(r.usage_date)) ?? []), r]);
  }
  return Array.from(by, ([usage_date, rs]) => ({ usage_date, ...sumRows(rs, JOB_DAILY_KEYS) })).sort((a, b) => String(a.usage_date).localeCompare(String(b.usage_date)));
}

/** member_attributes_daily: 月次の内訳を、期間に入る日数の割合で縮める（形は mockMemberAttributes と同じ） */
export function mockMemberAttributesDaily(id: string, fromYmd: string, toYmd: string, account: string | null, jobKey: string | null = null, today = todayJst()): Row[] {
  const acc = new Map<string, Row>();
  for (const ym of mockMonths(today)) {
    const first = `${ym}-01`;
    const last = lastDayOf(ym);
    const s = fromYmd > first ? fromYmd : first;
    const e = toYmd < last ? toYmd : last;
    if (s > e) continue;
    const frac = eachDay(s, e).length / eachDay(first, last).length;
    for (const r of mockMemberAttributes(id, first, first, account, jobKey, today)) {
      const k = `${r.kind}|${r.attribute_type}|${r.attribute_value}`;
      const cur = acc.get(k) ?? { kind: r.kind, attribute_type: r.attribute_type, attribute_value: r.attribute_value, scouts: 0, interested_scouts: 0 };
      cur.scouts = Number(cur.scouts) + Math.round(Number(r.scouts) * frac);
      cur.interested_scouts = Number(cur.interested_scouts) + Math.round(Number(r.interested_scouts) * frac);
      acc.set(k, cur);
    }
  }
  return Array.from(acc.values()).filter((r) => Number(r.scouts) > 0);
}

// ---- スカウト未利用のダッシュボード（cms_scout_unused_monthly）のモック ----
const STAT_REASONS = ['1. 企業担当者の作業時間取れず未利用', '1. 企業担当者の作業時間取れず未利用', '1. 企業担当者の作業時間取れず未利用', '5. 応募で十分間に合うのでスカウト不要', '5. 応募で十分間に合うのでスカウト不要', '7. その他の理由', '2. そもそもスカウト対象が1人もいなく、1通も送れない', '2. そもそもスカウト対象が1人もいなく、1通も送れない', '3. 前月以前スカウト利用中で、今月送れる対象がいない', '6. 既に採用でき、案件クローズ', '8. どうしても連絡つかず不明', '4. サイトの機能が分かりづらく使い勝手が悪い等、技術的な問題で未利用', null, null];

/** scout_unused_stats: 直近 13 か月（当月を除く）× 月 18〜30 社。担当・理由を散らす */
export function mockScoutUnusedStats(today = todayJst()): Row[] {
  const rand = seeded(20261130);
  const cos = mockCompanies(today).filter((c) => !['DA', 'RPO', 'NW'].includes(c.type));
  const master = mockCompanyMaster(today);
  const out: Row[] = [];
  for (const ym of mockMonths(today).slice(0, -1)) {
    const n = between(rand, 18, Math.min(30, cos.length));
    const start = between(rand, 0, cos.length - 1);
    for (let i = 0; i < n; i++) {
      const c = cos[(start + i) % cos.length];
      const m = master.find((r) => r.company_id === String(c.id));
      out.push({ month_ym: ym, entity_key: String(c.id), company_id: String(c.id), sales_rep: c.owner?.name ?? null, unused_reason: pick(rand, STAT_REASONS), source: ym >= addMonths(monthOf(today), -2) ? 'app' : 'sheet', company_type: c.type, contract_plan_unified: m?.contract_plan_unified ?? null });
    }
  }
  return out;
}

/** company_owners: D1 にだけある登録に担当・種別を付けるための一覧 */
export function mockCompanyOwners(today = todayJst()): Row[] {
  return mockCompanyMaster(today).map((r) => ({ company_id: r.company_id, cs_owner_name_default: r.cs_owner_name_default, company_type: r.company_type, contract_plan_unified: r.contract_plan_unified }));
}
