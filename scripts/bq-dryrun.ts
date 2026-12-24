/**
 * Worker がリクエスト時に発行する全クエリを dry run し、スキャン量を表示する（各 < 10 MB が予算）。
 *   BQ_SA_KEY（1 行 JSON）または BQ_SA_KEY_FILE（鍵ファイルのパス。claude_analysis の /tmp/bq-key.json 等）が必要。
 *   実行: npm run dryrun
 */
import { readFileSync } from 'node:fs';
import { RestBqClient } from '../src/worker/bq/client';
import { refreshLogQuery } from '../src/worker/sql/refreshLog';
import { companyMasterQuery } from '../src/worker/sql/companyMaster';
import { companyMonthlyQuery } from '../src/worker/sql/companyMonthly';
import { companyLoginQuery } from '../src/worker/sql/companyLogin';
import { industryBenchmarkQuery } from '../src/worker/sql/industryBenchmark';
import { applicationCohortQuery, benchSeriesQuery, companyAccountMonthlyQuery, companyDailyQuery, companyJobDailyQuery, companyJobMonthlyQuery, companyJobsDailyQuery, companyJobsQuery, companyLoginByIdQuery, companyMasterByIdQuery, companyMonthlyByIdQuery, dailyUsageQuery, memberAttributesDailyQuery, memberAttributesQuery, scoutCohortQuery } from '../src/worker/sql/companyDetail';
import { companyOwnersQuery, scoutUnusedByMonthQuery, scoutUnusedStatsQuery } from '../src/worker/sql/scoutUnused';
import { scoutTextCompanyOccQuery, scoutTextSegmentsQuery, scoutTextTemplatesQuery } from '../src/worker/sql/scoutText';
import { SCOUT_TEXT_MAX_TEMPLATES } from '../src/shared/schema/scoutText';
import { martEnvOf } from '../src/shared/marts';
import { addDays, addMonths, monthOf, todayJst } from '../src/shared/calendar/periods';

const key = process.env.BQ_SA_KEY ?? (process.env.BQ_SA_KEY_FILE ? readFileSync(process.env.BQ_SA_KEY_FILE, 'utf8') : '');
if (!key) {
  console.error('BQ_SA_KEY または BQ_SA_KEY_FILE を設定してください');
  process.exit(2);
}
const client = new RestBqClient({ saKey: key, project: process.env.BQ_PROJECT ?? 'bq-hgt', location: process.env.BQ_LOCATION ?? 'asia-northeast1', fetchImpl: (input, init) => globalThis.fetch(input, init), martEnv: martEnvOf(process.env.MART_ENV) });
console.log(`mart: ${client.martEnv === 'staging' ? 'cms_stg_*（テスト環境）' : 'cms_*（本番）'}`);
const today = todayJst();
const month = monthOf(today);
const sampleId = process.env.SAMPLE_COMPANY_ID ?? '1';
const queries = [
  refreshLogQuery(addDays(today, -14)),
  companyMasterQuery(),
  companyMonthlyQuery(),
  companyLoginQuery(),
  industryBenchmarkQuery(month),
  companyMasterByIdQuery(sampleId),
  companyMonthlyByIdQuery(sampleId),
  dailyUsageQuery(sampleId),
  scoutCohortQuery(sampleId),
  applicationCohortQuery(sampleId),
  memberAttributesQuery(sampleId, `${addMonths(month, -2)}-01`, `${month}-01`, null),
  benchSeriesQuery('IT・通信', 'DA'),
  companyLoginByIdQuery(sampleId),
  companyAccountMonthlyQuery(sampleId),
  companyJobsQuery(sampleId, `${addMonths(month, -2)}-01`, `${month}-01`, null),
  companyJobMonthlyQuery(sampleId, '1', `${addMonths(month, -2)}-01`, `${month}-01`, null),
  // 週別 / 日別（日付版のマート）
  companyDailyQuery(sampleId, addDays(today, -30), today, null),
  companyJobDailyQuery(sampleId, '1', addDays(today, -30), today, null),
  companyJobsDailyQuery(sampleId, addDays(today, -30), today, null),
  memberAttributesDailyQuery(sampleId, addDays(today, -30), today, null),
  // スカウト未利用（登録ページ・ダッシュボード）
  scoutUnusedByMonthQuery(addMonths(month, -1)),
  scoutUnusedStatsQuery(),
  companyOwnersQuery(),
  // NotebookLM 用のスカウト文面データ（bq/scout_text/scheduled_query.sql の 3 表）
  scoutTextTemplatesQuery(sampleId, SCOUT_TEXT_MAX_TEMPLATES),
  scoutTextSegmentsQuery(sampleId, SCOUT_TEXT_MAX_TEMPLATES),
  scoutTextCompanyOccQuery(sampleId),
];
const BUDGET = 10 * 1024 ** 2;
let bad = 0;
for (const q of queries) {
  const { bytesProcessed } = await client.dryRun(q);
  const mb = bytesProcessed / 1024 ** 2;
  // 属性マートなど表全体が大きいマートは q.maxBytes で個別に上限を持つ（推定はクラスタリング前の表全体）
  const budget = q.maxBytes ?? BUDGET;
  const flag = bytesProcessed > budget ? `  <-- 予算 ${Math.round(budget / 1024 ** 2)} MB 超過` : '';
  if (bytesProcessed > budget) bad++;
  console.log(`${q.label.padEnd(24)} ${mb.toFixed(2).padStart(8)} MB${flag}`);
}
console.log(bad ? `\n${bad} 件が予算超過` : '\nすべて予算内（各 < 10 MB）');
process.exit(bad ? 1 : 0);
