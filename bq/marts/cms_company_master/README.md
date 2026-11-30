---
tags: [domain/company-behavior, layer/engineering, type/data-mart-spec, source/bq-internal, table/cms_company_master, table/companies, table/company_profiles, table/sf_contracts, table/sf_accounts, table/sf_users]
related:
  - "[[bq/README]]"
  - "[[docs/指標定義]]"
status: active
---

# `bq-hgt.dwh.cms_company_master` — 企業マスタ

**粒度**: 企業（`company_id` = `companies.id`）1 行。**更新**: 全件差し替え（CREATE OR REPLACE）。
**対象**: `companies.active_from` / `active_to` が「13 か月前〜今日 + 30 日」に重なる企業（契約中 + 直近終了 + 開始間近 + ベンチマーク用の過去契約企業）。RA（4928 / 14508）・RDS（7080）のプロファイルは除外。`companies.publishing_sites` に `WAWW` を含む企業と、Network 契約（別管理）の企業 = 働くDB の【0円】申込の申込元で判定（`bq/README.md` 2026-10-30。旧方式の `dm_network_contract_candidates` は使わない）、社内用テストアカウント（5542 Daijob.com、8980 レジュメ更新自動リクエスト専用、7277 Daijob Resume Search (Working Abroad Scout)、7196 Daijob Resume Search (Potential Non-Japanese Scouting Service)）も除外（2026-10-23〜。ダッシュボードの対象外）。

## 列定義

