import { p, type BuiltQuery } from '../bq/params';

/** 属性マート照会のスキャン上限（表全体の推定量 + 伸びしろ。実際の課金は読んだ分だけ） */
export const ATTRIBUTES_MAX_BYTES = 2 * 1024 ** 3;

/** 1 社分。企業 ID は INT64 パラメータで渡す（文字列連結しない） */
export function companyMasterByIdQuery(companyId: string): BuiltQuery {
  return {
    label: 'company_master_one',
    sql: `
SELECT CAST(company_id AS STRING) AS company_id, company_name, internal_name, company_type, dj_contract_type, profile_count,
       contract_type_unified, contract_plan_unified, htdb_service, contract_source, CAST(contract_source_date AS STRING) AS contract_source_date,
       CAST(active_from AS STRING) AS active_from, CAST(active_to AS STRING) AS active_to,
       CAST(contract_from AS STRING) AS contract_from, CAST(contract_to AS STRING) AS contract_to,
       is_contracted_now, contract_state, days_to_contract_end, days_since_contract_start, contract_days_total,
       scout_limit, job_posting_limit, industry, industry_source, sf_link_status, sf_account_id, sf_account_name, sf_contract_status,
       CAST(sf_contract_start AS STRING) AS sf_contract_start, CAST(sf_contract_end AS STRING) AS sf_contract_end,
       plan_name, plan_source, sf_active_contract, sf_live_won_opp, da_active_profile, sf_notice_check,
       sf_account_owner_name, sf_account_owner_email, sf_account_owner_position,
       sf_contract_owner_name, sf_contract_owner_email, sf_contract_owner_position,
       sales_staff, cs_owner_email_default, cs_owner_name_default, owner_source, active_jobs_now, scout_unused_json, jobs_window_distinct,
       account_types, accounts_json, jobs_json
FROM \`bq-hgt.dwh.cms_company_master\`
WHERE company_id = @id`,
    params: [p.int('id', Number(companyId))],
  };
}

export function companyMonthlyByIdQuery(companyId: string): BuiltQuery {
  return {
    label: 'company_monthly_one',
    sql: `
SELECT month_ym, is_current_month, is_contracted_in_month, scout_limit, job_posting_limit, active_jobs_eom, new_jobs,
       scout_sent, scout_sent_manual, scout_sent_auto, scout_sent_contract_to_date,
       interested_by_send_month, interested_by_reply_month, applications, job_views, hires, hires_from_application, hires_from_scout, in_selection, login_days,
       st01_no_response, st02_contact_planned, st03_pass_planned, st04_contacted, st05_rejected, st06_interview_adjusting,
       st07_interview_1st, st08_interview_2nd, st09_interview_3rd, st10_interview_final, st11_hired, st12_declined
FROM \`bq-hgt.dwh.cms_company_monthly\`
WHERE company_id = @id AND account_type = '__ALL__'
ORDER BY month_ym`,
    params: [p.int('id', Number(companyId))],
  };
}

/** アカウント種別（直接 / 紹介 / 派遣）ごとの月次。企業ページの種別切替用 */
export function companyAccountMonthlyQuery(companyId: string): BuiltQuery {
  return {
    label: 'company_account_monthly_one',
    sql: `
SELECT account_type, month_ym, active_jobs_eom, scout_sent, interested_by_reply_month, applications, job_views,
       hires_from_application, hires_from_scout, in_selection, st06_interview_adjusting, st07_interview_1st, st08_interview_2nd, st09_interview_3rd, st10_interview_final, st11_hired
FROM \`bq-hgt.dwh.cms_company_monthly\`
WHERE company_id = @id AND account_type != '__ALL__'
ORDER BY account_type, month_ym`,
    params: [p.int('id', Number(companyId))],
  };
}

