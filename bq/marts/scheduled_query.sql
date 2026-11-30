-- =============================================================================
-- 契約企業マネジメントシステム: 日次マート更新（1 本のスクリプト）
--   スケジュール: 毎日 22:45 UTC（= JST 07:45。Aurora→BQ 05:00〜06:30、dmt_company_daily 07:30 の後）
--   宛先テーブル: なし（スクリプト内で CREATE OR REPLACE / DELETE→INSERT）
--   サービスアカウント: dwh の dataEditor + bigquery.jobUser
--   スキャン: 約 1.1 GB/日。失敗時は EXCEPTION で cms_refresh_log に error 行を残し、前日のマートがそのまま残る
--   設計: company_management_system/bq/README.md、列定義: bq/marts/<table>/README.md
--   2026-11-30: 企業種別・契約種別・契約プランを企業種別マスター（company_effect_summary_daily_contract。働くDB の契約から判定）基準に（cms_company_master.company_type / contract_type_unified / contract_plan_unified / htdb_service / contract_source / contract_source_date）。
--               日次マート cms_company_daily / cms_company_job_daily / cms_member_attributes_daily（企業ページの 週別 / 日別）、cms_scout_unused_monthly（スカウト未利用のダッシュボード）、
--               cms_company_job_monthly に job_updated_on（求人の更新日）/ is_published_now（今日掲載中）を追加
--   テスト環境: `-- @prod-only-begin` 〜 `-- @prod-only-end` の間（追記表への書き込み・GA4 取り込み）は scripts/make-staging-sql.ts がテスト用 SQL から外す（docs/リリースフロー.md）
--   2026-10-30: account_type（アカウント種別 = プロファイルの 直接 / 紹介 / 派遣）を cms_company_monthly（'__ALL__' + 種別の行）・属性・master（account_types / accounts_json / jobs_json）に追加
--   2026-11-11: cms_company_job_monthly にホットジョブの最新の設定期間（hotjob_from / hotjob_to / hotjob_last_seen / hotjob_start_unknown。active_jobs_hotjob_history）
--   2026-11-02: cms_company_job_monthly に求人の条件（job_japanese_level / job_english_level / job_occupation / job_location / job_salary_band）。企業ページの「掲載した求人の条件」の円グラフ用
--   2026-10-31: CT ログイン（ステップ 10）から社内メンバー（company_users.email が @daijob.com）のログインを除外（企業の最終ログインが CS の確認操作で更新されないように）。対象は直接・紹介・派遣の企業のみで、DA / RPO は社内メンバーのログインも数える
--   2026-10-31: cms_company_monthly に jobs_in_month（月内に 1 日でも掲載期間が重なった求人数）。スカウト未利用の登録画面の対象 = 前月に掲載あり・送信 0・現在契約中
--   2026-10-30: 求人単位 cms_company_job_monthly（企業 × 種別 × 求人 × 月）を新設、属性に job_key を追加。jobs_all は jobs_latest で 1 回だけ読む
--   2026-10-30: Network 契約の除外を dm_network_contract_candidates（SF の NetworkWW 行動＝接触履歴）から、働くDB の【0円】申込（htdb_applications_wo_FEE）の申込元で判定する方式に変更（ステップ 01b）
-- 変更時の注意: Worker 側の読み取り SQL（src/worker/sql/*.ts）と zod スキーマ（src/shared/schema/*）を合わせ、DATA_VERSION を +1 する
-- =============================================================================
BEGIN
  DECLARE run_date DATE DEFAULT CURRENT_DATE('Asia/Tokyo');
  DECLARE data_date DATE DEFAULT DATE_SUB(CURRENT_DATE('Asia/Tokyo'), INTERVAL 1 DAY);
  DECLARE cur_month DATE DEFAULT DATE_TRUNC(CURRENT_DATE('Asia/Tokyo'), MONTH);
  DECLARE prev_month DATE DEFAULT DATE_SUB(DATE_TRUNC(CURRENT_DATE('Asia/Tokyo'), MONTH), INTERVAL 1 MONTH);
  DECLARE window_start DATE DEFAULT DATE_SUB(DATE_TRUNC(CURRENT_DATE('Asia/Tokyo'), MONTH), INTERVAL 13 MONTH);  -- 13 か月 + 当月
  DECLARE fact_start DATE DEFAULT DATE_SUB(DATE_TRUNC(CURRENT_DATE('Asia/Tokyo'), MONTH), INTERVAL 25 MONTH);    -- 契約累計スカウト用
  DECLARE owner_source STRING DEFAULT 'sales_staff';   -- 'sales_staff'（企業管理ツール active_companies.sales_staff。2026-10-23〜） | 'sf_account_owner' | 'sf_contract_owner'（Worker の OWNER_SOURCE と合わせる）
  DECLARE scout_limit_period STRING DEFAULT 'month';         -- スカウト枠の既定の期間（企業ごとの切替は D1 company_settings）
  DECLARE ga4_datasets ARRAY<STRING> DEFAULT ['analytics_258261950', 'analytics_553479599'];  -- 旧CT / 新CT
  DECLARE login_backfill_days INT64 DEFAULT 3;               -- GA4 の確定表は翌朝 09〜10 時台に届くので直近 3 日を取り直す（前日分は速報表 events_intraday_* から先に取り込む）
  DECLARE n_intraday INT64 DEFAULT 0;                        -- データセットに速報表があるか（無いと events_intraday_* の参照がエラーになる）
  DECLARE t0 TIMESTAMP DEFAULT CURRENT_TIMESTAMP();

  BEGIN
    -- 01. profile → company（RA 4928 / 14508・RDS 7080 は契約企業ではないので除外） ------------------------
    --   account_type = プロファイルの種別（直接 / 紹介 / 派遣）。1 企業が複数種別のアカウントを運用する場合に実績を分けるための軸（2026-10-30）
    CREATE TEMP TABLE pcm AS
    SELECT profile_id, company_id,
           CASE company_type WHEN '直接' THEN '直接' WHEN '紹介' THEN '紹介' WHEN '派遣' THEN '派遣' ELSE '不明' END AS account_type
    FROM `bq-hgt.dwh.company_profiles_full`
    WHERE profile_id IS NOT NULL AND company_id IS NOT NULL AND profile_id NOT IN (4928, 14508, 7080)
    QUALIFY ROW_NUMBER() OVER (PARTITION BY profile_id ORDER BY recorded_on DESC NULLS LAST) = 1;

    -- 01b. Network 契約の企業（ダッシュボードの対象外。2026-10-30 に判定元を変更）-----------------------------------
    --   Network = 海外の求人サイトが顧客企業の求人を Daijob に載せる契約。働くDB の【0円】申込（htdb_applications_wo_FEE）で
    --   customer_name（申込元）が cms_dim_network_partner の会社、またはサービス名に Network を含む申込の publishing_company_name が掲載企業。
    --   申込の期間が companies の契約期間（active_from〜active_to）に重なる企業だけを対象にする（過去に Network だったが今は直接契約の企業は残す）。
    --   社名の突き合わせ: companies.internal_name（/ 区切りの各部分も）・company_profiles_full の company_name / profile_name を NFKC・小文字・空白圧縮で完全一致
    --   （htdb_application_company_link は Network の申込がすべて company_id NULL のため使えない）。旧方式の dm_network_contract_candidates は
    --   SF の NetworkWW 行動（接触履歴・「3 ヶ月アプローチ不可」のメモ）で、契約の有無を表さないため使わない
    CREATE TEMP TABLE network_apps AS
    SELECT application_code, customer_name, publishing_company_name,
           NULLIF(TRIM(REGEXP_REPLACE(LOWER(NORMALIZE(IFNULL(publishing_company_name, ''), NFKC)), r'\s+', ' ')), '') AS pk,
           contract_start_date AS s, contract_end_date AS e
    FROM `bq-hgt.dwh.htdb_applications_wo_FEE`
    WHERE publishing_company_name IS NOT NULL
      AND (customer_name IN (SELECT customer_name FROM `bq-hgt.dwh.cms_dim_network_partner`)
           OR REGEXP_CONTAINS(IFNULL(service_name, ''), r'(?i)network'))
      AND contract_end_date >= window_start AND contract_start_date <= DATE_ADD(run_date, INTERVAL 30 DAY);

    CREATE TEMP TABLE network_company_keys AS
    SELECT DISTINCT company_id, k FROM (
      SELECT id AS company_id, NULLIF(TRIM(REGEXP_REPLACE(LOWER(NORMALIZE(IFNULL(internal_name, ''), NFKC)), r'\s+', ' ')), '') AS k FROM `bq-hgt.dwh.companies`
      UNION ALL SELECT id, NULLIF(TRIM(REGEXP_REPLACE(LOWER(NORMALIZE(IFNULL(part, ''), NFKC)), r'\s+', ' ')), '') FROM `bq-hgt.dwh.companies`, UNNEST(SPLIT(internal_name, '/')) AS part
      UNION ALL SELECT company_id, NULLIF(TRIM(REGEXP_REPLACE(LOWER(NORMALIZE(IFNULL(company_name, ''), NFKC)), r'\s+', ' ')), '') FROM `bq-hgt.dwh.company_profiles_full` WHERE company_id IS NOT NULL
      UNION ALL SELECT company_id, NULLIF(TRIM(REGEXP_REPLACE(LOWER(NORMALIZE(IFNULL(profile_name, ''), NFKC)), r'\s+', ' ')), '') FROM `bq-hgt.dwh.company_profiles_full` WHERE company_id IS NOT NULL
    ) WHERE k IS NOT NULL;

    CREATE TEMP TABLE network_companies AS
    SELECT DISTINCT co.id AS company_id
    FROM network_apps a
    JOIN network_company_keys k ON k.k = a.pk
    JOIN `bq-hgt.dwh.companies` co ON co.id = k.company_id
    WHERE co.active_from IS NOT NULL
      AND a.s <= COALESCE(co.active_to, DATE '9999-12-31') AND a.e >= co.active_from;

    -- 02. company_base: 対象企業 + 企業情報 + 枠数 + Salesforce 結合 + 担当 + 業種 -------------------------
    --   対象: companies の契約期間（active_from / active_to）が「13 か月前〜今日 + 30 日」に重なる企業
    --   （契約中 + 直近に終了 + 開始間近。ベンチマークの母集団のため過去月の契約企業も持つ）
    CREATE TEMP TABLE company_base AS
    WITH companies_now AS (
      -- companies.contract_from / contract_to は 2026-10-23 のリロードで列が無くなった（ETL のスキーマ変更）。下流の列は残して NULL にする
      SELECT id AS company_id, internal_name, active_from, active_to, CAST(NULL AS DATE) AS contract_from, CAST(NULL AS DATE) AS contract_to,
             resume_bank_scout_limit AS company_scout_limit, job_posting_limit AS company_job_limit,
             publishing_sites,   -- 掲載サイト（DJ英／DJ日／WA のカンマ連結）。プランの Daijob 側判定に使う（2026-11-04）
             -- 企業名に DaijobAGENT を含む企業（DA）。CS 担当は BQ の担当データによらず 'DA' に固定する（2026-10-23）
             REGEXP_CONTAINS(LOWER(NORMALIZE(IFNULL(internal_name, ''), NFKC)), r'daijob\s*agent') AS is_da_name,
             (active_from <= run_date AND run_date <= COALESCE(active_to, DATE '9999-12-31')) AS is_contracted_now,
             CASE
               WHEN active_from <= run_date AND run_date <= COALESCE(active_to, DATE '9999-12-31')
                    AND active_to IS NOT NULL AND DATE_DIFF(active_to, run_date, DAY) <= 30 THEN 'ending_30d'
               WHEN active_from <= run_date AND run_date <= COALESCE(active_to, DATE '9999-12-31') THEN 'active'
               WHEN active_to < run_date AND DATE_DIFF(run_date, active_to, DAY) <= 90 THEN 'ended_recent'
               WHEN active_to < run_date THEN 'ended'
               WHEN active_from > run_date THEN 'upcoming'
             END AS contract_state
      FROM `bq-hgt.dwh.companies`
      WHERE active_from IS NOT NULL
        -- 掲載サイトに WAWW を含む企業はダッシュボードの対象外（表示も集計もしない。2026-10-23）
        AND NOT REGEXP_CONTAINS(UPPER(IFNULL(publishing_sites, '')), 'WAWW')
        -- Network 契約（別管理）の企業はダッシュボードの対象外（働くDB の【0円】申込の申込元で判定。ステップ 01b。2026-10-23、判定元を 2026-10-30 に変更）
        AND id NOT IN (SELECT company_id FROM network_companies)
        -- 社内用テストアカウントは対象外（5542 = Daijob.com、8980 = レジュメ更新自動リクエスト専用、7277 = Daijob Resume Search (Working Abroad Scout)、7196 = Daijob Resume Search (Potential Non-Japanese Scouting Service)。2026-10-23）
        AND id NOT IN (5542, 8980, 7277, 7196)
        AND NOT REGEXP_CONTAINS(IFNULL(internal_name, ''), r'レジュメ更新自動リクエスト専用')
        AND active_from <= DATE_ADD(run_date, INTERVAL 30 DAY)
        AND COALESCE(active_to, DATE '9999-12-31') >= window_start
        -- RA（4928 / 14508）・RDS（7080）の企業は契約企業として扱わない（CLAUDE.md §3）
        AND id NOT IN (SELECT DISTINCT company_id FROM `bq-hgt.dwh.company_profiles_full` WHERE profile_id IN (4928, 14508, 7080) AND company_id IS NOT NULL)
    ),
    latest_profiles AS (
      SELECT * FROM `bq-hgt.dwh.company_profiles_full`
      QUALIFY ROW_NUMBER() OVER (PARTITION BY profile_id ORDER BY recorded_on DESC NULLS LAST) = 1
    ),
    profile_job_counts AS (
      SELECT profile_id, COUNT(DISTINCT COALESCE(set_id, job_id)) AS n FROM `bq-hgt.dwh.active_jobs` GROUP BY 1
    ),
    -- 企業情報（主プロファイル = 掲載求人が最多、同数なら最新のスナップショット）
    company_info AS (
      SELECT p.company_id,
             ARRAY_AGG(p.company_name IGNORE NULLS ORDER BY IFNULL(j.n, 0) DESC, p.recorded_on DESC, p.profile_id LIMIT 1)[SAFE_OFFSET(0)] AS company_name,
             ARRAY_AGG(p.profile_id ORDER BY p.profile_id) AS profile_ids,
             COUNT(*) AS profile_count,
             CASE
               WHEN LOGICAL_OR(REGEXP_CONTAINS(LOWER(NORMALIZE(IFNULL(p.company_name, '') || IFNULL(p.profile_name, ''), NFKC)), r'daijob\s*agent')) THEN 'DA'
               WHEN LOGICAL_OR(p.rpo_contract = TRUE) THEN 'RPO'
               WHEN ARRAY_AGG(p.company_type ORDER BY IFNULL(j.n, 0) DESC, p.recorded_on DESC, p.profile_id LIMIT 1)[SAFE_OFFSET(0)] = '直接' THEN '直接'
               WHEN ARRAY_AGG(p.company_type ORDER BY IFNULL(j.n, 0) DESC, p.recorded_on DESC, p.profile_id LIMIT 1)[SAFE_OFFSET(0)] = '派遣' THEN '派遣'
               ELSE '紹介'
             END AS company_type,
             ARRAY_AGG(NULLIF(p.contract_type, '登録なし') IGNORE NULLS ORDER BY IFNULL(j.n, 0) DESC, p.recorded_on DESC, p.profile_id LIMIT 1)[SAFE_OFFSET(0)] AS dj_contract_type,
             ARRAY_AGG(NULLIF(NULLIF(TRIM(p.industry), ''), '(未選択)') IGNORE NULLS ORDER BY IFNULL(j.n, 0) DESC, p.recorded_on DESC, p.profile_id LIMIT 1)[SAFE_OFFSET(0)] AS dj_industry,
             MAX(p.resume_bank_scout_limit) AS scout_limit_profiles,
             MAX(p.job_postiong_limit) AS job_limit_profiles
      FROM latest_profiles p
      JOIN pcm USING (profile_id)
      LEFT JOIN profile_job_counts j USING (profile_id)
      GROUP BY p.company_id
    ),
    -- アカウント種別の一覧（直接, 紹介, 派遣 の順）とプロファイルの一覧（企業ページのヘッダ用。2026-10-30）
    company_accounts AS (
      SELECT company_id,
             STRING_AGG(account_type, ',' ORDER BY ord) AS account_types,
             TO_JSON_STRING(ARRAY_CONCAT_AGG(profiles ORDER BY ord)) AS accounts_json
      FROM (
        SELECT pcm.company_id, pcm.account_type,
               CASE pcm.account_type WHEN '直接' THEN 1 WHEN '紹介' THEN 2 WHEN '派遣' THEN 3 ELSE 9 END AS ord,
               ARRAY_AGG(STRUCT(pcm.account_type AS type, p.profile_id AS profile_id, p.profile_name AS profile_name, p.language AS language) ORDER BY p.profile_id) AS profiles
        FROM pcm JOIN latest_profiles p USING (profile_id)
        GROUP BY 1, 2, 3
      )
      GROUP BY 1
    ),
    -- 企業種別・契約種別・契約プランのマスター（働くDB の契約から判定した company_effect_summary_daily_contract。claude_analysis CLAUDE.md §3。2026-11-30）
    --   マスターは集計日 × プロファイルで、求人を掲載している日の行しか無い。企業ごとに次の順で「今日の値」を決める（contract_source）:
    --     master        = 今の契約期間（active_from 以降）に入る最新の集計日の行
    --     htdb_contract = 働くDB の契約（htdb_company_contracts。Network・CF 以外）で今日が期間内のもの（同じ company_id → 同じ企業グループ company_identity_map）
    --     master_past   = 今の契約期間より前の最新の集計日の行（マスターの「前契約を継続」と同じ考え方）
    --     da_name       = 企業名が DaijobAGENT（マスターの「DA扱い（契約なし）」と同じ: Daijob Agent・採用成功報酬型・成果報酬（導入金なし））
    --     company_profiles = 上のどれも無い企業だけ旧ロジック（プロファイルの company_type / rpo_contract / contract_type）
    --   同じ日に企業タイプの違うプロファイルが並ぶ企業は、Daijob Agent → RPO → 掲載求人の多いプロファイル の順で代表を 1 つ選ぶ（アカウント種別の内訳は account_types）
    --   マスターは毎日 10:00 JST に作り直されるので、07:45 のこのスクリプトが読むのは前日 10:00 時点の値
    ces_last AS (
      SELECT company_id, snapshot_date, company_type, contract_type_unified, contract_plan_unified, htdb_service, htdb_application_code,
             IFNULL(ct_jobs_live, 0) AS jobs_live, COALESCE(profile_id_ja, -profile_id_en) AS pk
      FROM `bq-hgt.dwh.company_effect_summary_daily_contract`
      WHERE company_id IS NOT NULL
      QUALIFY snapshot_date = MAX(snapshot_date) OVER (PARTITION BY company_id)
    ),
    ces_pick AS (
      SELECT company_id, ANY_VALUE(snapshot_date) AS snapshot_date,
             ARRAY_AGG(STRUCT(company_type, contract_type_unified, contract_plan_unified, htdb_service, htdb_application_code)
                       ORDER BY CASE company_type WHEN 'Daijob Agent' THEN 0 WHEN 'RPO' THEN 1 ELSE 2 END, jobs_live DESC, pk LIMIT 1)[OFFSET(0)] AS r
      FROM ces_last GROUP BY 1
    ),
    company_groups AS (SELECT company_id, ANY_VALUE(company_group_id) AS company_group_id FROM `bq-hgt.dwh.company_identity_map` GROUP BY 1),
    htdb_now AS (
      SELECT c.company_id,
             ARRAY_AGG(STRUCT(h.company_type_htdb AS company_type, h.contract_type AS contract_type_unified, h.contract_plan AS contract_plan_unified, h.service AS htdb_service, h.application_code AS htdb_application_code)
                       ORDER BY IF(h.company_id = c.company_id, 0, 1), h.contract_start_date DESC, h.application_code LIMIT 1)[OFFSET(0)] AS r
      FROM companies_now c
      LEFT JOIN company_groups g USING (company_id)
      JOIN (
        SELECT h.*, COALESCE(h.company_group_id, hg.company_group_id) AS gid
        FROM `bq-hgt.dwh.htdb_company_contracts` h LEFT JOIN company_groups hg USING (company_id)
        WHERE h.service NOT IN ('Network', 'CF') AND h.contract_start_date IS NOT NULL
      ) h ON (h.company_id = c.company_id OR (g.company_group_id IS NOT NULL AND h.gid = g.company_group_id))
      WHERE h.contract_start_date <= run_date AND (h.contract_end_date IS NULL OR h.contract_end_date >= run_date)
      GROUP BY 1
    ),
    ctm AS (
      SELECT company_id, src, ref_date,
             CASE r.company_type WHEN 'Daijob Agent' THEN 'DA' WHEN 'RPO' THEN 'RPO' WHEN '直接採用' THEN '直接' WHEN '人材紹介' THEN '紹介' WHEN '人材派遣' THEN '派遣' END AS m_type,
             r.contract_type_unified, r.contract_plan_unified, r.htdb_service, r.htdb_application_code
      FROM (
        SELECT c.company_id,
               CASE WHEN cp.snapshot_date >= c.active_from THEN 'master' WHEN hn.company_id IS NOT NULL THEN 'htdb_contract'
                    WHEN cp.company_id IS NOT NULL THEN 'master_past' WHEN c.is_da_name THEN 'da_name' END AS src,
               IF(cp.snapshot_date >= c.active_from OR hn.company_id IS NULL, cp.snapshot_date, NULL) AS ref_date,
               CASE WHEN cp.snapshot_date >= c.active_from THEN cp.r WHEN hn.company_id IS NOT NULL THEN hn.r WHEN cp.company_id IS NOT NULL THEN cp.r
                    WHEN c.is_da_name THEN STRUCT('Daijob Agent' AS company_type, '採用成功報酬型' AS contract_type_unified, '成果報酬（導入金なし）' AS contract_plan_unified, 'Daijob Agent' AS htdb_service, CAST(NULL AS STRING) AS htdb_application_code)
               END AS r
        FROM companies_now c
        LEFT JOIN ces_pick cp USING (company_id)
        LEFT JOIN htdb_now hn USING (company_id)
      )
      WHERE src IS NOT NULL
    ),
    -- 枠数の予備（company_profiles_all）。SUM はしない（複数プロファイルに同じ値が載るため MAX）
    limits_all AS (
      SELECT pcm.company_id, MAX(cpa.resume_bank_scout_limit) AS scout_limit, MAX(cpa.job_postiong_limit) AS job_limit
      FROM `bq-hgt.dwh.company_profiles_all` cpa JOIN pcm USING (profile_id)
      GROUP BY 1
    ),
    -- スカウト未利用の記録（企業 × 月。契約期間に入る月だけを JSON 配列で持つ。2026-10-23）
    --   scout_unused_companies_monthly には、シート取込（match_method = summary 等。CS が月次で記入）と、
    --   アプリの登録ページが書く行（match_method = 'app'）が同居する。同じ企業・月はアプリの行を優先（source = 'app' / 'sheet'）
    scout_unused AS (
      SELECT u.company_id,
             TO_JSON_STRING(ARRAY_AGG(STRUCT(FORMAT_DATE('%Y-%m', u.month) AS month, u.unused_reason AS reason, u.remarks, u.source) ORDER BY u.month DESC, u.source)) AS scout_unused_json
      FROM (
        SELECT company_id, month, unused_reason, remarks, source
        FROM (
          -- 同じ企業の複数プロファイルで同じ記録が重複するので (月, 理由, 補足, 出所) で一意にする
          SELECT DISTINCT company_id, DATE_TRUNC(target_month, MONTH) AS month, unused_reason, remarks,
                 IF(match_method = 'app', 'app', 'sheet') AS source, IF(match_method = 'app', 1, 2) AS prio
          FROM `bq-hgt.dwh.scout_unused_companies_monthly`
          WHERE company_id IS NOT NULL
        )
        QUALIFY MIN(prio) OVER (PARTITION BY company_id, month) = prio
      ) u
      JOIN companies_now c USING (company_id)
      WHERE u.month >= DATE_TRUNC(c.active_from, MONTH)
        AND u.month <= COALESCE(c.active_to, DATE '9999-12-31')
      GROUP BY u.company_id
    ),
    -- 当月にスカウトを 1 件でも送った企業（NW 判定用）
    scouts_cur AS (
      SELECT DISTINCT pcm.company_id
      FROM `bq-hgt.dwh.scouts` s JOIN pcm USING (profile_id)
      WHERE s.sent_at >= cur_month
    ),
    -- 当日の掲載求人（企業単位で set_id 重複排除。日英プロファイルにまたがる）
    active_jobs_company AS (
      SELECT pcm.company_id, COUNT(DISTINCT COALESCE(a.set_id, a.job_id)) AS n
      FROM `bq-hgt.dwh.active_jobs` a JOIN pcm USING (profile_id)
      GROUP BY 1
    ),
    -- Salesforce 契約（Id で最新・削除除外・DJ の企業 ID で結合）
    sf_contracts_latest AS (
      SELECT Id, AccountId, OwnerId, Status, StartDate, ContractTerm, ServiceName__c, ContractKind__c, LastModifiedDate,
             IF(EndDate IS NULL AND EndDate2__c IS NULL, NULL,
                GREATEST(IFNULL(EndDate, DATE '1900-01-01'), IFNULL(EndDate2__c, DATE '1900-01-01'))) AS end_date,
             CAST(DJ_company_id__c AS INT64) AS company_id
      FROM `bq-hgt.dwh.sf_contracts`
      WHERE DJ_company_id__c IS NOT NULL AND IFNULL(IsDeleted, FALSE) = FALSE
      QUALIFY ROW_NUMBER() OVER (PARTITION BY Id ORDER BY LastModifiedDate DESC) = 1
    ),
    -- 代表契約: 有効かつ期間内 → 有効 → 開始日が新しい
    sf_contract_pick AS (
      SELECT * FROM sf_contracts_latest
      QUALIFY ROW_NUMBER() OVER (
        PARTITION BY company_id
        ORDER BY (Status = '有効' AND (end_date IS NULL OR end_date >= run_date)) DESC, (Status = '有効') DESC, StartDate DESC NULLS LAST, LastModifiedDate DESC
      ) = 1
    ),
    sf_signal1 AS (
      SELECT company_id, LOGICAL_OR(Status = '有効' AND (end_date IS NULL OR end_date >= run_date)) AS sf_active_contract
      FROM sf_contracts_latest GROUP BY 1
    ),
    sf_accounts_of_company AS (
      SELECT company_id, ARRAY_AGG(DISTINCT AccountId IGNORE NULLS) AS account_ids FROM sf_contracts_latest GROUP BY 1
    ),
    sf_opps AS (
      SELECT AccountId, CloseDate, ServiceName__c,
             SAFE_CAST(REGEXP_EXTRACT(NORMALIZE(IFNULL(Term_ABCs__c, ''), NFKC), r'(\d+)') AS INT64) AS term_months
      FROM `bq-hgt.dwh.sf_opportunities`
      WHERE StageName = '商談成立' AND CloseDate IS NOT NULL AND IFNULL(IsDeleted, FALSE) = FALSE
      QUALIFY ROW_NUMBER() OVER (PARTITION BY Id ORDER BY LastModifiedDate DESC) = 1
    ),
    -- シグナル 2: 成立商談の CloseDate + 契約月数（Term_ABCs__c を 1〜120 にクランプ、空は 12）が今日以降
    sf_signal2 AS (
      SELECT c.company_id,
             LOGICAL_OR(DATE_ADD(o.CloseDate, INTERVAL LEAST(GREATEST(IFNULL(o.term_months, 12), 1), 120) MONTH) >= run_date) AS sf_live_won_opp,
             MAX(o.CloseDate) AS sf_last_won_close_date
      FROM sf_accounts_of_company c, UNNEST(c.account_ids) AS acc
      JOIN sf_opps o ON o.AccountId = acc
      GROUP BY 1
    ),
    -- シグナル 3: DaijobAGENT 名のプロファイルが掲載中
    da_signal AS (
      SELECT p.company_id, TRUE AS da_active_profile
      FROM latest_profiles p JOIN pcm USING (profile_id)
      JOIN (SELECT DISTINCT profile_id FROM `bq-hgt.dwh.active_jobs`) j USING (profile_id)
      WHERE REGEXP_CONTAINS(LOWER(NORMALIZE(IFNULL(p.company_name, '') || IFNULL(p.profile_name, ''), NFKC)), r'daijob\s*agent')
      GROUP BY 1
    ),
    -- プラン（plan_name）の候補: 今の Daijob 契約期間に重なる SF 契約だけ（2026-11-04）
    --   プランは Daijob 側（下の plan_daijob）を正とし、SF 契約はそれと合うときに表記（例 DJ_ネットワーク）を借りるだけ
    --   代表契約（sf_contract_pick）は期間内の契約が無いと何年も前に終わった契約を選ぶため、プランには使わない
    --   SF の成立商談からは推測しない（DA 契約・RPO 成果報酬は SF に商談を作らない運用のため、商談の有無・内容で契約を判断できない）
    --   採用決定ごとの請求（ServiceName__c に「採用成功」）は契約のプランではないので除く
    --   契約: 開始日があり、開始日 ≤ Daijob の終了日 かつ 終了日 ≥ Daijob の開始の 30 日前（更新で間が空く分の猶予）
    plan_cands AS (
      SELECT c.company_id, 'sf_contract' AS src, k.ServiceName__c AS service, k.StartDate AS d
      FROM companies_now c JOIN sf_contracts_latest k USING (company_id)
      WHERE k.ServiceName__c IS NOT NULL AND NOT CONTAINS_SUBSTR(k.ServiceName__c, '採用成功')
        AND k.StartDate IS NOT NULL AND k.StartDate <= COALESCE(c.active_to, DATE '9999-12-31')
        AND (k.end_date IS NULL OR k.end_date >= DATE_SUB(c.active_from, INTERVAL 30 DAY))
    ),
    -- Daijob 側から見たサービスと課金（2026-11-04。プランの正）。SF 契約はこれと合うものだけを使う
    --   サービス: DA → RPO（どちらも企業種別マスター。無い企業は企業名・プロファイル名 / rpo_contract）→ 掲載サイトに WA → DJ英/DJ日
    --   課金: 企業種別マスターの契約種別（採用成功報酬型 = 成果報酬 / 広告掲載型 = 前金。無い企業は company_profiles.contract_type、それも無ければ問わない）
    plan_daijob AS (
      SELECT c.company_id,
             CASE
               WHEN c.is_da_name OR COALESCE(ctm.m_type, ci.company_type) = 'DA' THEN 'DA'
               WHEN COALESCE(ctm.m_type, ci.company_type) = 'RPO' THEN 'RPO'
               WHEN CONCAT(',', UPPER(IFNULL(c.publishing_sites, '')), ',') LIKE '%,WA,%' THEN 'WA'
               WHEN UPPER(IFNULL(c.publishing_sites, '')) LIKE '%DJ%' THEN 'DJ'
             END AS family,
             -- 課金は企業種別マスターの契約種別（無ければプロファイルの contract_type）。2026-11-30
             CASE COALESCE(IF(ctm.contract_type_unified IN ('採用成功報酬型', '広告掲載型'), ctm.contract_type_unified, NULL), ci.dj_contract_type) WHEN '採用成功報酬型' THEN TRUE WHEN '広告掲載型' THEN FALSE END AS is_success
      FROM companies_now c LEFT JOIN company_info ci USING (company_id) LEFT JOIN ctm USING (company_id)
    ),
    plan_pick AS (
      SELECT pd.company_id, pd.family, pd.is_success, p.src, p.service
      FROM plan_daijob pd
      LEFT JOIN plan_cands p
        ON p.company_id = pd.company_id
       AND (pd.family IS NULL OR CASE pd.family
              WHEN 'DA'  THEN REGEXP_CONTAINS(UPPER(p.service), r'^(人材紹介|DA)')
              WHEN 'RPO' THEN STARTS_WITH(UPPER(p.service), 'RPO')
              WHEN 'WA'  THEN STARTS_WITH(UPPER(p.service), 'WA')
              WHEN 'DJ'  THEN STARTS_WITH(UPPER(p.service), 'DJ')
            END)
       AND (pd.family = 'DA' OR pd.is_success IS NULL OR CONTAINS_SUBSTR(p.service, '成果報酬') = pd.is_success)
      QUALIFY ROW_NUMBER() OVER (PARTITION BY pd.company_id ORDER BY p.d DESC NULLS LAST, IF(p.src = 'sf_contract', 0, 1), p.service) = 1
    ),
    sf_acc AS (
      SELECT Id, Name, OwnerId, industry0413__c, notice_check_company__c
      FROM `bq-hgt.dwh.sf_accounts`
      WHERE IFNULL(IsDeleted, FALSE) = FALSE
      QUALIFY ROW_NUMBER() OVER (PARTITION BY Id ORDER BY LastModifiedDate DESC) = 1
    ),
    -- Salesforce 側の業種を alias で正規化（NFKC・小文字・空白除去で突合）
    sf_acc_ind AS (
      SELECT a.*,
             CASE WHEN IFNULL(al.is_ignored, FALSE) THEN NULL
                  ELSE COALESCE(al.dj_industry, NULLIF(TRIM(a.industry0413__c), '')) END AS sf_industry_norm
      FROM sf_acc a
      LEFT JOIN `bq-hgt.dwh.cms_dim_industry_alias` al
        ON REGEXP_REPLACE(LOWER(NORMALIZE(IFNULL(a.industry0413__c, ''), NFKC)), r'\s+', '') = REGEXP_REPLACE(LOWER(NORMALIZE(al.sf_value, NFKC)), r'\s+', '')
    ),
    sf_users_latest AS (
      SELECT Id, Name, LOWER(Email) AS email, Position__c, IsActive
      FROM `bq-hgt.dwh.sf_users`
      QUALIFY ROW_NUMBER() OVER (PARTITION BY Id ORDER BY recorded_on DESC, LastModifiedDate DESC) = 1
    ),
    active_companies_latest AS (
      -- sales_staff はローマ字「姓 名」（例: Tanabe Mami）。社内メールの規則「名の頭文字-姓@daijob.com」でメールを導出し、
      -- 「担当=自分」（ログインメールとの一致）に使う。姓だけの値はメール NULL
      SELECT company_id, sales_staff,
             IF(ARRAY_LENGTH(name_parts) >= 2,
                SUBSTR(name_parts[OFFSET(1)], 1, 1) || '-' || name_parts[OFFSET(0)] || '@daijob.com', NULL) AS sales_staff_email
      FROM (
        SELECT company_id, NULLIF(TRIM(sales_staff), '') AS sales_staff,
               SPLIT(REGEXP_REPLACE(LOWER(TRIM(IFNULL(sales_staff, ''))), r'\s+', ' '), ' ') AS name_parts
        FROM `bq-hgt.dwh.active_companies`
        QUALIFY ROW_NUMBER() OVER (PARTITION BY company_id ORDER BY recorded_on DESC NULLS LAST) = 1
      )
    )
    SELECT c.company_id,
           COALESCE(ci.company_name, c.internal_name) AS company_name,
           c.internal_name,
           ci.profile_ids,
           IFNULL(ci.profile_count, 0) AS profile_count,
           -- 企業種別（2026-11-30〜 企業種別マスター基準: ctm.m_type。マスター・働くDB の契約に無い企業だけプロファイルの旧ロジック ci.company_type）。
           --   DA = 企業名に DaijobAGENT、またはマスターが Daijob Agent。
           --   NW（Network 契約。たまにある特殊な契約）= 直接（種別が決まらない企業を含む）で企業名に DaijobAgent を含まず、求人枠 0 かつ掲載 0、スカウト枠 0 かつ当月送信 0（2026-10-23）。NW はボードに出さない（Worker 側で除外）
           CASE
             WHEN c.is_da_name OR COALESCE(ctm.m_type, ci.company_type) = 'DA' THEN 'DA'
             WHEN COALESCE(ctm.m_type, ci.company_type, '直接') = '直接'
                  AND IFNULL(COALESCE(c.company_job_limit, ci.job_limit_profiles, la.job_limit), 0) = 0 AND IFNULL(aj.n, 0) = 0
                  AND IFNULL(COALESCE(c.company_scout_limit, ci.scout_limit_profiles, la.scout_limit), 0) = 0 AND scur.company_id IS NULL THEN 'NW'
             ELSE COALESCE(ctm.m_type, ci.company_type, '不明')
           END AS company_type,
           -- 旧ロジックの企業種別（プロファイルの company_type / rpo_contract / 企業名）。マスターとの差の確認用（画面には出さない）
           CASE WHEN c.is_da_name OR ci.company_type = 'DA' THEN 'DA' ELSE COALESCE(ci.company_type, '不明') END AS company_type_profiles,
           ci.dj_contract_type,
           -- 契約種別（広告掲載型 / 採用成功報酬型 / 社内 / 不明）・契約プラン（広告掲載型 / 成果報酬（導入金あり）/ 成果報酬（導入金なし）/ 社内 / 不明）・サービス。企業種別マスター基準
           COALESCE(ctm.contract_type_unified, ci.dj_contract_type, '不明') AS contract_type_unified,
           COALESCE(ctm.contract_plan_unified, IF(ci.dj_contract_type = '広告掲載型', '広告掲載型', NULL), '不明') AS contract_plan_unified,
           ctm.htdb_service,
           COALESCE(ctm.src, IF(ci.dj_contract_type IS NOT NULL OR ci.company_type IS NOT NULL, 'company_profiles', 'none')) AS contract_source,
           ctm.ref_date AS contract_source_date,
           ctm.htdb_application_code AS contract_application_code,
           c.active_from, c.active_to, c.contract_from, c.contract_to,
           c.is_contracted_now, c.contract_state,
           IF(c.active_to IS NULL, NULL, DATE_DIFF(c.active_to, run_date, DAY)) AS days_to_contract_end,
           DATE_DIFF(run_date, c.active_from, DAY) AS days_since_contract_start,
           IF(c.active_to IS NULL, NULL, DATE_DIFF(c.active_to, c.active_from, DAY) + 1) AS contract_days_total,
           -- 枠数: companies の企業単位の値（契約値）を優先。NULL のときだけプロファイル単位の MAX（company_profiles → company_profiles_all）で補う（2026-10-23）
           -- 枠数: どこにも値が無ければ 0（未設定 = 枠なし。2026-10-23）
           COALESCE(c.company_scout_limit, ci.scout_limit_profiles, la.scout_limit, 0) AS scout_limit,
           COALESCE(c.company_job_limit, ci.job_limit_profiles, la.job_limit, 0) AS job_posting_limit,
           scout_limit_period AS scout_limit_period_default,
           COALESCE(ci.dj_industry, a.sf_industry_norm, '(未設定)') AS industry,
           CASE WHEN ci.dj_industry IS NOT NULL THEN 'company_profiles' WHEN a.sf_industry_norm IS NOT NULL THEN 'sf_accounts' ELSE 'none' END AS industry_source,
           ci.dj_industry,
           a.industry0413__c AS sf_industry_raw,
           a.sf_industry_norm,
           IF(sc.Id IS NULL, 'unlinked', 'linked') AS sf_link_status,
           sc.AccountId AS sf_account_id,
           a.Name AS sf_account_name,
           sc.Id AS sf_contract_id, sc.Status AS sf_contract_status, sc.ContractKind__c AS sf_contract_kind,
           sc.StartDate AS sf_contract_start, sc.end_date AS sf_contract_end, sc.ContractTerm AS sf_contract_term_months,
           -- プラン: Daijob 側（種別・掲載サイト・契約種別）が正。今の契約期間の SF 契約で Daijob 側と合うものがあればその表記、無ければ Daijob 側から同じ表記で作る → dj_contract_type（2026-11-04）
           COALESCE(pp.service,
                    CASE pp.family
                      WHEN 'DA'  THEN '人材紹介'
                      WHEN 'RPO' THEN 'RPO' || IF(pp.is_success, '_成果報酬', '')
                      WHEN 'WA'  THEN 'WA'  || IF(pp.is_success, '_成果報酬', '')
                      WHEN 'DJ'  THEN 'DJ'  || IF(pp.is_success, '_成果報酬', '')
                    END,
                    ci.dj_contract_type) AS plan_name,
           CASE WHEN pp.service IS NOT NULL THEN pp.src WHEN pp.family IS NOT NULL THEN 'daijob'
                WHEN ci.dj_contract_type IS NOT NULL THEN 'company_profiles' ELSE 'none' END AS plan_source,
           IFNULL(s1.sf_active_contract, FALSE) AS sf_active_contract,
           IFNULL(s2.sf_live_won_opp, FALSE) AS sf_live_won_opp,
           s2.sf_last_won_close_date,
           IFNULL(da.da_active_profile, FALSE) AS da_active_profile,
           CAST(c.is_contracted_now AS INT64) + CAST(IFNULL(s1.sf_active_contract, FALSE) AS INT64)
             + CAST(IFNULL(s2.sf_live_won_opp, FALSE) AS INT64) + CAST(IFNULL(da.da_active_profile, FALSE) AS INT64) AS contracted_signal_count,
           IFNULL(a.notice_check_company__c, FALSE) AS sf_notice_check,
           ua.Name AS sf_account_owner_name, ua.email AS sf_account_owner_email, ua.Position__c AS sf_account_owner_position, ua.IsActive AS sf_account_owner_active,
           uc.Name AS sf_contract_owner_name, uc.email AS sf_contract_owner_email, uc.Position__c AS sf_contract_owner_position, uc.IsActive AS sf_contract_owner_active,
           ac.sales_staff,
           -- DA（企業名に DaijobAGENT）は担当を 'DA' に固定（メールは無し）
           IF(c.is_da_name OR COALESCE(ctm.m_type, ci.company_type) = 'DA', NULL, CASE owner_source WHEN 'sf_account_owner' THEN ua.email WHEN 'sf_contract_owner' THEN uc.email ELSE ac.sales_staff_email END) AS cs_owner_email_default,
           IF(c.is_da_name OR COALESCE(ctm.m_type, ci.company_type) = 'DA', 'DA', CASE owner_source WHEN 'sf_account_owner' THEN ua.Name WHEN 'sf_contract_owner' THEN uc.Name ELSE ac.sales_staff END) AS cs_owner_name_default,
           owner_source,
           IFNULL(aj.n, 0) AS active_jobs_now,
           IFNULL(su.scout_unused_json, '[]') AS scout_unused_json,
           IFNULL(ca.account_types, '') AS account_types,
           IFNULL(ca.accounts_json, '[]') AS accounts_json
    FROM companies_now c
    LEFT JOIN company_accounts ca USING (company_id)
    LEFT JOIN scout_unused su USING (company_id)
    LEFT JOIN company_info ci USING (company_id)
    LEFT JOIN ctm USING (company_id)
    LEFT JOIN limits_all la USING (company_id)
    LEFT JOIN active_jobs_company aj USING (company_id)
    LEFT JOIN scouts_cur scur USING (company_id)
    LEFT JOIN sf_contract_pick sc USING (company_id)
    LEFT JOIN sf_signal1 s1 USING (company_id)
    LEFT JOIN sf_signal2 s2 USING (company_id)
    LEFT JOIN da_signal da USING (company_id)
    LEFT JOIN plan_pick pp USING (company_id)
    LEFT JOIN sf_acc_ind a ON a.Id = sc.AccountId
    LEFT JOIN sf_users_latest ua ON ua.Id = a.OwnerId
    LEFT JOIN sf_users_latest uc ON uc.Id = sc.OwnerId
    LEFT JOIN active_companies_latest ac USING (company_id);

    -- 03. cms_company_master（全件差し替え） ------------------------------------------------------------
    CREATE OR REPLACE TABLE `bq-hgt.dwh.cms_company_master`
    CLUSTER BY company_id
    OPTIONS (description = '契約企業マネジメントシステム: 企業マスタ（契約期間・枠数・業種・プラン・Salesforce 3 シグナル・担当候補）。毎朝 07:45 JST に全件差し替え') AS
    SELECT *, run_date AS run_date, CURRENT_TIMESTAMP() AS refreshed_at FROM company_base;

    -- 04. cms_contract_snapshot_daily（当日分を入れ直す） -------------------------------------------------
    -- @prod-only-begin
    DELETE FROM `bq-hgt.dwh.cms_contract_snapshot_daily` WHERE recorded_on = run_date;
    INSERT INTO `bq-hgt.dwh.cms_contract_snapshot_daily`
      (recorded_on, company_id, internal_name, company_name, active_from, active_to, is_contracted, contract_state, scout_limit, job_posting_limit,
       company_type, industry, plan_name, sf_contract_id, sf_contract_status, sf_contract_end, sf_active_contract, sf_live_won_opp, da_active_profile,
       cs_owner_email_default, cs_owner_name_default, sales_staff, note)
    SELECT run_date, company_id, internal_name, company_name, active_from, active_to, is_contracted_now, contract_state, scout_limit, job_posting_limit,
           company_type, industry, plan_name, sf_contract_id, sf_contract_status, sf_contract_end, sf_active_contract, sf_live_won_opp, da_active_profile,
           cs_owner_email_default, cs_owner_name_default, sales_staff, NULL
    FROM company_base;
    -- @prod-only-end

    -- 05. scout_fact: scouts × scout_histories を 1 回で（初回の興味あり返信 = MIN(message_sent_at)） -----------
    CREATE TEMP TABLE scout_fact AS
    WITH first_interest AS (
      SELECT scout_id, MIN(message_sent_at) AS interested_at
      FROM `bq-hgt.dwh.scout_histories`
      WHERE from_status IN ('質問する', '開封のみ') AND to_status = '興味あり'
      GROUP BY 1
    )
    SELECT s.scout_id, s.member_id, pcm.company_id, s.profile_id, pcm.account_type,
           DATE(s.sent_at) AS sent_date, DATE_TRUNC(DATE(s.sent_at), MONTH) AS sent_month,
           IFNULL(s.is_auto_scout, FALSE) AS is_auto,
           DATE(fi.interested_at) AS interested_date, DATE_TRUNC(DATE(fi.interested_at), MONTH) AS interested_month,
           IF(s.application_status IS NULL OR TRIM(s.application_status) = '', '(未設定)', s.application_status) AS application_status
    FROM `bq-hgt.dwh.scouts` s
    JOIN pcm USING (profile_id)
    LEFT JOIN first_interest fi USING (scout_id)
    WHERE DATE(s.sent_at) BETWEEN fact_start AND data_date;

    -- 06a. jobs_latest / job_set / job_attr: jobs_all は 1 回だけ読む（2026-10-30。job_title は 2026-11-02 に job_attr へ）
    --   求人キー job_key = set_id（日英セット）、無ければ job_id。タイトルは日本語プロファイル側を優先、同じなら最新のスナップショット
    CREATE TEMP TABLE jobs_latest AS
    SELECT job_id, set_id, profile_id, position_name, recorded_on,
           -- 求人の条件（企業ページの「掲載した求人の条件」の円グラフ用。2026-11-02）
           japanese_level, english_level, occupation, work_location1_area, work_location1_country, work_location1_city, annual_income, annual_income_min,
           recruitment_updated_at   -- 求人の更新日（企業ページ「求人ごとの実績」の更新日の列。2026-11-30）
    FROM `bq-hgt.dwh.jobs_all`
    WHERE job_id IS NOT NULL
    QUALIFY ROW_NUMBER() OVER (PARTITION BY job_id ORDER BY recorded_on DESC NULLS LAST) = 1;

    CREATE TEMP TABLE job_set AS
    SELECT job_id, set_id, COALESCE(set_id, job_id) AS job_key FROM jobs_latest;

    -- job_attr: 求人キーごとのタイトルと条件（日本語レベル / 英語レベル / 職種 / 勤務地 / 年収帯）。日本語プロファイル側の行を優先し、同じなら最新のスナップショット（2026-11-02 に job_title から拡張）
    --   勤務地 = 国が 日本 なら都道府県（work_location1_city。無ければエリア → '日本'）、日本以外なら国名。年収帯 = 下限（annual_income_min、円）で 5 帯。
    --   「経験と能力に基づく」= 応相談、日本・円 以外の通貨 = 円以外、未入力 / (未選択) = 未設定
    CREATE TEMP TABLE job_attr AS
    WITH ranked AS (
      SELECT js.job_key, jl.*,
             ROW_NUMBER() OVER (PARTITION BY js.job_key ORDER BY IF(ps.language = '日', 0, 1), jl.recorded_on DESC) AS rn
      FROM jobs_latest jl
      JOIN job_set js USING (job_id)
      LEFT JOIN (SELECT profile_id, language FROM `bq-hgt.dwh.company_profiles_full` QUALIFY ROW_NUMBER() OVER (PARTITION BY profile_id ORDER BY recorded_on DESC NULLS LAST) = 1) ps USING (profile_id)
    ),
    titled AS (
      SELECT job_key,
             ARRAY_AGG(NULLIF(TRIM(position_name), '') IGNORE NULLS ORDER BY rn LIMIT 1)[SAFE_OFFSET(0)] AS job_title,
             -- 求人の更新日 = 求人キー（日英セット）の中で最も新しい recruitment_updated_at の日付
             DATE(MAX(recruitment_updated_at)) AS job_updated_on
      FROM ranked GROUP BY 1
    )
    SELECT r.job_key, t.job_title, t.job_updated_on,
           IF(NULLIF(TRIM(r.japanese_level), '') IS NULL OR r.japanese_level = '(未選択)', '未設定', TRIM(r.japanese_level)) AS job_japanese_level,
           IF(NULLIF(TRIM(r.english_level), '') IS NULL OR r.english_level = '(未選択)', '未設定', TRIM(r.english_level)) AS job_english_level,
           IFNULL(NULLIF(TRIM(r.occupation), ''), '未設定') AS job_occupation,
           CASE
             WHEN NULLIF(TRIM(r.work_location1_country), '') IS NULL THEN '未設定'
             WHEN r.work_location1_country = '日本' THEN COALESCE(NULLIF(TRIM(r.work_location1_city), ''), NULLIF(TRIM(r.work_location1_area), ''), '日本')
             ELSE TRIM(r.work_location1_country)
           END AS job_location,
           CASE
             WHEN NULLIF(TRIM(r.annual_income), '') IS NULL OR r.annual_income = '(未選択)' THEN '未設定'
             WHEN STARTS_WITH(r.annual_income, '経験と能力に基づく') THEN '応相談'
             WHEN NOT STARTS_WITH(r.annual_income, '日本・円') THEN '円以外'
             WHEN r.annual_income_min IS NULL OR r.annual_income_min <= 0 THEN '未設定'
             WHEN r.annual_income_min < 4000000 THEN '〜400万円'
             WHEN r.annual_income_min < 6000000 THEN '400〜600万円'
             WHEN r.annual_income_min < 8000000 THEN '600〜800万円'
             WHEN r.annual_income_min < 10000000 THEN '800〜1000万円'
             ELSE '1000万円〜'
           END AS job_salary_band
    FROM ranked r JOIN titled t USING (job_key)
    WHERE r.rn = 1;

    -- 06. app_fact: 応募（job_key = 応募した求人のキー。企業への直接応募は NULL） -------------------------------------------
    CREATE TEMP TABLE app_fact AS
    SELECT a.application_id, a.member_id, pcm.company_id, a.profile_id, pcm.account_type, a.job_id, COALESCE(js.job_key, a.job_id) AS job_key, a.application_type,
           DATE(a.applicated_at) AS app_date, DATE_TRUNC(DATE(a.applicated_at), MONTH) AS app_month,
           IF(a.status IS NULL OR TRIM(a.status) = '', '(未設定)', a.status) AS status
    FROM `bq-hgt.dwh.member_applications` a
    JOIN pcm USING (profile_id)
    LEFT JOIN job_set js ON js.job_id = a.job_id
    WHERE DATE(a.applicated_at) BETWEEN window_start AND data_date;

    -- 07. view_raw: 求人閲覧（生テーブルは 1 回だけ読む）→ view_day（企業 × 日）/ view_acct_day（企業 × アカウント種別 × 日） --------------
    CREATE TEMP TABLE view_raw AS
    SELECT pcm.company_id, pcm.account_type, v.view_id, v.member_id, DATE(v.viewed_at) AS view_date, v.job_id, COALESCE(js.job_key, v.job_id) AS job_key
    FROM `bq-hgt.dwh.member_job_detail_views` v
    JOIN pcm USING (profile_id)
    LEFT JOIN job_set js ON js.job_id = v.job_id
    WHERE DATE(v.viewed_at) BETWEEN window_start AND data_date;

    CREATE TEMP TABLE view_day AS
    SELECT company_id, view_date, COUNT(DISTINCT view_id) AS job_views, COUNT(DISTINCT member_id) AS job_view_members
    FROM view_raw GROUP BY 1, 2;

    CREATE TEMP TABLE view_acct_day AS
    SELECT company_id, account_type, view_date, COUNT(DISTINCT view_id) AS job_views, COUNT(DISTINCT member_id) AS job_view_members
    FROM view_raw GROUP BY 1, 2, 3;

    -- 08. job_month: 月末（当月は今日）時点の掲載求人数と新規掲載数（set_id で日英重複排除） ----------------------
    CREATE TEMP TABLE jph AS
    SELECT pcm.company_id, pcm.account_type, COALESCE(ja.job_key, j.job_id) AS job_key, j.job_publish_start_date AS s, j.job_publish_end_date AS e
    FROM `bq-hgt.dwh.job_publish_history` j
    JOIN pcm USING (profile_id)
    LEFT JOIN job_set ja USING (job_id)
    WHERE j.job_publish_start_date IS NOT NULL
      AND j.job_publish_start_date <= run_date
      AND (j.job_publish_end_date IS NULL OR j.job_publish_end_date >= window_start);

    CREATE TEMP TABLE job_month AS
    WITH months AS (
      SELECT m AS month, IF(m = cur_month, run_date, LAST_DAY(m)) AS as_of
      FROM UNNEST(GENERATE_DATE_ARRAY(window_start, cur_month, INTERVAL 1 MONTH)) AS m
    ),
    active_m AS (
      SELECT mo.month, x.company_id,
             COUNT(DISTINCT IF(x.s <= mo.as_of AND (x.e IS NULL OR x.e >= mo.as_of), x.job_key, NULL)) AS active_jobs_eom,
             -- 月内に 1 日でも掲載期間が重なった求人（スカウト未利用の登録画面の対象判定。2026-10-31）
             COUNT(DISTINCT IF(x.s <= mo.as_of AND (x.e IS NULL OR x.e >= mo.month), x.job_key, NULL)) AS jobs_in_month
      FROM jph x CROSS JOIN months mo
      GROUP BY 1, 2
    ),
    first_pub AS (SELECT company_id, job_key, MIN(s) AS first_start FROM jph GROUP BY 1, 2),
    new_m AS (
      SELECT company_id, DATE_TRUNC(first_start, MONTH) AS month, COUNT(*) AS new_jobs
      FROM first_pub WHERE first_start >= window_start GROUP BY 1, 2
    )
    SELECT COALESCE(a.month, n.month) AS month, COALESCE(a.company_id, n.company_id) AS company_id,
           IFNULL(a.active_jobs_eom, 0) AS active_jobs_eom, IFNULL(a.jobs_in_month, 0) AS jobs_in_month, IFNULL(n.new_jobs, 0) AS new_jobs
    FROM active_m a FULL OUTER JOIN new_m n USING (month, company_id);

    -- 同じ集計をアカウント種別ごとに（企業ページの種別切替用。2026-10-30）
    CREATE TEMP TABLE job_month_acct AS
    WITH months AS (
      SELECT m AS month, IF(m = cur_month, run_date, LAST_DAY(m)) AS as_of
      FROM UNNEST(GENERATE_DATE_ARRAY(window_start, cur_month, INTERVAL 1 MONTH)) AS m
    ),
    active_m AS (
      SELECT mo.month, x.company_id, x.account_type,
             COUNT(DISTINCT IF(x.s <= mo.as_of AND (x.e IS NULL OR x.e >= mo.as_of), x.job_key, NULL)) AS active_jobs_eom,
             COUNT(DISTINCT IF(x.s <= mo.as_of AND (x.e IS NULL OR x.e >= mo.month), x.job_key, NULL)) AS jobs_in_month
      FROM jph x CROSS JOIN months mo
      GROUP BY 1, 2, 3
    ),
    first_pub AS (SELECT company_id, account_type, job_key, MIN(s) AS first_start FROM jph GROUP BY 1, 2, 3),
    new_m AS (
      SELECT company_id, account_type, DATE_TRUNC(first_start, MONTH) AS month, COUNT(*) AS new_jobs
      FROM first_pub WHERE first_start >= window_start GROUP BY 1, 2, 3
    )
    SELECT COALESCE(a.month, n.month) AS month, COALESCE(a.company_id, n.company_id) AS company_id, COALESCE(a.account_type, n.account_type) AS account_type,
           IFNULL(a.active_jobs_eom, 0) AS active_jobs_eom, IFNULL(a.jobs_in_month, 0) AS jobs_in_month, IFNULL(n.new_jobs, 0) AS new_jobs
    FROM active_m a FULL OUTER JOIN new_m n USING (month, company_id, account_type);

    -- 08b. 窓（13 か月前〜今日）に掲載期間が重なる求人の数（set_id で日英重複排除）。企業ページの「掲載求人数（直近 13 か月）」用（2026-10-27）
    --   jobs_json: 窓に掛かる求人の一覧 [{a: アカウント種別, k: job_key, s: 掲載開始, e: 掲載終了（NULL = 掲載中）}]。企業ページが任意の期間・種別で重複排除して数える（2026-10-30）
    ALTER TABLE `bq-hgt.dwh.cms_company_master` ADD COLUMN IF NOT EXISTS jobs_window_distinct INT64;
    ALTER TABLE `bq-hgt.dwh.cms_company_master` ADD COLUMN IF NOT EXISTS jobs_json STRING;
    CREATE TEMP TABLE job_json AS
    SELECT company_id, COUNT(DISTINCT k) AS jobs_window_distinct,
           TO_JSON_STRING(ARRAY_AGG(STRUCT(a, k, s, e) ORDER BY s DESC, k LIMIT 3000)) AS jobs_json
    FROM (
      SELECT company_id, account_type AS a, job_key AS k, MIN(s) AS s, IF(LOGICAL_OR(e IS NULL), NULL, MAX(e)) AS e
      FROM jph GROUP BY 1, 2, 3
    )
    GROUP BY 1;
    UPDATE `bq-hgt.dwh.cms_company_master` m
    SET jobs_window_distinct = IFNULL(j.jobs_window_distinct, 0), jobs_json = IFNULL(j.jobs_json, '[]')
    FROM (SELECT cb.company_id, j.jobs_window_distinct, j.jobs_json FROM company_base cb LEFT JOIN job_json j USING (company_id)) j
    WHERE m.company_id = j.company_id;

    -- 08b2. job_hot: 求人キーごとのホットジョブ（上位表示）の最新の設定期間（2026-11-11）
    --   元: active_jobs_hotjob_history（migrate-active-jobs-extra が毎朝 05:35 に観測。キー (job_id, hotjob_to_date)。延長・再設定は別行、行は消えない）
    --   窓に掛かる行（期限が window_start 以降）のうち、求人キー（日英セットは 1 件）ごとに期限が最新の 1 行。
    --   開始日 = first_seen_on の前日（AWS に開始日の列が無い。前回の観測〜当日 05:35 の間に設定された）。記録開始日 2026-11-11 に既に設定済み（start_unknown）は開始日 NULL
    CREATE TEMP TABLE job_hot AS
    SELECT js.job_key,
           IF(h.start_unknown, NULL, DATE_SUB(h.first_seen_on, INTERVAL 1 DAY)) AS hotjob_from,
           DATE(h.hotjob_to_date) AS hotjob_to,
           h.last_seen_on AS hotjob_last_seen,
           h.start_unknown AS hotjob_start_unknown
    FROM `bq-hgt.dwh.active_jobs_hotjob_history` h
    JOIN job_set js USING (job_id)
    WHERE DATE(h.hotjob_to_date) >= window_start
    QUALIFY ROW_NUMBER() OVER (PARTITION BY js.job_key ORDER BY DATE(h.hotjob_to_date) DESC, h.first_seen_on DESC, h.last_seen_on DESC) = 1;

    -- 08c. cms_company_job_monthly: 企業 × アカウント種別 × 求人 × 月（タイトル・閲覧・応募・応募側の現ステータス）。企業ページの求人単位の表・求人フィルタ用（2026-10-30）
    --   job_key = set_id（日英セット）、無ければ job_id（文字列）。job_id の無い応募（企業への直接応募）は '(direct)'。閲覧か応募が 1 件以上ある月だけ
    CREATE OR REPLACE TABLE `bq-hgt.dwh.cms_company_job_monthly`
    PARTITION BY month CLUSTER BY company_id
    OPTIONS (description = '契約企業マネジメントシステム: 企業 × アカウント種別 × 求人（set_id で日英を 1 件、(direct) = 企業への直接応募）× 月の閲覧数・応募数・応募側の現ステータス別件数・求人タイトル。閲覧か応募がある月だけ。毎朝 07:45 JST に全件差し替え') AS
    WITH vw AS (
      SELECT company_id, account_type, CAST(job_key AS STRING) AS job_key, DATE_TRUNC(view_date, MONTH) AS month, COUNT(DISTINCT view_id) AS job_views
      FROM view_raw WHERE job_key IS NOT NULL GROUP BY 1, 2, 3, 4
    ),
    ap AS (
      SELECT company_id, account_type, IF(job_key IS NULL, '(direct)', CAST(job_key AS STRING)) AS job_key, app_month AS month,
             COUNT(*) AS applications, COUNTIF(status = '11.採用') AS hires_from_application,
             COUNTIF(status = '6.面接調整中') AS st06_interview_adjusting, COUNTIF(status = '7.1stインタビュー') AS st07_interview_1st,
             COUNTIF(status = '8.2ndインタビュー') AS st08_interview_2nd, COUNTIF(status = '9.3rdインタビュー') AS st09_interview_3rd,
             COUNTIF(status = '10.Finalインタビュー') AS st10_interview_final, COUNTIF(status = '11.採用') AS st11_hired
      FROM app_fact GROUP BY 1, 2, 3, 4
    ),
    pub AS (
      SELECT company_id, account_type, CAST(job_key AS STRING) AS job_key, MIN(s) AS publish_from, IF(LOGICAL_OR(e IS NULL), NULL, MAX(e)) AS publish_to
      FROM jph GROUP BY 1, 2, 3
    ),
    joined AS (
      SELECT month, company_id, account_type, job_key,
             IFNULL(vw.job_views, 0) AS job_views, IFNULL(ap.applications, 0) AS applications, IFNULL(ap.hires_from_application, 0) AS hires_from_application,
             IFNULL(ap.st06_interview_adjusting, 0) AS st06_interview_adjusting, IFNULL(ap.st07_interview_1st, 0) AS st07_interview_1st,
             IFNULL(ap.st08_interview_2nd, 0) AS st08_interview_2nd, IFNULL(ap.st09_interview_3rd, 0) AS st09_interview_3rd,
             IFNULL(ap.st10_interview_final, 0) AS st10_interview_final, IFNULL(ap.st11_hired, 0) AS st11_hired
      FROM vw FULL OUTER JOIN ap USING (company_id, account_type, job_key, month)
    )
    SELECT j.month, FORMAT_DATE('%Y-%m', j.month) AS month_ym, j.company_id, j.account_type, j.job_key,
           j.job_key = '(direct)' AS is_direct,
           IF(j.job_key = '(direct)', '企業への直接応募', IFNULL(jt.job_title, CONCAT('求人 ', j.job_key))) AS job_title,
           -- 求人の条件（(direct) は NULL。2026-11-02）
           jt.job_japanese_level, jt.job_english_level, jt.job_occupation, jt.job_location, jt.job_salary_band,
           -- 求人の更新日（jobs_all.recruitment_updated_at。(direct) は NULL）と、今日掲載中か（active_jobs にある求人キー）。2026-11-30
           jt.job_updated_on,
           (SAFE_CAST(j.job_key AS INT64) IN (SELECT DISTINCT COALESCE(set_id, job_id) FROM `bq-hgt.dwh.active_jobs`)) AS is_published_now,
           -- ホットジョブの最新の設定期間（(direct) と設定の無い求人は NULL。2026-11-11）
           jh.hotjob_from, jh.hotjob_to, jh.hotjob_last_seen, jh.hotjob_start_unknown,
           j.job_views, j.applications, j.hires_from_application,
           j.st06_interview_adjusting, j.st07_interview_1st, j.st08_interview_2nd, j.st09_interview_3rd, j.st10_interview_final, j.st11_hired,
           pub.publish_from, pub.publish_to,
           CURRENT_TIMESTAMP() AS refreshed_at
    FROM joined j
    LEFT JOIN job_attr jt ON jt.job_key = SAFE_CAST(j.job_key AS INT64)
    LEFT JOIN job_hot jh ON jh.job_key = SAFE_CAST(j.job_key AS INT64)
    LEFT JOIN pub ON pub.company_id = j.company_id AND pub.account_type = j.account_type AND pub.job_key = j.job_key;

    -- 09. hire_fact: 11.採用 を会員 × 企業で重複排除（応募経路・スカウト経路） ----------------------------------
    CREATE TEMP TABLE hire_fact AS
    SELECT member_id, company_id,
           MIN(origin_date) AS origin_date, DATE_TRUNC(MIN(origin_date), MONTH) AS origin_month,
           LOGICAL_OR(path = 'application') AS via_application, LOGICAL_OR(path = 'scout') AS via_scout
    FROM (
      SELECT member_id, company_id, 'application' AS path, app_date AS origin_date FROM app_fact WHERE status = '11.採用'
      UNION ALL
      SELECT member_id, company_id, 'scout', COALESCE(interested_date, sent_date) FROM scout_fact WHERE application_status = '11.採用'
    )
    WHERE member_id IS NOT NULL
    GROUP BY member_id, company_id;

    -- 同じ重複排除をアカウント種別ごとに（同じ会員が 2 つの種別で採用になれば両方に 1 ずつ立つ。全体の hires は 1 のまま。2026-10-30）
    CREATE TEMP TABLE hire_fact_acct AS
    SELECT member_id, company_id, account_type,
           MIN(origin_date) AS origin_date, DATE_TRUNC(MIN(origin_date), MONTH) AS origin_month,
           LOGICAL_OR(path = 'application') AS via_application, LOGICAL_OR(path = 'scout') AS via_scout
    FROM (
      SELECT member_id, company_id, account_type, 'application' AS path, app_date AS origin_date FROM app_fact WHERE status = '11.採用'
      UNION ALL
      SELECT member_id, company_id, account_type, 'scout', COALESCE(interested_date, sent_date) FROM scout_fact WHERE application_status = '11.採用'
    )
    WHERE member_id IS NOT NULL
    GROUP BY member_id, company_id, account_type;

    -- 10. GA4 ログイン（直近 N 日を取り直し）→ cms_company_login -------------------------------------------------
    --   確定表 events_YYYYMMDD は翌朝 09〜10 時台に作られ 07:45 の実行では前日分が無いので、前日分は速報表 events_intraday_YYYYMMDD からも読む
    --   （確定表ができると GA4 がその日の速報表を消す）。同じ (日, 企業) は確定表を優先。速報値は 3 日以内の取り直しで確定値に置き換わる（2026-10-27）
    --   直接・紹介・派遣の企業では、社内メンバー（company_users.email が @daijob.com）のログインは数えない（2026-10-31）。CS が自分のアカウントで
    --   企業の画面に入ると企業の最終ログインが更新されてしまうため。get_ID の GA4 user_id = company_users.id（旧 CT で company_id の不一致 0 を確認）
    --   なので、アカウントの所属企業（company_users.company_id）の企業種別（company_base.company_type）で絞る。
    --   DA / RPO（社内のコンサルタントが運営する企業。NW・不明も）は社内メンバーのログインも数える。
    --   user_id が無いイベント・company_users に無い user_id（削除済みアカウント）は判定できないので数える。
    --   取り込み時のマスク値 staging+company_<ID>@daijob.com は実在の社内アカウントではないので社内扱いにしない
    CREATE TEMP TABLE internal_ct_users AS
    SELECT DISTINCT CAST(cu.id AS STRING) AS user_id
    FROM `bq-hgt.dwh.company_users` cu
    JOIN company_base cb ON cb.company_id = cu.company_id
    WHERE cu.id IS NOT NULL AND LOWER(cu.email) LIKE '%@daijob.com' AND NOT STARTS_WITH(LOWER(cu.email), 'staging+')
      AND cb.company_type IN ('直接', '紹介', '派遣');

    -- @prod-only-begin
    DELETE FROM `bq-hgt.dwh.cms_company_login_daily` WHERE login_date >= DATE_SUB(run_date, INTERVAL login_backfill_days DAY);
    FOR ds IN (SELECT d FROM UNNEST(ga4_datasets) AS d) DO
      EXECUTE IMMEDIATE FORMAT("""
        SELECT COUNT(*) FROM `bq-hgt.%s.INFORMATION_SCHEMA.TABLES` WHERE table_name LIKE 'events_intraday_%%'
      """, ds.d) INTO n_intraday;
      EXECUTE IMMEDIATE FORMAT("""
        INSERT INTO `bq-hgt.dwh.cms_company_login_daily` (login_date, company_id, login_events, last_event_ts, source_dataset, loaded_at)
        SELECT login_date, company_id, login_events, last_event_ts, source_dataset, loaded_at
        FROM (
          SELECT DATE(TIMESTAMP_MICROS(event_timestamp), 'Asia/Tokyo') AS login_date,
                 COALESCE((SELECT ep.value.int_value FROM UNNEST(event_params) ep WHERE ep.key = 'company_id'),
                          SAFE_CAST((SELECT ep.value.string_value FROM UNNEST(event_params) ep WHERE ep.key = 'company_id') AS INT64)) AS company_id,
                 COUNT(*) AS login_events,
                 MAX(TIMESTAMP_MICROS(event_timestamp)) AS last_event_ts,
                 '%s' AS source_dataset, CURRENT_TIMESTAMP() AS loaded_at, 1 AS prio
          FROM `bq-hgt.%s.events_*`
          WHERE _TABLE_SUFFIX BETWEEN '%s' AND '%s'
            AND event_name = 'get_ID'
            AND (user_id IS NULL OR user_id NOT IN (SELECT user_id FROM internal_ct_users))
          GROUP BY 1, 2
          HAVING company_id IS NOT NULL
          %s
        )
        QUALIFY ROW_NUMBER() OVER (PARTITION BY login_date, company_id ORDER BY prio) = 1
      """, ds.d, ds.d, FORMAT_DATE('%Y%m%d', DATE_SUB(run_date, INTERVAL login_backfill_days DAY)), FORMAT_DATE('%Y%m%d', run_date),
        IF(n_intraday > 0, FORMAT("""
          UNION ALL
          -- 速報表（前日まで。当日分の途中データは入れない）
          SELECT DATE(TIMESTAMP_MICROS(event_timestamp), 'Asia/Tokyo') AS login_date,
                 COALESCE((SELECT ep.value.int_value FROM UNNEST(event_params) ep WHERE ep.key = 'company_id'),
                          SAFE_CAST((SELECT ep.value.string_value FROM UNNEST(event_params) ep WHERE ep.key = 'company_id') AS INT64)) AS company_id,
                 COUNT(*) AS login_events,
                 MAX(TIMESTAMP_MICROS(event_timestamp)) AS last_event_ts,
                 '%s' AS source_dataset, CURRENT_TIMESTAMP() AS loaded_at, 2 AS prio
          FROM `bq-hgt.%s.events_intraday_*`
          WHERE _TABLE_SUFFIX BETWEEN '%s' AND '%s'
            AND event_name = 'get_ID'
            AND (user_id IS NULL OR user_id NOT IN (SELECT user_id FROM internal_ct_users))
          GROUP BY 1, 2
          HAVING company_id IS NOT NULL
        """, ds.d, ds.d, FORMAT_DATE('%Y%m%d', DATE_SUB(run_date, INTERVAL login_backfill_days DAY)), FORMAT_DATE('%Y%m%d', data_date)), ''));
    END FOR;
    -- @prod-only-end

    CREATE OR REPLACE TABLE `bq-hgt.dwh.cms_company_login`
    OPTIONS (description = '契約企業マネジメントシステム: 企業ごとの CT ログイン要約（最終ログイン・MTD / 30 日 / 90 日のログイン日数）。データは 2026-05-15 以降') AS
    SELECT cb.company_id,
           MIN(l.login_date) AS first_seen_date,
           MAX(l.last_event_ts) AS last_login_at,
           MAX(l.login_date) AS last_login_date,
           DATE_DIFF(data_date, MAX(l.login_date), DAY) AS days_since_login,
           COUNT(DISTINCT IF(l.login_date >= cur_month, l.login_date, NULL)) AS login_days_mtd,
           COUNT(DISTINCT IF(l.login_date > DATE_SUB(data_date, INTERVAL 30 DAY), l.login_date, NULL)) AS login_days_30d,
           COUNT(DISTINCT IF(l.login_date > DATE_SUB(data_date, INTERVAL 90 DAY), l.login_date, NULL)) AS login_days_90d,
           SUM(IF(l.login_date > DATE_SUB(data_date, INTERVAL 30 DAY), l.login_events, 0)) AS login_events_30d,
           DATE '2026-05-15' AS data_available_from,
           (SELECT MAX(login_date) FROM `bq-hgt.dwh.cms_company_login_daily`) AS data_through_date,
           ARRAY_AGG(DISTINCT l.source_dataset IGNORE NULLS) AS sources,
           CURRENT_TIMESTAMP() AS refreshed_at
    FROM company_base cb
    LEFT JOIN `bq-hgt.dwh.cms_company_login_daily` l USING (company_id)
    GROUP BY cb.company_id;

    -- 11. cms_company_monthly（企業 × 月、13 か月 + 当月 MTD。account_type = '__ALL__' が企業全体、直接 / 紹介 / 派遣 の行はアカウント種別ごとの内訳） --------
    --   企業全体の行だけを読むクエリ（ボード・ベンチマーク）は WHERE account_type = '__ALL__' を付ける（2026-10-30）
    CREATE OR REPLACE TABLE `bq-hgt.dwh.cms_company_monthly`
    PARTITION BY month CLUSTER BY company_id
    OPTIONS (description = '契約企業マネジメントシステム: 企業 × 月の実績（掲載求人・スカウト・興味あり・応募・閲覧・採用・現ステータス別件数）。13 か月 + 当月 MTD。account_type = __ALL__ が企業全体、直接 / 紹介 / 派遣 はアカウント種別ごとの内訳。毎朝 07:45 JST に全件差し替え') AS
    WITH months AS (SELECT m AS month FROM UNNEST(GENERATE_DATE_ARRAY(window_start, cur_month, INTERVAL 1 MONTH)) AS m),
    grid AS (SELECT cb.company_id, mo.month FROM company_base cb CROSS JOIN months mo),
    contracted_m AS (
      SELECT g.company_id, g.month,
             LOGICAL_OR(cb.active_from <= LAST_DAY(g.month) AND COALESCE(cb.active_to, DATE '9999-12-31') >= g.month) AS by_companies,
             LOGICAL_OR(IFNULL(sn.is_contracted, FALSE)) AS by_snapshot
      FROM grid g
      JOIN company_base cb USING (company_id)
      LEFT JOIN `bq-hgt.dwh.cms_contract_snapshot_daily` sn
             ON sn.company_id = g.company_id AND sn.recorded_on BETWEEN g.month AND LAST_DAY(g.month)
      GROUP BY 1, 2
    ),
    -- 集計の軸: 企業全体（'__ALL__'）とアカウント種別。facts 側の account_type を UNNEST([account_type, '__ALL__']) で二重化し、1 回の GROUP BY で両方を出す
    sc_send AS (
      SELECT company_id, acct, sent_month AS month,
             COUNT(*) AS scout_sent, COUNTIF(NOT is_auto) AS scout_sent_manual, COUNTIF(is_auto) AS scout_sent_auto,
             COUNTIF(interested_date IS NOT NULL) AS interested_by_send_month,
             COUNTIF(interested_date IS NOT NULL AND NOT is_auto) AS interested_manual_by_send_month
      FROM scout_fact, UNNEST([account_type, '__ALL__']) AS acct WHERE sent_month >= window_start GROUP BY 1, 2, 3
    ),
    sc_reply AS (
      SELECT company_id, acct, interested_month AS month, COUNT(*) AS interested_by_reply_month,
             COUNTIF(application_status = '1.未対応') AS s01, COUNTIF(application_status = '2.連絡予定') AS s02,
             COUNTIF(application_status = '3.見送り予定') AS s03, COUNTIF(application_status = '4.連絡済み') AS s04,
             COUNTIF(application_status = '5.不採用') AS s05, COUNTIF(application_status = '6.面接調整中') AS s06,
             COUNTIF(application_status = '7.1stインタビュー') AS s07, COUNTIF(application_status = '8.2ndインタビュー') AS s08,
             COUNTIF(application_status = '9.3rdインタビュー') AS s09, COUNTIF(application_status = '10.Finalインタビュー') AS s10,
             COUNTIF(application_status = '11.採用') AS s11, COUNTIF(application_status = '12.辞退') AS s12
      FROM scout_fact, UNNEST([account_type, '__ALL__']) AS acct WHERE interested_month >= window_start GROUP BY 1, 2, 3
    ),
    -- 契約開始からの累計送信（企業全体のみ）
    sc_ctd AS (
      SELECT g.company_id, g.month, COUNT(sf.scout_id) AS scout_sent_contract_to_date
      FROM grid g
      JOIN company_base cb USING (company_id)
      LEFT JOIN scout_fact sf
        ON sf.company_id = g.company_id
       AND sf.sent_date BETWEEN cb.active_from AND LEAST(IF(g.month = cur_month, data_date, LAST_DAY(g.month)), COALESCE(cb.active_to, DATE '9999-12-31'))
      GROUP BY 1, 2
    ),
    ap AS (
      SELECT company_id, acct, app_month AS month, COUNT(*) AS applications,
             COUNTIF(application_type = '求人') AS applications_job, COUNTIF(application_type = '企業') AS applications_direct,
             COUNTIF(status = '1.未対応') AS a01, COUNTIF(status = '2.連絡予定') AS a02, COUNTIF(status = '3.見送り予定') AS a03,
             COUNTIF(status = '4.連絡済み') AS a04, COUNTIF(status = '5.不採用') AS a05, COUNTIF(status = '6.面接調整中') AS a06,
             COUNTIF(status = '7.1stインタビュー') AS a07, COUNTIF(status = '8.2ndインタビュー') AS a08, COUNTIF(status = '9.3rdインタビュー') AS a09,
             COUNTIF(status = '10.Finalインタビュー') AS a10, COUNTIF(status = '11.採用') AS a11, COUNTIF(status = '12.辞退') AS a12
      FROM app_fact, UNNEST([account_type, '__ALL__']) AS acct GROUP BY 1, 2, 3
    ),
    vw AS (
      SELECT company_id, '__ALL__' AS acct, DATE_TRUNC(view_date, MONTH) AS month, SUM(job_views) AS job_views, SUM(job_view_members) AS job_view_members FROM view_day GROUP BY 1, 2, 3
      UNION ALL
      SELECT company_id, account_type, DATE_TRUNC(view_date, MONTH), SUM(job_views), SUM(job_view_members) FROM view_acct_day GROUP BY 1, 2, 3
    ),
    hr AS (
      SELECT company_id, '__ALL__' AS acct, origin_month AS month, COUNT(*) AS hires, COUNTIF(via_application) AS hires_from_application, COUNTIF(via_scout) AS hires_from_scout
      FROM hire_fact WHERE origin_month >= window_start GROUP BY 1, 2, 3
      UNION ALL
      SELECT company_id, account_type, origin_month, COUNT(*), COUNTIF(via_application), COUNTIF(via_scout)
      FROM hire_fact_acct WHERE origin_month >= window_start GROUP BY 1, 2, 3
    ),
    jm AS (
      SELECT month, company_id, '__ALL__' AS acct, active_jobs_eom, jobs_in_month, new_jobs FROM job_month
      UNION ALL
      SELECT month, company_id, account_type, active_jobs_eom, jobs_in_month, new_jobs FROM job_month_acct
    ),
    lg AS (SELECT company_id, DATE_TRUNC(login_date, MONTH) AS month, COUNT(DISTINCT login_date) AS login_days FROM `bq-hgt.dwh.cms_company_login_daily` GROUP BY 1, 2),
    -- 行の軸: 企業 × 月 × ('__ALL__' + その企業のアカウント種別)
    accts AS (
      SELECT company_id, '__ALL__' AS acct FROM company_base
      UNION ALL
      SELECT DISTINCT cb.company_id, pcm.account_type FROM company_base cb JOIN pcm USING (company_id)
    ),
    grid_a AS (SELECT a.company_id, a.acct, mo.month FROM accts a CROSS JOIN months mo)
    SELECT g.month,
           FORMAT_DATE('%Y-%m', g.month) AS month_ym,
           g.month = cur_month AS is_current_month,
           IF(g.month = cur_month, run_date, LAST_DAY(g.month)) AS as_of_date,
           IF(g.month = cur_month, EXTRACT(DAY FROM data_date), EXTRACT(DAY FROM LAST_DAY(g.month))) AS data_days,
           g.company_id,
           g.acct AS account_type,
           IFNULL(cm.by_companies, FALSE) OR IFNULL(cm.by_snapshot, FALSE) AS is_contracted_in_month,
           CASE WHEN IFNULL(cm.by_snapshot, FALSE) THEN 'snapshot' WHEN IFNULL(cm.by_companies, FALSE) THEN 'companies' ELSE 'none' END AS contracted_source,
           cb.scout_limit, cb.job_posting_limit,
           IFNULL(jm.active_jobs_eom, 0) AS active_jobs_eom, IFNULL(jm.jobs_in_month, 0) AS jobs_in_month, IFNULL(jm.new_jobs, 0) AS new_jobs,
           IFNULL(ss.scout_sent, 0) AS scout_sent, IFNULL(ss.scout_sent_manual, 0) AS scout_sent_manual, IFNULL(ss.scout_sent_auto, 0) AS scout_sent_auto,
           IF(g.acct = '__ALL__', IFNULL(sc.scout_sent_contract_to_date, 0), 0) AS scout_sent_contract_to_date,
           IFNULL(ss.interested_by_send_month, 0) AS interested_by_send_month,
           IFNULL(sr.interested_by_reply_month, 0) AS interested_by_reply_month,
           IFNULL(ss.interested_manual_by_send_month, 0) AS interested_manual_by_send_month,
           SAFE_DIVIDE(ss.interested_by_send_month, ss.scout_sent) AS reply_rate,
           IFNULL(ap.applications, 0) AS applications, IFNULL(ap.applications_job, 0) AS applications_job, IFNULL(ap.applications_direct, 0) AS applications_direct,
           IFNULL(vw.job_views, 0) AS job_views, IFNULL(vw.job_view_members, 0) AS job_view_members,
           IFNULL(hr.hires, 0) AS hires, IFNULL(hr.hires_from_application, 0) AS hires_from_application, IFNULL(hr.hires_from_scout, 0) AS hires_from_scout,
           IFNULL(ap.a01, 0) + IFNULL(sr.s01, 0) AS st01_no_response,
           IFNULL(ap.a02, 0) + IFNULL(sr.s02, 0) AS st02_contact_planned,
           IFNULL(ap.a03, 0) + IFNULL(sr.s03, 0) AS st03_pass_planned,
           IFNULL(ap.a04, 0) + IFNULL(sr.s04, 0) AS st04_contacted,
           IFNULL(ap.a05, 0) + IFNULL(sr.s05, 0) AS st05_rejected,
           IFNULL(ap.a06, 0) + IFNULL(sr.s06, 0) AS st06_interview_adjusting,
           IFNULL(ap.a07, 0) + IFNULL(sr.s07, 0) AS st07_interview_1st,
           IFNULL(ap.a08, 0) + IFNULL(sr.s08, 0) AS st08_interview_2nd,
           IFNULL(ap.a09, 0) + IFNULL(sr.s09, 0) AS st09_interview_3rd,
           IFNULL(ap.a10, 0) + IFNULL(sr.s10, 0) AS st10_interview_final,
           IFNULL(ap.a11, 0) + IFNULL(sr.s11, 0) AS st11_hired,
           IFNULL(ap.a12, 0) + IFNULL(sr.s12, 0) AS st12_declined,
           IFNULL(ap.a06, 0) + IFNULL(ap.a07, 0) + IFNULL(ap.a08, 0) + IFNULL(ap.a09, 0) + IFNULL(ap.a10, 0)
             + IFNULL(sr.s06, 0) + IFNULL(sr.s07, 0) + IFNULL(sr.s08, 0) + IFNULL(sr.s09, 0) + IFNULL(sr.s10, 0) AS in_selection,
           IF(g.month < DATE '2026-05-01' OR g.acct != '__ALL__', NULL, IFNULL(lg.login_days, 0)) AS login_days,
           CURRENT_TIMESTAMP() AS refreshed_at
    FROM grid_a g
    JOIN company_base cb ON cb.company_id = g.company_id
    LEFT JOIN contracted_m cm ON cm.company_id = g.company_id AND cm.month = g.month
    LEFT JOIN jm ON jm.company_id = g.company_id AND jm.month = g.month AND jm.acct = g.acct
    LEFT JOIN sc_send ss ON ss.company_id = g.company_id AND ss.month = g.month AND ss.acct = g.acct
    LEFT JOIN sc_reply sr ON sr.company_id = g.company_id AND sr.month = g.month AND sr.acct = g.acct
    LEFT JOIN sc_ctd sc ON sc.company_id = g.company_id AND sc.month = g.month
    LEFT JOIN ap ON ap.company_id = g.company_id AND ap.month = g.month AND ap.acct = g.acct
    LEFT JOIN vw ON vw.company_id = g.company_id AND vw.month = g.month AND vw.acct = g.acct
    LEFT JOIN hr ON hr.company_id = g.company_id AND hr.month = g.month AND hr.acct = g.acct
    LEFT JOIN lg ON lg.company_id = g.company_id AND lg.month = g.month;

    -- 11b. cms_company_daily（企業 × アカウント種別 × 日。動きのあった日だけ）: 企業ページの 週別 / 日別 の期間集計と推移（2026-11-30） ------------
    --   cms_company_monthly と同じ fact・同じ数え方を日付の粒度で持つ（月で足し上げると monthly の同名列に一致する）。
    --   account_type = '__ALL__' が企業全体。スカウト送信 = 送信日、興味あり返信 = 初回返信日、応募 = 応募日、閲覧 = 閲覧日、
    --   採用 = 会員 × 企業で重複排除した採用の起点日（応募日 / 興味あり返信日）、st06〜st11 = その日に応募 / 興味あり返信した人の今のステータス別件数
    CREATE OR REPLACE TABLE `bq-hgt.dwh.cms_company_daily`
    PARTITION BY DATE_TRUNC(usage_date, MONTH) CLUSTER BY company_id
    OPTIONS (description = '契約企業マネジメントシステム: 企業 × アカウント種別（__ALL__ = 企業全体）× 日の実績（閲覧・応募・スカウト送信・興味あり返信・採用・応募 / 返信した人の現ステータス別件数）。動きのあった日だけ。13 か月 + 当月。企業ページの 週別 / 日別 用。毎朝 07:45 JST に全件差し替え') AS
    WITH sc_send AS (
      SELECT company_id, acct, sent_date AS d, COUNT(*) AS scout_sent
      FROM scout_fact, UNNEST([account_type, '__ALL__']) AS acct WHERE sent_date >= window_start GROUP BY 1, 2, 3
    ),
    sc_reply AS (
      SELECT company_id, acct, interested_date AS d, COUNT(*) AS interested_by_reply,
             COUNTIF(application_status = '6.面接調整中') AS s06, COUNTIF(application_status = '7.1stインタビュー') AS s07, COUNTIF(application_status = '8.2ndインタビュー') AS s08,
             COUNTIF(application_status = '9.3rdインタビュー') AS s09, COUNTIF(application_status = '10.Finalインタビュー') AS s10, COUNTIF(application_status = '11.採用') AS s11
      FROM scout_fact, UNNEST([account_type, '__ALL__']) AS acct WHERE interested_date >= window_start AND interested_date <= data_date GROUP BY 1, 2, 3
    ),
    ap AS (
      SELECT company_id, acct, app_date AS d, COUNT(*) AS applications,
             COUNTIF(status = '6.面接調整中') AS a06, COUNTIF(status = '7.1stインタビュー') AS a07, COUNTIF(status = '8.2ndインタビュー') AS a08,
             COUNTIF(status = '9.3rdインタビュー') AS a09, COUNTIF(status = '10.Finalインタビュー') AS a10, COUNTIF(status = '11.採用') AS a11
      FROM app_fact, UNNEST([account_type, '__ALL__']) AS acct GROUP BY 1, 2, 3
    ),
    vw AS (
      SELECT company_id, '__ALL__' AS acct, view_date AS d, job_views FROM view_day
      UNION ALL
      SELECT company_id, account_type, view_date, job_views FROM view_acct_day
    ),
    hr AS (
      SELECT company_id, '__ALL__' AS acct, origin_date AS d, COUNT(*) AS hires, COUNTIF(via_application) AS hires_from_application, COUNTIF(via_scout) AS hires_from_scout
      FROM hire_fact WHERE origin_date >= window_start AND origin_date <= data_date GROUP BY 1, 2, 3
      UNION ALL
      SELECT company_id, account_type, origin_date, COUNT(*), COUNTIF(via_application), COUNTIF(via_scout)
      FROM hire_fact_acct WHERE origin_date >= window_start AND origin_date <= data_date GROUP BY 1, 2, 3
    ),
    ks AS (
      SELECT company_id, acct, d FROM sc_send UNION DISTINCT SELECT company_id, acct, d FROM sc_reply UNION DISTINCT SELECT company_id, acct, d FROM ap
      UNION DISTINCT SELECT company_id, acct, d FROM vw UNION DISTINCT SELECT company_id, acct, d FROM hr
    )
    SELECT k.d AS usage_date, k.company_id, k.acct AS account_type,
           IFNULL(vw.job_views, 0) AS job_views, IFNULL(ap.applications, 0) AS applications,
           IFNULL(ss.scout_sent, 0) AS scout_sent, IFNULL(sr.interested_by_reply, 0) AS interested_by_reply,
           IFNULL(hr.hires, 0) AS hires, IFNULL(hr.hires_from_application, 0) AS hires_from_application, IFNULL(hr.hires_from_scout, 0) AS hires_from_scout,
           IFNULL(ap.a06, 0) + IFNULL(sr.s06, 0) AS st06_interview_adjusting, IFNULL(ap.a07, 0) + IFNULL(sr.s07, 0) AS st07_interview_1st,
           IFNULL(ap.a08, 0) + IFNULL(sr.s08, 0) AS st08_interview_2nd, IFNULL(ap.a09, 0) + IFNULL(sr.s09, 0) AS st09_interview_3rd,
           IFNULL(ap.a10, 0) + IFNULL(sr.s10, 0) AS st10_interview_final, IFNULL(ap.a11, 0) + IFNULL(sr.s11, 0) AS st11_hired,
           CURRENT_TIMESTAMP() AS refreshed_at
    FROM ks k
    JOIN company_base cb ON cb.company_id = k.company_id
    LEFT JOIN sc_send ss ON ss.company_id = k.company_id AND ss.acct = k.acct AND ss.d = k.d
    LEFT JOIN sc_reply sr ON sr.company_id = k.company_id AND sr.acct = k.acct AND sr.d = k.d
    LEFT JOIN ap ON ap.company_id = k.company_id AND ap.acct = k.acct AND ap.d = k.d
    LEFT JOIN vw ON vw.company_id = k.company_id AND vw.acct = k.acct AND vw.d = k.d
    LEFT JOIN hr ON hr.company_id = k.company_id AND hr.acct = k.acct AND hr.d = k.d
    WHERE k.d BETWEEN window_start AND data_date;

    -- 11c. cms_company_job_daily（企業 × アカウント種別 × 求人 × 日）: cms_company_job_monthly と同じ数え方の日付版（求人の表・求人フィルタの 週別 / 日別。2026-11-30） ----
    --   タイトル・条件・掲載期間・更新日は cms_company_job_monthly 側にある（Worker が同じ企業の行を job_key で結合する）
    CREATE OR REPLACE TABLE `bq-hgt.dwh.cms_company_job_daily`
    PARTITION BY DATE_TRUNC(usage_date, MONTH) CLUSTER BY company_id, job_key
    OPTIONS (description = '契約企業マネジメントシステム: 企業 × アカウント種別 × 求人（set_id で日英を 1 件、(direct) = 企業への直接応募）× 日の閲覧数・応募数・応募側の現ステータス別件数。閲覧か応募がある日だけ。企業ページの 週別 / 日別 用。毎朝 07:45 JST に全件差し替え') AS
    WITH vw AS (
      SELECT company_id, account_type, CAST(job_key AS STRING) AS job_key, view_date AS d, COUNT(DISTINCT view_id) AS job_views
      FROM view_raw WHERE job_key IS NOT NULL GROUP BY 1, 2, 3, 4
    ),
    ap AS (
      SELECT company_id, account_type, IF(job_key IS NULL, '(direct)', CAST(job_key AS STRING)) AS job_key, app_date AS d,
             COUNT(*) AS applications, COUNTIF(status = '11.採用') AS hires_from_application,
             COUNTIF(status = '6.面接調整中') AS st06_interview_adjusting, COUNTIF(status = '7.1stインタビュー') AS st07_interview_1st,
             COUNTIF(status = '8.2ndインタビュー') AS st08_interview_2nd, COUNTIF(status = '9.3rdインタビュー') AS st09_interview_3rd,
             COUNTIF(status = '10.Finalインタビュー') AS st10_interview_final, COUNTIF(status = '11.採用') AS st11_hired
      FROM app_fact GROUP BY 1, 2, 3, 4
    )
    SELECT d AS usage_date, company_id, account_type, job_key,
           IFNULL(vw.job_views, 0) AS job_views, IFNULL(ap.applications, 0) AS applications, IFNULL(ap.hires_from_application, 0) AS hires_from_application,
           IFNULL(ap.st06_interview_adjusting, 0) AS st06_interview_adjusting, IFNULL(ap.st07_interview_1st, 0) AS st07_interview_1st,
           IFNULL(ap.st08_interview_2nd, 0) AS st08_interview_2nd, IFNULL(ap.st09_interview_3rd, 0) AS st09_interview_3rd,
           IFNULL(ap.st10_interview_final, 0) AS st10_interview_final, IFNULL(ap.st11_hired, 0) AS st11_hired,
           CURRENT_TIMESTAMP() AS refreshed_at
    FROM vw FULL OUTER JOIN ap USING (company_id, account_type, job_key, d);

    -- 12. cms_company_daily_usage（企業 × 日、前月 + 当月。累積列でペース曲線） -------------------------------------
    CREATE OR REPLACE TABLE `bq-hgt.dwh.cms_company_daily_usage`
    PARTITION BY usage_date CLUSTER BY company_id
    OPTIONS (description = '契約企業マネジメントシステム: 企業 × 日（前月 + 当月）のスカウト・応募・興味あり・閲覧と月内累積。ペース曲線用') AS
    WITH days AS (SELECT d AS usage_date FROM UNNEST(GENERATE_DATE_ARRAY(prev_month, data_date)) AS d),
    base AS (SELECT company_id, scout_limit FROM company_base WHERE contract_state IN ('active', 'ending_30d', 'ended_recent', 'upcoming')),
    grid AS (SELECT b.company_id, d.usage_date, DATE_TRUNC(d.usage_date, MONTH) AS month FROM base b CROSS JOIN days d),
    sc AS (SELECT company_id, sent_date AS usage_date, COUNT(*) AS scout_sent, COUNTIF(NOT is_auto) AS scout_sent_manual FROM scout_fact WHERE sent_date >= prev_month GROUP BY 1, 2),
    ir AS (SELECT company_id, interested_date AS usage_date, COUNT(*) AS interested FROM scout_fact WHERE interested_date >= prev_month GROUP BY 1, 2),
    ap AS (SELECT company_id, app_date AS usage_date, COUNT(*) AS applications FROM app_fact WHERE app_date >= prev_month GROUP BY 1, 2),
    aj AS (
      SELECT pcm.company_id, d.usage_date, COUNT(DISTINCT COALESCE(ja.job_key, j.job_id)) AS active_jobs
      FROM `bq-hgt.dwh.job_publish_history` j
      JOIN pcm USING (profile_id)
      LEFT JOIN job_set ja USING (job_id)
      JOIN days d ON j.job_publish_start_date <= d.usage_date AND (j.job_publish_end_date IS NULL OR j.job_publish_end_date >= d.usage_date)
      WHERE j.job_publish_start_date IS NOT NULL AND (j.job_publish_end_date IS NULL OR j.job_publish_end_date >= prev_month)
      GROUP BY 1, 2
    ),
    lg AS (SELECT company_id, login_date AS usage_date, SUM(login_events) AS login_events FROM `bq-hgt.dwh.cms_company_login_daily` WHERE login_date >= prev_month GROUP BY 1, 2)
    SELECT g.usage_date, g.month, EXTRACT(DAY FROM g.usage_date) AS day_of_month, g.company_id,
           IFNULL(sc.scout_sent, 0) AS scout_sent,
           SUM(IFNULL(sc.scout_sent, 0)) OVER w AS scout_sent_cum,
           SUM(IFNULL(sc.scout_sent_manual, 0)) OVER w AS scout_sent_manual_cum,
           IFNULL(ap.applications, 0) AS applications, SUM(IFNULL(ap.applications, 0)) OVER w AS applications_cum,
           IFNULL(ir.interested, 0) AS interested, SUM(IFNULL(ir.interested, 0)) OVER w AS interested_cum,
           IFNULL(vd.job_views, 0) AS job_views, SUM(IFNULL(vd.job_views, 0)) OVER w AS job_views_cum,
           IFNULL(aj.active_jobs, 0) AS active_jobs,
           IFNULL(lg.login_events, 0) AS login_events,
           b.scout_limit,
           CURRENT_TIMESTAMP() AS refreshed_at
    FROM grid g
    JOIN base b USING (company_id)
    LEFT JOIN sc USING (company_id, usage_date)
    LEFT JOIN ir USING (company_id, usage_date)
    LEFT JOIN ap USING (company_id, usage_date)
    LEFT JOIN aj USING (company_id, usage_date)
    LEFT JOIN lg USING (company_id, usage_date)
    LEFT JOIN view_day vd ON vd.company_id = g.company_id AND vd.view_date = g.usage_date
    WINDOW w AS (PARTITION BY g.company_id, g.month ORDER BY g.usage_date);

    -- 13. コホート（現ステータス）と日次スナップショット ---------------------------------------------------------
    CREATE OR REPLACE TABLE `bq-hgt.dwh.cms_scout_cohort_status`
    CLUSTER BY company_id
    OPTIONS (description = '契約企業マネジメントシステム: 興味あり返信月（初回返信）× 現在の選考ステータス × 件数（スカウト経路）') AS
    SELECT company_id, interested_month AS cohort_month, application_status,
           COUNT(DISTINCT scout_id) AS scouts, COUNT(DISTINCT member_id) AS members, CURRENT_TIMESTAMP() AS refreshed_at
    FROM scout_fact WHERE interested_month >= window_start
    GROUP BY 1, 2, 3;

    CREATE OR REPLACE TABLE `bq-hgt.dwh.cms_application_cohort_status`
    CLUSTER BY company_id
    OPTIONS (description = '契約企業マネジメントシステム: 応募月 × 現在の選考ステータス × 件数（応募経路）') AS
    SELECT company_id, app_month AS cohort_month, status,
           COUNT(DISTINCT application_id) AS applications, COUNT(DISTINCT member_id) AS members, CURRENT_TIMESTAMP() AS refreshed_at
    FROM app_fact
    GROUP BY 1, 2, 3;

    -- @prod-only-begin
    DELETE FROM `bq-hgt.dwh.cms_status_snapshot_daily` WHERE recorded_on = run_date;
    INSERT INTO `bq-hgt.dwh.cms_status_snapshot_daily` (recorded_on, source, company_id, cohort_month, status, cnt)
    SELECT run_date, 'scout', company_id, cohort_month, application_status, scouts FROM `bq-hgt.dwh.cms_scout_cohort_status`
    UNION ALL
    SELECT run_date, 'application', company_id, cohort_month, status, applications FROM `bq-hgt.dwh.cms_application_cohort_status`;
    -- @prod-only-end

    -- 14. スカウト対象の会員属性（企業 × 送信月 × 属性種別 × 値） ------------------------------------------------
    --   語学・年収帯・年代・職種 12 区分はビュー member_profile_latest を流用（導出ロジックの唯一の定義場所）
    --   attr_long（対象 1 件 × 属性 1 値、日付つき）を 1 回作り、月次（cms_scout_member_attributes_monthly）と日次（cms_member_attributes_daily。2026-11-30）の両方を集計する
    CREATE TEMP TABLE attr_long AS
    WITH latest_raw AS (
      SELECT member_id, member_category, country_of_residence, experienced_occupation, desired_occupation, desired_annual_income_yen
      FROM `bq-hgt.dwh.member_details`
      QUALIFY ROW_NUMBER() OVER (PARTITION BY member_id ORDER BY recorded_on DESC NULLS LAST) = 1
    ),
    -- 対象: スカウト（送信月）・求人閲覧（閲覧月。2026-10-27 追加）・応募（応募月。2026-10-30 追加）。account_type はアカウント種別（企業ページの切替用）
    subj AS (
      SELECT 'scout' AS kind, sf.company_id, sf.account_type, sf.sent_date AS subj_date, CAST(sf.scout_id AS STRING) AS subj_id, sf.member_id, sf.interested_date IS NOT NULL AS interested, CAST(NULL AS STRING) AS job_key
      FROM scout_fact sf
      WHERE sf.sent_month >= window_start
      UNION ALL
      SELECT 'view', v.company_id, v.account_type, v.view_date, CAST(v.view_id AS STRING), v.member_id, FALSE, CAST(v.job_key AS STRING)
      FROM view_raw v
      WHERE v.member_id IS NOT NULL
      UNION ALL
      SELECT 'application', a.company_id, a.account_type, a.app_date, CAST(a.application_id AS STRING), a.member_id, FALSE, IF(a.job_key IS NULL, '(direct)', CAST(a.job_key AS STRING))
      FROM app_fact a
      WHERE a.member_id IS NOT NULL
    ),
    sm AS (
      SELECT s.kind, s.company_id, s.account_type, s.job_key, s.subj_date, s.subj_id AS scout_id, s.member_id, s.interested,
             v.japanese_level, v.english_level, v.last_occupation AS last_occupation_group, v.annual_income_range AS current_income_range, v.age_group,
             r.member_category, r.country_of_residence, r.experienced_occupation, r.desired_occupation, r.desired_annual_income_yen
      FROM subj s
      LEFT JOIN `bq-hgt.dwh.member_profile_latest` v USING (member_id)
      LEFT JOIN latest_raw r USING (member_id)
    ),
    long AS (
      SELECT kind, company_id, account_type, job_key, subj_date, scout_id, member_id, interested, 'japanese_level' AS attribute_type, IFNULL(japanese_level, '(未入力)') AS attribute_value FROM sm
      UNION ALL SELECT kind, company_id, account_type, job_key, subj_date, scout_id, member_id, interested, 'english_level', IFNULL(english_level, '(未入力)') FROM sm
      UNION ALL SELECT kind, company_id, account_type, job_key, subj_date, scout_id, member_id, interested, 'residence_prefecture',
        CASE
          WHEN country_of_residence IS NULL OR TRIM(country_of_residence) = '' THEN '(未入力)'
          WHEN NOT STARTS_WITH(country_of_residence, '日本') THEN '日本以外'
          ELSE COALESCE(NULLIF(REGEXP_EXTRACT(country_of_residence, r'^日本[\s\x{3000}]+(\S+)'), ''), '日本（都道府県不明）')
        END FROM sm
      UNION ALL SELECT kind, company_id, account_type, job_key, subj_date, scout_id, member_id, interested, 'last_occupation_group', IFNULL(last_occupation_group, '(未入力)') FROM sm
      UNION ALL SELECT kind, company_id, account_type, job_key, subj_date, scout_id, member_id, interested, 'current_income_range', IFNULL(current_income_range, '(未入力)') FROM sm
      UNION ALL SELECT kind, company_id, account_type, job_key, subj_date, scout_id, member_id, interested, 'desired_income_range',
        CASE WHEN SAFE_CAST(desired_annual_income_yen AS FLOAT64) IS NULL OR SAFE_CAST(desired_annual_income_yen AS FLOAT64) <= 0 THEN '(未入力)'
             WHEN SAFE_CAST(desired_annual_income_yen AS FLOAT64) <= 3000000 THEN '300万円以下'
             WHEN SAFE_CAST(desired_annual_income_yen AS FLOAT64) <= 5000000 THEN '301万円〜500万円'
             WHEN SAFE_CAST(desired_annual_income_yen AS FLOAT64) <= 8000000 THEN '501万円〜800万円'
             ELSE '801万円以上' END FROM sm
      UNION ALL SELECT kind, company_id, account_type, job_key, subj_date, scout_id, member_id, interested, 'member_category', IFNULL(member_category, '(未入力)') FROM sm
      UNION ALL SELECT kind, company_id, account_type, job_key, subj_date, scout_id, member_id, interested, 'target_flag',
        CASE WHEN member_category IN ('A', 'B', 'C', 'I') THEN 'ターゲット' WHEN member_category IS NULL OR member_category = '' THEN '(未入力)' ELSE 'ターゲット外' END FROM sm
      UNION ALL SELECT kind, company_id, account_type, job_key, subj_date, scout_id, member_id, interested, 'age_group', IFNULL(age_group, '(未入力)') FROM sm
      UNION ALL SELECT kind, company_id, account_type, job_key, subj_date, scout_id, member_id, interested, 'experienced_occupation', occ
        FROM sm, UNNEST(IF(experienced_occupation IS NULL OR TRIM(experienced_occupation) = '', ['(未入力)'],
          ARRAY(SELECT DISTINCT TRIM(SPLIT(x, ' - ')[SAFE_OFFSET(0)]) FROM UNNEST(SPLIT(experienced_occupation, ',')) x WHERE TRIM(x) != ''))) AS occ
      UNION ALL SELECT kind, company_id, account_type, job_key, subj_date, scout_id, member_id, interested, 'desired_occupation', occ
        FROM sm, UNNEST(IF(desired_occupation IS NULL OR TRIM(desired_occupation) = '', ['(未入力)'],
          ARRAY(SELECT DISTINCT TRIM(SPLIT(x, ' - ')[SAFE_OFFSET(0)]) FROM UNNEST(SPLIT(desired_occupation, ',')) x WHERE TRIM(x) != ''))) AS occ
    )
    SELECT kind, company_id, account_type, job_key, subj_date, scout_id, member_id, interested, attribute_type, attribute_value FROM long;

    CREATE OR REPLACE TABLE `bq-hgt.dwh.cms_scout_member_attributes_monthly`
    CLUSTER BY company_id, attribute_type
    OPTIONS (description = '契約企業マネジメントシステム: スカウトを送った会員（kind = scout。企業 × 送信月）・求人を閲覧した会員（kind = view。閲覧月）・応募した会員（kind = application。応募月）の属性の内訳（× アカウント種別 × 求人キー（view / application のみ。scout は NULL）× 属性種別 × 値）。scouts = 送信数 / 閲覧数 / 応募数、members = 会員数、interested_scouts = 興味あり返信（view / application は 0）。属性は現在のプロフィール') AS
    SELECT company_id, DATE_TRUNC(subj_date, MONTH) AS sent_month, kind, account_type, job_key, attribute_type, attribute_value,
           COUNT(DISTINCT scout_id) AS scouts, COUNT(DISTINCT member_id) AS members,
           COUNT(DISTINCT IF(interested, scout_id, NULL)) AS interested_scouts, CURRENT_TIMESTAMP() AS refreshed_at
    FROM attr_long
    GROUP BY 1, 2, 3, 4, 5, 6, 7;

    -- 14b. cms_member_attributes_daily: 上と同じ内訳の日付版（企業ページの 週別 / 日別 の円グラフ用。2026-11-30）
    --   画面に出す 8 属性だけ（last_occupation_group / member_category / target_flag は持たない）。会員数（distinct）は日をまたいで足せないので持たない。
    --   日付でパーティション（期間で読む量を絞る）、company_id でクラスタ
    CREATE OR REPLACE TABLE `bq-hgt.dwh.cms_member_attributes_daily`
    PARTITION BY usage_date CLUSTER BY company_id, attribute_type
    OPTIONS (description = '契約企業マネジメントシステム: cms_scout_member_attributes_monthly の日付版（usage_date = 送信日 / 閲覧日 / 応募日）。画面に出す 8 属性だけ。scouts = 送信数 / 閲覧数 / 応募数、interested_scouts = 興味あり返信。属性は現在のプロフィール。企業ページの 週別 / 日別 用') AS
    SELECT company_id, subj_date AS usage_date, kind, account_type, job_key, attribute_type, attribute_value,
           COUNT(DISTINCT scout_id) AS scouts, COUNT(DISTINCT IF(interested, scout_id, NULL)) AS interested_scouts, CURRENT_TIMESTAMP() AS refreshed_at
    FROM attr_long
    WHERE attribute_type IN ('japanese_level', 'english_level', 'residence_prefecture', 'experienced_occupation', 'desired_occupation', 'current_income_range', 'desired_income_range', 'age_group')
      AND subj_date BETWEEN window_start AND data_date
    GROUP BY 1, 2, 3, 4, 5, 6, 7;

    -- 14c. cms_scout_unused_monthly: スカウト未利用の記録（対象月 × 企業 = 1 行）。登録ページのダッシュボード（理由の月別推移・構成比・登録数）用（2026-11-30）
    --   元: scout_unused_companies_monthly（シート取込 + アプリの登録 match_method = 'app'）。同じ企業の複数プロファイルの行は 1 つにまとめ、
    --   アプリの行 → 理由のある行 → 取込の新しい行 の順で 1 行を選ぶ。company_id の無い行（突合できなかったシートの行）はプロファイル / 企業名で 1 件と数える。
    --   理由の区分が今の 8 区分になった 2024-05 以降だけ（2024-04 は旧区分）。company_type / contract_plan_unified は今日の値（契約企業マスタに無い企業は NULL）
    CREATE OR REPLACE TABLE `bq-hgt.dwh.cms_scout_unused_monthly`
    CLUSTER BY month
    OPTIONS (description = '契約企業マネジメントシステム: スカウト未利用の記録（対象月 × 企業 = 1 行。理由・CS 担当・出所 sheet / app）。2024-05 以降。スカウト未利用ページのダッシュボード用。毎朝 07:45 JST に全件差し替え') AS
    SELECT u.month, FORMAT_DATE('%Y-%m', u.month) AS month_ym, u.entity_key, u.company_id, u.company_name,
           NULLIF(TRIM(u.sales_rep), '') AS sales_rep, NULLIF(TRIM(u.unused_reason), '') AS unused_reason, u.source,
           cb.company_type, cb.contract_plan_unified,
           CURRENT_TIMESTAMP() AS refreshed_at
    FROM (
      SELECT DATE_TRUNC(target_month, MONTH) AS month,
             COALESCE(CAST(company_id AS STRING), CONCAT('p', CAST(profile_id AS STRING)), CONCAT('n:', IFNULL(company_name, IFNULL(profile_name_ja, '')))) AS entity_key,
             company_id, company_name, sales_rep, unused_reason, IF(match_method = 'app', 'app', 'sheet') AS source, loaded_at, match_method
      FROM `bq-hgt.dwh.scout_unused_companies_monthly`
      WHERE target_month >= DATE '2024-05-01'
    ) u
    LEFT JOIN company_base cb USING (company_id)
    QUALIFY ROW_NUMBER() OVER (PARTITION BY u.month, u.entity_key ORDER BY IF(u.match_method = 'app', 0, 1), IF(NULLIF(TRIM(u.unused_reason), '') IS NULL, 1, 0), u.loaded_at DESC) = 1;


    -- 15. 業界ベンチマーク（月 × 業種 × 企業種別 × 指標。__ALL__ のロールアップ行付き） -----------------------------
    CREATE OR REPLACE TABLE `bq-hgt.dwh.cms_industry_benchmark_monthly`
    CLUSTER BY industry
    OPTIONS (description = '契約企業マネジメントシステム: 同業種・同種別の契約企業における指標の分布（平均・p25・中央値・p75）。__ALL__ は業種全体 / 種別全体') AS
    WITH base AS (
      SELECT m.month, m.company_id, cm.industry, cm.company_type,
             [STRUCT('scout_utilization' AS metric, SAFE_DIVIDE(m.scout_sent, NULLIF(m.scout_limit, 0)) AS v),
              STRUCT('job_utilization', SAFE_DIVIDE(m.active_jobs_eom, NULLIF(m.job_posting_limit, 0))),
              STRUCT('reply_rate', SAFE_DIVIDE(m.interested_by_send_month, NULLIF(m.scout_sent, 0))),
              STRUCT('apps_per_active_job', SAFE_DIVIDE(m.applications, NULLIF(m.active_jobs_eom, 0))),
              STRUCT('views_per_active_job', SAFE_DIVIDE(m.job_views, NULLIF(m.active_jobs_eom, 0))),
              STRUCT('interested_per_100_scouts', SAFE_DIVIDE(m.interested_by_send_month * 100, NULLIF(m.scout_sent, 0))),
              STRUCT('hires', CAST(m.hires AS FLOAT64)),
              STRUCT('login_days', CAST(m.login_days AS FLOAT64))] AS metrics
      FROM `bq-hgt.dwh.cms_company_monthly` m
      JOIN `bq-hgt.dwh.cms_company_master` cm USING (company_id)
      WHERE m.is_contracted_in_month AND m.account_type = '__ALL__'
    ),
    long AS (
      SELECT b.month, b.company_id, ind, typ, x.metric, x.v
      FROM base b, UNNEST(b.metrics) x, UNNEST([b.industry, '__ALL__']) ind, UNNEST([b.company_type, '__ALL__']) typ
      WHERE x.v IS NOT NULL
    )
    SELECT month, FORMAT_DATE('%Y-%m', month) AS month_ym, ind AS industry, typ AS company_type, metric,
           COUNT(DISTINCT company_id) AS n_companies,
           AVG(v) AS mean,
           APPROX_QUANTILES(v, 4)[OFFSET(1)] AS p25,
           APPROX_QUANTILES(v, 4)[OFFSET(2)] AS median,
           APPROX_QUANTILES(v, 4)[OFFSET(3)] AS p75,
           CURRENT_TIMESTAMP() AS refreshed_at
    FROM long
    GROUP BY 1, 2, 3, 4, 5;

    -- 16. 実行記録 ----------------------------------------------------------------------------------------------
    INSERT INTO `bq-hgt.dwh.cms_refresh_log` (run_date, step, started_at, finished_at, status, rows_master, rows_monthly, note)
    SELECT run_date, 'all', t0, CURRENT_TIMESTAMP(), 'ok',
           (SELECT COUNT(*) FROM `bq-hgt.dwh.cms_company_master`),
           (SELECT COUNT(*) FROM `bq-hgt.dwh.cms_company_monthly` WHERE account_type = '__ALL__'),
           -- 設定の目視用: Network 除外社数 / 社名が companies に結べなかった現在有効な Network 申込 / 働くDB 申込テーブルの鮮度（48 時間より古いと WARN）
           CONCAT('network_excluded=', CAST((SELECT COUNT(*) FROM network_companies) AS STRING),
                  '; network_unmatched=', CAST((SELECT COUNT(*) FROM network_apps a WHERE a.s <= run_date AND a.e >= run_date AND a.pk NOT IN (SELECT k FROM network_company_keys)) AS STRING),
                  '; htdb_loaded_at=', IFNULL(CAST((SELECT MAX(loaded_at) FROM `bq-hgt.dwh.htdb_applications_wo_FEE`) AS STRING), 'none'),
                  IF(IFNULL((SELECT MAX(loaded_at) FROM `bq-hgt.dwh.htdb_applications_wo_FEE`), TIMESTAMP '1970-01-01') < TIMESTAMP_SUB(CURRENT_TIMESTAMP(), INTERVAL 48 HOUR),
                     '; WARN htdb_applications_wo_FEE が 48 時間以上更新されていない（新規の Network 契約を拾えない）', ''));
  EXCEPTION WHEN ERROR THEN
    INSERT INTO `bq-hgt.dwh.cms_refresh_log` (run_date, step, started_at, finished_at, status, note)
    VALUES (run_date, 'all', t0, CURRENT_TIMESTAMP(), 'error', @@error.message);
    RAISE;
  END;
END;