| 列 | 型 | 意味 |
|---|---|---|
| company_id | INT64 | companies.id |
| company_name / internal_name | STRING | 主プロファイルの企業名（無ければ internal_name）/ companies.internal_name |
| profile_ids / profile_count | ARRAY<INT64> / INT64 | 企業のプロファイル（RA/RDS 除く） |
| company_type | STRING | DA / RPO / NW / 直接 / 紹介 / 派遣 / 不明。**2026-11-30〜 企業種別マスター基準**（`company_effect_summary_daily_contract` = 働くDB の契約から判定。Daijob Agent → DA、RPO → RPO、直接採用 → 直接、人材紹介 → 紹介、人材派遣 → 派遣）。企業ごとに `contract_source` の順（下）で今日の値を決める。企業名に DaijobAGENT → DA。NW = Network 契約（種別が 直接 または決まらない企業で、求人枠 0・掲載 0・スカウト枠 0・当月送信 0。Worker がボードから除く）。マスター・働くDB の契約のどちらにも無い企業だけ旧ロジック（プロファイルの `rpo_contract` / `company_type`） |
| company_type_profiles | STRING | 旧ロジックの企業種別（プロファイルの `company_type` / `rpo_contract` / 企業名）。マスターとの差の確認用で、画面には出さない（2026-11-30〜） |
| dj_contract_type | STRING | company_profiles.contract_type（登録なし は NULL）。参考値。契約体系の判定には使わない（2026-11-30〜） |
| contract_type_unified | STRING | **契約種別（企業種別マスター基準。2026-11-30〜）**: 広告掲載型 / 採用成功報酬型 / 社内 / 不明。マスター・働くDB の契約に無い企業は `dj_contract_type`、それも無ければ 不明 |
| contract_plan_unified | STRING | **契約プラン（同上）**: 広告掲載型 / 成果報酬（導入金あり）= 働くDB の有料の申込 / 成果報酬（導入金なし）= 0 円の申込 / 社内 / 不明。画面の「契約体系」はこの値 |
| htdb_service | STRING | 働くDB のサービス（Daijob / WorkingAbroad / Daijob Agent / RPO / CF / その他）。無ければ NULL |
| contract_source / contract_source_date / contract_application_code | STRING / DATE / STRING | 企業種別・契約体系の出所と、マスターを使ったときの集計日、当てた働くDB の申込コード。`master` = 今の契約期間（`active_from` 以降）に入る最新の集計日の行 → `htdb_contract` = 働くDB の契約 `htdb_company_contracts`（Network・CF 以外）で今日が期間内（同じ company_id → 同じ企業グループ）→ `master_past` = 今の契約期間より前の最新の集計日 → `da_name` = 企業名が DaijobAGENT → `company_profiles` = 旧ロジック → `none`。同じ日に企業タイプの違うプロファイルが並ぶ企業は Daijob Agent → RPO → 掲載求人の多いプロファイル の順で代表を選ぶ。マスターは毎日 10:00 JST に作り直されるので、07:45 のこのマートは前日 10:00 時点の値を読む |
| active_from / active_to | DATE | 契約期間（Daijob。契約中判定の正） |
| contract_from / contract_to | DATE | companies の別列（参考） |
| is_contracted_now | BOOL | active_from ≤ 今日 ≤ COALESCE(active_to, 9999-12-31) |
| contract_state | STRING | active / ending_30d（終了まで ≤30 日）/ ended_recent（終了後 ≤90 日）/ ended / upcoming（開始まで ≤30 日） |
| days_to_contract_end / days_since_contract_start / contract_days_total | INT64 | 残日数（NULL = 無期限）/ 経過日数 / 契約日数 |
| scout_limit / job_posting_limit | INT64 | 枠数。`companies.resume_bank_scout_limit` / `companies.job_posting_limit`（企業単位の契約値）を優先し、NULL のときだけ company_profiles（最新）の MAX、無ければ company_profiles_all の MAX で補い、どこにも無ければ 0（2026-10-23〜。プロファイルが無い企業も枠数が出る。未設定 = 枠なし）。**SUM はしない** |
| scout_limit_period_default | STRING | 'month'（既定の枠の期間） |
| industry / industry_source / dj_industry / sf_industry_raw / sf_industry_norm | STRING | 業種。company_profiles.industry（主プロファイル、(未選択) は無視）→ SF industry0413__c（cms_dim_industry_alias で正規化）→ (未設定) |
| sf_link_status / sf_account_id / sf_account_name | STRING | sf_contracts.DJ_company_id__c で結合できたか、代表契約の取引先 |
| sf_contract_id / sf_contract_status / sf_contract_kind / sf_contract_start / sf_contract_end / sf_contract_term_months | — | 代表契約（有効かつ期間内 → 有効 → 開始日が新しい）。終了日は GREATEST(EndDate, EndDate2__c) |
| plan_name / plan_source | STRING | プラン（SF の `ServiceName__c` の表記。例 `DJ_成果報酬`・`RPO_成果報酬`・`WA`・`人材紹介`）。2026-11-04〜: **Daijob 側を正とする**。Daijob 側のサービス（DA（企業名・プロファイル名）→ RPO（`rpo_contract`）→ 掲載サイトに WA → DJ）と課金（`dj_contract_type`: 採用成功報酬型 = 成果報酬 / 広告掲載型 = 前金）を決め、**今の Daijob 契約期間に重なる** SF 契約（開始日 ≤ `active_to` かつ終了日 ≥ `active_from` − 30 日。「採用成功」を含むものは除く）でそれと合う最新のものがあればその表記（`plan_source` = `sf_contract`）、無ければ Daijob 側から同じ表記で作る（`daijob`。DA = `人材紹介`、他は `RPO`／`WA`／`DJ` + 採用成功報酬型なら `_成果報酬`）。それも無ければ `dj_contract_type`（`company_profiles`）。**SF の成立商談からは推測しない**（DA 契約・RPO 成果報酬は SF に商談を作らない運用のため）。代表契約（`sf_contract_*`）は従来どおりで、プランには使わない |
| sf_active_contract / sf_live_won_opp / sf_last_won_close_date / da_active_profile / contracted_signal_count | BOOL / DATE / INT64 | 用語集の 3 シグナル（有効契約 / 成立商談 + 契約月数 / DA プロファイル掲載中）と、Daijob 契約中を含めた成立数 |
| sf_notice_check | BOOL | sf_accounts.notice_check_company__c（接触中） |
| sf_account_owner_* / sf_contract_owner_* | STRING / BOOL | 取引先 / 契約の所有者（sf_users: 名前・メール・Position__c・IsActive） |
| sales_staff | STRING | active_companies.sales_staff（企業管理ツールの担当。ローマ字「姓 名」） |
| cs_owner_email_default / cs_owner_name_default / owner_source | STRING | 既定の CS 担当（owner_source = sales_staff。名前は sales_staff そのまま、メールは「名の頭文字-姓@daijob.com」の規則で導出。姓だけの値は NULL）。DA（企業名に DaijobAGENT を含む企業）は BQ の担当データによらず名前 `DA`・メール NULL に固定。アプリの上書き（D1）が優先 |
| active_jobs_now | INT64 | 当日の掲載求人（企業単位で set_id 重複排除） |
| jobs_window_distinct | INT64 | 直近 13 か月 + 当月の窓に掲載期間が重なる求人数（set_id で日英重複排除。企業ページの「掲載求人数（重複排除）」。2026-10-27〜） |
| account_types | STRING | アカウント種別の一覧（プロファイルの company_type を 直接, 紹介, 派遣 の順に `,` 区切り。例 `直接,紹介`。2026-10-30〜）。ボードの `+種別`・種別フィルタ、企業ページの切替 |
| accounts_json | STRING | プロファイルの一覧 `[{type, profile_id, profile_name, language}]`（種別順 → profile_id 順。2026-10-30〜）。企業ページのヘッダ |
| jobs_json | STRING | 窓（13 か月前の月初〜今日）に掲載期間が重なる求人の一覧 `[{a: アカウント種別, k: job_key（set_id、無ければ job_id）, s: 掲載開始, e: 掲載終了（NULL = 掲載中）}]`（最大 3,000 件。2026-10-30〜）。企業ページが選択期間・種別で重複排除して「掲載求人数」を数える |
| scout_unused_json | STRING | スカウト未利用の記録。`scout_unused_companies_monthly`（シート取込の行と、アプリの登録ページが書く `match_method = 'app'` の行）から、同じ企業・月はアプリの行を優先。契約期間に入る月だけ。JSON 配列 `[{month: 'YYYY-MM', reason, remarks, source: 'app' \| 'sheet'}]` を月の降順。無ければ `[]`。Worker が JSON.parse し、D1 の最新を重ねて企業ページの「スカウト未利用状況」に出す |
| run_date / refreshed_at | DATE / TIMESTAMP | 生成日 |

## 元テーブル（依存するデータ）

企業種別・契約体系: `company_effect_summary_daily_contract`（企業種別マスター）、`htdb_company_contracts`、`company_identity_map`（claude_analysis `02_データエンジニアリング/htdb_company_contracts/`）。

companies, company_profiles_full（全プロファイル・日次全件洗い替え。2026-10-29 に company_profiles から変更）, company_profiles_all, active_jobs, active_companies, scout_unused_companies_monthly, sf_contracts, sf_accounts, sf_opportunities, sf_users, cms_dim_industry_alias

## 更新
`bq/marts/scheduled_query.sql`（毎日 22:45 UTC = 07:45 JST）。生成ロジックの変更時は Worker の `src/worker/sql/` と `src/shared/schema/` を合わせ、`DATA_VERSION` を +1 する。