export function dailyUsageQuery(companyId: string): BuiltQuery {
  return {
    label: 'daily_usage',
    sql: `
SELECT CAST(usage_date AS STRING) AS usage_date, FORMAT_DATE('%Y-%m', month) AS month_ym, day_of_month,
       scout_sent, scout_sent_cum, applications, applications_cum, interested, interested_cum, job_views, job_views_cum, active_jobs, login_events
FROM \`bq-hgt.dwh.cms_company_daily_usage\`
WHERE company_id = @id
ORDER BY usage_date`,
    params: [p.int('id', Number(companyId))],
  };
}

export function scoutCohortQuery(companyId: string): BuiltQuery {
  return {
    label: 'scout_cohort',
    sql: `
SELECT FORMAT_DATE('%Y-%m', cohort_month) AS month_ym, application_status AS status, scouts AS cnt, members
FROM \`bq-hgt.dwh.cms_scout_cohort_status\`
WHERE company_id = @id
ORDER BY cohort_month, status`,
    params: [p.int('id', Number(companyId))],
  };
}

export function applicationCohortQuery(companyId: string): BuiltQuery {
  return {
    label: 'application_cohort',
    sql: `
SELECT FORMAT_DATE('%Y-%m', cohort_month) AS month_ym, status, applications AS cnt, members
FROM \`bq-hgt.dwh.cms_application_cohort_status\`
WHERE company_id = @id
ORDER BY cohort_month, status`,
    params: [p.int('id', Number(companyId))],
  };
}

/**
 * 会員属性の内訳（kind = scout / view / application × 属性種別 × 値）。期間（月初 from〜to）とアカウント種別（NULL = 全体）で BQ 側に集約させる。
 * members（会員の distinct）は月をまたいで足せないので返さない
 */
export function memberAttributesQuery(companyId: string, fromMonthFirstDay: string, toMonthFirstDay: string, accountType: string | null, jobKey: string | null = null): BuiltQuery {
  return {
    label: 'member_attributes',
    sql: `
SELECT kind, attribute_type, attribute_value, SUM(scouts) AS scouts, SUM(interested_scouts) AS interested_scouts
FROM \`bq-hgt.dwh.cms_scout_member_attributes_monthly\`
WHERE company_id = @id AND sent_month BETWEEN @from AND @to AND (@account IS NULL OR account_type = @account) AND (@job IS NULL OR job_key = @job)
GROUP BY 1, 2, 3
ORDER BY 1, 2, 4 DESC`,
    params: [p.int('id', Number(companyId)), p.date('from', fromMonthFirstDay), p.date('to', toMonthFirstDay), p.nullableStr('account', accountType), p.nullableStr('job', jobKey)],
    // 属性マートは求人の軸で約 4.3M 行・約 500 MB（2026-10-30）。推定スキャン量が表全体になるため既定の 200 MB では拒否される。
    // company_id でクラスタリングしているので実際の読み取りは 1 社 数十 MB。上限だけ 2 GB に緩める
    maxBytes: ATTRIBUTES_MAX_BYTES,
  };
}

