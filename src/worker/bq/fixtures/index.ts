import type { BuiltQuery } from '../params';
import type { Row } from '../parseRows';
import { todayJst } from '../../../shared/calendar/periods';
import { mockCompanyLogin, mockCompanyMaster, mockCompanyMonthly, mockIndustryBenchmark } from './board';
import { mockAiScoutBenchmark, mockAiScoutJob, mockAiScoutMember, mockAiScoutOptions, mockAiScoutOutcomes, mockAiScoutPublishedJobs } from './aiScout';
import { JOB_OCCUPATIONS, mockApplicationCohort, mockBenchSeries, mockCompanyAccountMonthlyOne, mockCompanyDaily, mockCompanyJobDailyOne, mockCompanyJobMonthlyOne, mockCompanyJobs, mockCompanyJobsDaily, mockCompanyOwners, mockCompanyLoginOne, mockMemberAttributesDaily, mockScoutUnusedStats, mockCompanyMasterOne, mockCompanyMonthlyOne, mockDailyUsage, mockMemberAttributes, mockScoutCohort } from './company';

import { mockScoutTextCompanyOcc, mockScoutTextSegments, mockScoutTextTemplates } from './scoutText';

export function paramValue(q: BuiltQuery, name: string): string | null {
  const v = q.params.find((x) => x.name === name)?.parameterValue.value;
  return v === undefined || v === null ? null : String(v);
}

/** cms_refresh_log: 今朝 07:52 JST に成功した 1 行 */
export function mockRefreshLog(now: Date = new Date()): Row[] {
  const run = todayJst(now);
  return [{ run_date: run, step: 'all', status: 'ok', started_at: `${run}T22:45:03Z`, finished_at: `${run}T22:52:10Z`, note: null }];
}

/** ラベル → フィクスチャ。マートを増やしたらここに足す（M1 以降） */
export function mockRows(q: BuiltQuery): Row[] {
  switch (q.label) {
    case 'refresh_log':
      return mockRefreshLog();
    case 'company_master':
      // NW（Network 契約）はボードに出さない（SQL の WHERE と同じ）
      return mockCompanyMaster().filter((r) => r.company_type !== 'NW');
    case 'company_monthly':
      return mockCompanyMonthly();
    case 'company_login':
      return mockCompanyLogin();
    case 'industry_benchmark':
      return mockIndustryBenchmark(paramValue(q, 'month') ?? '');
    case 'company_master_one':
      return mockCompanyMasterOne(paramValue(q, 'id') ?? '');
    case 'company_monthly_one':
      return mockCompanyMonthlyOne(paramValue(q, 'id') ?? '');
    case 'company_account_monthly_one':
      return mockCompanyAccountMonthlyOne(paramValue(q, 'id') ?? '');
    case 'company_login_one':
      return mockCompanyLoginOne(paramValue(q, 'id') ?? '');
    case 'daily_usage':
      return mockDailyUsage(paramValue(q, 'id') ?? '');
    case 'scout_cohort':
      return mockScoutCohort(paramValue(q, 'id') ?? '');
    case 'application_cohort':
      return mockApplicationCohort(paramValue(q, 'id') ?? '');
    case 'member_attributes':
      return mockMemberAttributes(paramValue(q, 'id') ?? '', paramValue(q, 'from') ?? '2000-01-01', paramValue(q, 'to') ?? '2999-12-01', paramValue(q, 'account'), paramValue(q, 'job'));
    case 'company_jobs':
      return mockCompanyJobs(paramValue(q, 'id') ?? '', paramValue(q, 'from') ?? '2000-01-01', paramValue(q, 'to') ?? '2999-12-01', paramValue(q, 'account'));
    case 'company_job_monthly_one':
      return mockCompanyJobMonthlyOne(paramValue(q, 'id') ?? '', paramValue(q, 'job') ?? '', paramValue(q, 'from') ?? '2000-01-01', paramValue(q, 'to') ?? '2999-12-01', paramValue(q, 'account'));
    case 'member_attributes_daily':
      return mockMemberAttributesDaily(paramValue(q, 'id') ?? '', paramValue(q, 'from') ?? '2000-01-01', paramValue(q, 'to') ?? '2999-12-01', paramValue(q, 'account'), paramValue(q, 'job'));
    case 'company_jobs_daily':
      return mockCompanyJobsDaily(paramValue(q, 'id') ?? '', paramValue(q, 'from') ?? '2000-01-01', paramValue(q, 'to') ?? '2999-12-01', paramValue(q, 'account'));
    case 'company_daily':
      return mockCompanyDaily(paramValue(q, 'id') ?? '', paramValue(q, 'from') ?? '2000-01-01', paramValue(q, 'to') ?? '2999-12-01', paramValue(q, 'account'));
    case 'company_job_daily_one':
      return mockCompanyJobDailyOne(paramValue(q, 'id') ?? '', paramValue(q, 'job') ?? '', paramValue(q, 'from') ?? '2000-01-01', paramValue(q, 'to') ?? '2999-12-01', paramValue(q, 'account'));
    case 'scout_unused_stats':
      return mockScoutUnusedStats();
    case 'company_owners':
      return mockCompanyOwners();
    case 'scout_text_templates':
      return mockScoutTextTemplates(paramValue(q, 'id') ?? '', Number(paramValue(q, 'limit') ?? '50'));
    case 'scout_text_segments':
      return mockScoutTextSegments(paramValue(q, 'id') ?? '', Number(paramValue(q, 'limit') ?? '50'));
    case 'scout_text_company_occ':
      return mockScoutTextCompanyOcc(paramValue(q, 'id') ?? '');
    case 'bench_series':
      return mockBenchSeries(paramValue(q, 'industry') ?? '', paramValue(q, 'company_type') ?? '');
    case 'ai_occupation_options':
      // AI 機能の職種の選択肢（求人のフィクスチャにある職種）
      return JOB_OCCUPATIONS.map((o) => ({ job_occupation: o }));
    // ② スカウト文面の AI 作成（日次マート cms_ai_*。src/worker/sql/aiScout.ts）
    case 'ai_scout_benchmark':
      return mockAiScoutBenchmark(q);
    case 'ai_scout_options':
      return mockAiScoutOptions();
    case 'ai_scout_outcomes':
      return mockAiScoutOutcomes();
    case 'ai_scout_job':
      return mockAiScoutJob(q);
    case 'ai_scout_published_jobs':
      return mockAiScoutPublishedJobs(q);
    case 'ai_scout_member':
      return mockAiScoutMember(q);
    default:
      return [];
  }
}