/** 求人単位の集計（期間 from〜to の月、アカウント種別）。企業ページの求人の表・求人フィルタ用。閲覧数の多い順 */
export function companyJobsQuery(companyId: string, fromMonthFirstDay: string, toMonthFirstDay: string, accountType: string | null): BuiltQuery {
  return {
    label: 'company_jobs',
    sql: `
SELECT job_key, ANY_VALUE(job_title) AS job_title, ANY_VALUE(account_type) AS account_type, LOGICAL_OR(is_direct) AS is_direct,
       ANY_VALUE(job_japanese_level) AS job_japanese_level, ANY_VALUE(job_english_level) AS job_english_level, ANY_VALUE(job_occupation) AS job_occupation,
       ANY_VALUE(job_location) AS job_location, ANY_VALUE(job_salary_band) AS job_salary_band,
       CAST(ANY_VALUE(hotjob_from) AS STRING) AS hotjob_from, CAST(ANY_VALUE(hotjob_to) AS STRING) AS hotjob_to,
       CAST(ANY_VALUE(hotjob_last_seen) AS STRING) AS hotjob_last_seen, ANY_VALUE(hotjob_start_unknown) AS hotjob_start_unknown,
       CAST(MIN(publish_from) AS STRING) AS publish_from,
       CAST(IF(LOGICAL_OR(publish_from IS NOT NULL AND publish_to IS NULL), NULL, MAX(publish_to)) AS STRING) AS publish_to,
       CAST(MAX(job_updated_on) AS STRING) AS job_updated_on, LOGICAL_OR(IFNULL(is_published_now, FALSE)) AS is_published_now,
       SUM(job_views) AS job_views, SUM(applications) AS applications, SUM(hires_from_application) AS hires_from_application,
       SUM(st06_interview_adjusting) AS st06_interview_adjusting, SUM(st07_interview_1st) AS st07_interview_1st, SUM(st08_interview_2nd) AS st08_interview_2nd,
       SUM(st09_interview_3rd) AS st09_interview_3rd, SUM(st10_interview_final) AS st10_interview_final, SUM(st11_hired) AS st11_hired
FROM \`bq-hgt.dwh.cms_company_job_monthly\`
WHERE company_id = @id AND month BETWEEN @from AND @to AND (@account IS NULL OR account_type = @account)
GROUP BY job_key
ORDER BY job_views DESC, applications DESC, job_key`,
    params: [p.int('id', Number(companyId)), p.date('from', fromMonthFirstDay), p.date('to', toMonthFirstDay), p.nullableStr('account', accountType)],
  };
}

/** 1 求人の月次（期間 from〜to）。求人フィルタ選択時の推移・数値用 */
export function companyJobMonthlyQuery(companyId: string, jobKey: string, fromMonthFirstDay: string, toMonthFirstDay: string, accountType: string | null): BuiltQuery {
  return {
    label: 'company_job_monthly_one',
    sql: `
SELECT month_ym, SUM(job_views) AS job_views, SUM(applications) AS applications, SUM(hires_from_application) AS hires_from_application,
       SUM(st06_interview_adjusting) AS st06_interview_adjusting, SUM(st07_interview_1st) AS st07_interview_1st, SUM(st08_interview_2nd) AS st08_interview_2nd,
       SUM(st09_interview_3rd) AS st09_interview_3rd, SUM(st10_interview_final) AS st10_interview_final, SUM(st11_hired) AS st11_hired
FROM \`bq-hgt.dwh.cms_company_job_monthly\`
WHERE company_id = @id AND job_key = @job AND month BETWEEN @from AND @to AND (@account IS NULL OR account_type = @account)
GROUP BY month_ym
ORDER BY month_ym`,
    params: [p.int('id', Number(companyId)), p.str('job', jobKey), p.date('from', fromMonthFirstDay), p.date('to', toMonthFirstDay), p.nullableStr('account', accountType)],
  };
}

/** 企業の群（業種 × 種別、各 __ALL__）の全期間のベンチマーク（推移の帯・月ごとのフォールバック用） */
export function benchSeriesQuery(industry: string, companyType: string): BuiltQuery {
  return {
    label: 'bench_series',
    sql: `
SELECT month_ym, industry, company_type, metric, n_companies, mean, p25, median, p75
FROM \`bq-hgt.dwh.cms_industry_benchmark_monthly\`
WHERE (industry = @industry OR industry = '__ALL__') AND (company_type = @company_type OR company_type = '__ALL__')
ORDER BY month_ym`,
    params: [p.str('industry', industry), p.str('company_type', companyType)],
  };
}

export function companyLoginByIdQuery(companyId: string): BuiltQuery {
  return {
    label: 'company_login_one',
    sql: `
SELECT CAST(last_login_date AS STRING) AS last_login_date, FORMAT_TIMESTAMP('%Y-%m-%dT%H:%M:%SZ', last_login_at) AS last_login_at,
       days_since_login, login_days_mtd, login_days_30d, login_days_90d, CAST(data_through_date AS STRING) AS data_through_date
FROM \`bq-hgt.dwh.cms_company_login\`
WHERE company_id = @id`,
    params: [p.int('id', Number(companyId))],
  };
}

/** 求人の日付版の照会のスキャン上限（求人の属性を付ける cms_company_job_monthly の全月分の推定 + 伸びしろ） */
export const JOBS_DAILY_MAX_BYTES = 200 * 1024 ** 2;

/** 属性マート（日付版）照会のスキャン上限。日付パーティション × company_id クラスタで実際の読み取りは小さいが、推定は期間のパーティション全体になる */
export const ATTRIBUTES_DAILY_MAX_BYTES = 4 * 1024 ** 3;

/** 会員属性の内訳の日付版（週別 / 日別。期間 from〜to は日付）。cms_member_attributes_daily から。形は memberAttributesQuery と同じ */
export function memberAttributesDailyQuery(companyId: string, fromYmd: string, toYmd: string, accountType: string | null, jobKey: string | null = null): BuiltQuery {
  return {
    label: 'member_attributes_daily',
    sql: `
SELECT kind, attribute_type, attribute_value, SUM(scouts) AS scouts, SUM(interested_scouts) AS interested_scouts
FROM \`bq-hgt.dwh.cms_member_attributes_daily\`
WHERE usage_date BETWEEN @from AND @to AND company_id = @id AND (@account IS NULL OR account_type = @account) AND (@job IS NULL OR job_key = @job)
GROUP BY 1, 2, 3
ORDER BY 1, 2, 4 DESC`,
    params: [p.int('id', Number(companyId)), p.date('from', fromYmd), p.date('to', toYmd), p.nullableStr('account', accountType), p.nullableStr('job', jobKey)],
    maxBytes: ATTRIBUTES_DAILY_MAX_BYTES,
  };
}

/**
 * 求人単位の集計の日付版（週別 / 日別）。実績は cms_company_job_daily を期間で SUM、タイトル・条件・掲載期間・更新日は同じ企業の cms_company_job_monthly から求人キーで付ける。
 * 列の形は companyJobsQuery と同じ
 */
export function companyJobsDailyQuery(companyId: string, fromYmd: string, toYmd: string, accountType: string | null): BuiltQuery {
  return {
    label: 'company_jobs_daily',
    sql: `
WITH agg AS (
  SELECT job_key, ANY_VALUE(account_type) AS account_type,
         SUM(job_views) AS job_views, SUM(applications) AS applications, SUM(hires_from_application) AS hires_from_application,
         SUM(st06_interview_adjusting) AS st06_interview_adjusting, SUM(st07_interview_1st) AS st07_interview_1st, SUM(st08_interview_2nd) AS st08_interview_2nd,
         SUM(st09_interview_3rd) AS st09_interview_3rd, SUM(st10_interview_final) AS st10_interview_final, SUM(st11_hired) AS st11_hired
  FROM \`bq-hgt.dwh.cms_company_job_daily\`
  WHERE company_id = @id AND usage_date BETWEEN @from AND @to AND (@account IS NULL OR account_type = @account)
  GROUP BY job_key
),
dim AS (
  SELECT job_key, ANY_VALUE(job_title) AS job_title, LOGICAL_OR(is_direct) AS is_direct,
         ANY_VALUE(job_japanese_level) AS job_japanese_level, ANY_VALUE(job_english_level) AS job_english_level, ANY_VALUE(job_occupation) AS job_occupation,
         ANY_VALUE(job_location) AS job_location, ANY_VALUE(job_salary_band) AS job_salary_band,
         CAST(ANY_VALUE(hotjob_from) AS STRING) AS hotjob_from, CAST(ANY_VALUE(hotjob_to) AS STRING) AS hotjob_to,
         CAST(ANY_VALUE(hotjob_last_seen) AS STRING) AS hotjob_last_seen, ANY_VALUE(hotjob_start_unknown) AS hotjob_start_unknown,
         CAST(MIN(publish_from) AS STRING) AS publish_from,
         CAST(IF(LOGICAL_OR(publish_from IS NOT NULL AND publish_to IS NULL), NULL, MAX(publish_to)) AS STRING) AS publish_to,
         CAST(MAX(job_updated_on) AS STRING) AS job_updated_on, LOGICAL_OR(IFNULL(is_published_now, FALSE)) AS is_published_now
  FROM \`bq-hgt.dwh.cms_company_job_monthly\`
  WHERE company_id = @id AND (@account IS NULL OR account_type = @account)
  GROUP BY job_key
)
SELECT a.job_key, IFNULL(d.job_title, IF(a.job_key = '(direct)', '企業への直接応募', CONCAT('求人 ', a.job_key))) AS job_title, a.account_type, IFNULL(d.is_direct, a.job_key = '(direct)') AS is_direct,
       d.job_japanese_level, d.job_english_level, d.job_occupation, d.job_location, d.job_salary_band,
       d.hotjob_from, d.hotjob_to, d.hotjob_last_seen, d.hotjob_start_unknown, d.publish_from, d.publish_to, d.job_updated_on, IFNULL(d.is_published_now, FALSE) AS is_published_now,
       a.job_views, a.applications, a.hires_from_application,
       a.st06_interview_adjusting, a.st07_interview_1st, a.st08_interview_2nd, a.st09_interview_3rd, a.st10_interview_final, a.st11_hired
FROM agg a LEFT JOIN dim d USING (job_key)
ORDER BY a.job_views DESC, a.applications DESC, a.job_key`,
    params: [p.int('id', Number(companyId)), p.date('from', fromYmd), p.date('to', toYmd), p.nullableStr('account', accountType)],
    // タイトル・条件を付けるために cms_company_job_monthly を月の絞り込みなしで読む（推定は表全体 約 24 MB。company_id のクラスタで実際の読み取りは 1 社分）
    maxBytes: JOBS_DAILY_MAX_BYTES,
  };
}

/** 企業 × 日の実績（週別 / 日別の推移・期間集計）。accountType = null は企業全体（'__ALL__' の行）。動きのあった日だけ返る */
export function companyDailyQuery(companyId: string, fromYmd: string, toYmd: string, accountType: string | null): BuiltQuery {
  return {
    label: 'company_daily',
    sql: `
SELECT CAST(usage_date AS STRING) AS usage_date, job_views, applications, scout_sent, interested_by_reply, hires_from_application, hires_from_scout,
       st06_interview_adjusting, st07_interview_1st, st08_interview_2nd, st09_interview_3rd, st10_interview_final, st11_hired
FROM \`bq-hgt.dwh.cms_company_daily\`
WHERE company_id = @id AND account_type = @account AND usage_date BETWEEN @from AND @to
ORDER BY usage_date`,
    params: [p.int('id', Number(companyId)), p.str('account', accountType ?? '__ALL__'), p.date('from', fromYmd), p.date('to', toYmd)],
  };
}

/** 1 求人 × 日の実績（求人フィルタ選択時の 週別 / 日別）。アカウント種別をまたいで日ごとに SUM */
export function companyJobDailyQuery(companyId: string, jobKey: string, fromYmd: string, toYmd: string, accountType: string | null): BuiltQuery {
  return {
    label: 'company_job_daily_one',
    sql: `
SELECT CAST(usage_date AS STRING) AS usage_date, SUM(job_views) AS job_views, SUM(applications) AS applications, SUM(hires_from_application) AS hires_from_application,
       SUM(st06_interview_adjusting) AS st06_interview_adjusting, SUM(st07_interview_1st) AS st07_interview_1st, SUM(st08_interview_2nd) AS st08_interview_2nd,
       SUM(st09_interview_3rd) AS st09_interview_3rd, SUM(st10_interview_final) AS st10_interview_final, SUM(st11_hired) AS st11_hired
FROM \`bq-hgt.dwh.cms_company_job_daily\`
WHERE company_id = @id AND job_key = @job AND usage_date BETWEEN @from AND @to AND (@account IS NULL OR account_type = @account)
GROUP BY usage_date
ORDER BY usage_date`,
    params: [p.int('id', Number(companyId)), p.str('job', jobKey), p.date('from', fromYmd), p.date('to', toYmd), p.nullableStr('account', accountType)],
  };
}
