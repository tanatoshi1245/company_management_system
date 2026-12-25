---
tags: [domain/company-behavior, domain/scout, domain/application, layer/engineering, type/data-mart-spec, source/bq-internal, table/cms_company_master, table/cms_company_monthly]
related:
  - "[[README]]"
  - "[[docs/指標定義]]"
status: active
---

# bq — アプリ用データマート cms_*（BigQuery `bq-hgt.dwh`）

## 役割
Worker がリクエスト時に読む日次マート（`cms_*` 17 表）の SQL と定義。**テスト環境用に、全件差し替えの表 + 実行記録を `cms_stg_*` の名前で別に持つ**（`npm run marts:staging-sql` が同じ SQL から作る。追記表と dim は本番を読むだけ。手順は [`docs/リリースフロー.md`](../docs/リリースフロー.md)）。生テーブルは毎朝 1 本のスケジュールドスクリプトが 1 回ずつ走査し、**Worker は生テーブルを読まない**（各クエリ < 10 MB、上限 200 MB）。

**別枠（2026-12-23〜。本番は 2026-12-24〜）**: NotebookLM 用のスカウト文面データ `cms_scout_text_*` 3 表（**テスト環境は 4 表**。2026-12-25 に `cms_scout_text_daily` = 文面 × 送信日 を追加。本番の表・スケジュールドクエリには未反映）は、日次とは別のスクリプト [`scout_text/`](./scout_text/README.md) で作る（週 1 回・約 20〜21.5 GB / 回。スケジュールドクエリの設定 ID `6b487217-0000-2844-9c1c-9898fbcb393d`。毎週火曜 08:20 JST）。Worker は企業ページの `GET /api/companies/:id/scout-text` でだけ読む。

## 依存するデータ（元テーブル）
company_effect_summary_daily_contract（企業種別マスター = 働くDB の契約から判定した企業種別・契約種別・契約プラン）/ htdb_company_contracts / company_identity_map / companies / company_profiles_full / company_profiles_all / active_companies / active_jobs / scouts / scout_histories / member_applications / member_details / member_profile_latest / member_job_detail_views / job_publish_history / jobs_all / sf_contracts / sf_accounts / sf_opportunities / sf_users / company_users（CT ログインの社内メンバー `@daijob.com` の判定。直接・紹介・派遣の企業のみ除外）/ htdb_applications_wo_FEE（働くDB の【0円】申込。Network 契約の判定）/ GA4 analytics_258261950（旧CT）・analytics_553479599（新CT）。各マートの列は `marts/<table>/README.md`。

| マート | 粒度 | 更新 |
|---|---|---|
| cms_company_master | 企業 | 全件差し替え |
| cms_contract_snapshot_daily | 企業 × 日 | 追記（当日分を入れ直し） |
| cms_company_monthly | 企業 × 月（13 か月 + 当月） | 全件差し替え |
| cms_company_daily_usage | 企業 × 日（前月 + 当月） | 全件差し替え |
| cms_scout_cohort_status / cms_application_cohort_status | 企業 × コホート月 × ステータス | 全件差し替え |
| cms_status_snapshot_daily | 日 × 上 2 表 | 追記 |
| cms_scout_member_attributes_monthly | 企業 × 送信月 × kind × アカウント種別 × 求人 × 属性 | 全件差し替え |
| cms_company_job_monthly | 企業 × アカウント種別 × 求人 × 月（閲覧・応募） | 全件差し替え（2026-10-30〜） |
| cms_company_daily | 企業 × アカウント種別 × 日（閲覧・応募・送信・興味あり返信・採用・現ステータス。動きのあった日だけ） | 全件差し替え（2026-11-30〜。企業ページの 週別 / 日別） |
| cms_company_job_daily | 企業 × アカウント種別 × 求人 × 日（閲覧・応募） | 全件差し替え（2026-11-30〜） |
| cms_member_attributes_daily | 属性マートの日付版（日付でパーティション。8 属性） | 全件差し替え（2026-11-30〜） |
| cms_scout_unused_monthly | スカウト未利用の記録（対象月 × 企業 = 1 行。2024-05〜） | 全件差し替え（2026-11-30〜。ダッシュボード） |
| cms_company_login_daily / cms_company_login | 日 × 企業 / 企業 | 追記（直近 3 日取り直し）/ 全件差し替え |
| cms_industry_benchmark_monthly | 月 × 業種 × 種別 × 指標 | 全件差し替え |
| cms_dim_industry_alias | 表記ゆれ | 手動（init.sql） |
| cms_dim_network_partner | Network 契約の申込元 | 手動（init.sql。2026-10-30〜） |
| cms_refresh_log | 実行記録 | 追記 |

## 更新スケジュール（登録済み）

| 項目 | 値 |
|---|---|
| スケジュールドクエリ名 | `cms_marts 日次更新（契約企業マネジメントシステム / 毎日JST07:45）` |
| 設定 ID | `6aee95cf-0000-22fe-be9d-d43a2ccd820f`（BigQuery Studio → スケジュールドクエリ） |
| スケジュール | 毎日 22:45 UTC（= JST 07:45。dmt_company_daily 07:30 の後） |
| SQL | `marts/scheduled_query.sql`（スクリプト。宛先テーブルなし） |
| 実行者 | `id-69-213@bq-hgt.iam.gserviceaccount.com`（既存のスケジュールドクエリと同じ） |
| 登録日 | 2026-10-23（Data Transfer API で登録） |

**SQL を変えたとき**: BigQuery Studio → スケジュールドクエリ → 上の設定 ID を開き、`marts/scheduled_query.sql` の全文に差し替えて保存する（またはスクラッチの `dts.py` 相当で `PATCH transferConfigs`）。Worker 側の `src/worker/sql/*.ts` と `src/shared/schema/*` を合わせ、`DATA_VERSION` を +1 する。

## 初回構築の記録（2026-10-23）

| 手順 | スキャン | 結果 |
|---|---|---|
| `init.sql`（追記表の作成・alias・GA4 ログイン一括取込 2026-05-15〜） | dry run 3,013 MB → 実行 3,022 MB・18 秒 | login_daily 23,174 行（旧CT 583 社）+ 70 行（新CT 37 社） |
| `scheduled_query.sql` 初回実行 | 920 MB・47 秒 | master 907（契約中 391）、monthly 12,698、daily 26,468、cohort 5,566 / 10,012、attrs 280,507、bench 12,406、login 907（記録あり 532） |
| 突合（`dmt_company_daily` 当月値） | 0.6 MB | 契約中 391 社のうち RA/RDS 2 社（本マートでは除外）以外は送信・興味あり・応募・閲覧が完全一致。掲載求人数は 29 社で ±数件（dmt の 07:30 時点と当日のジョブ更新差。同じ式で再計算すると一致） |
| データ品質 | – | SF 結合 330 / 391、既定の担当あり 330（CS 232）、業種なし 6、枠なし 13、プラン名あり 371 |

## 変更の記録

| 日付 | 変更 | スキャン | 反映 |
|---|---|---|---|
| 2026-12-25 | **テスト環境まで（本番は未反映）**。同じ日に、マスキングの修正（冒頭の宛名で、英字の氏名を 4 語まで受ける）を入れてテスト用の 4 表をもう一度作り直した（20.0 GB・62 秒。宛名の残り 0 件・表どうしの不一致 0 件。記録は `scout_text/README.md`）。NotebookLM 用のスカウト文面データに 4 つ目の表 `cms_scout_text_daily`（企業 × 文面 × 送信日 × 受信者の職種（大）× アカウント種別 の送信・興味あり返信）を追加（`scout_text/scheduled_query.sql`）。画面の一覧を、企業詳細で選んでいる期間・アカウントに送った文面だけにするため。Worker は `_templates` + `_daily` + `_company_occ` を読む（`_segments` は読まなくなった）。突合の結果、貼る文面（取り決め v1.1）を全文面に当てた実測、**本番に出すときの手順（スケジュールドクエリの SQL の貼り替え = `_daily` の追加 + マスキングの修正 → 手動で 1 回実行 → 確認 → Worker）**は [`scout_text/README.md`](./scout_text/README.md) | 作り直し 20.0 GB・62 秒（1 回）。Worker の照会は dry run で 15.5 MB / 0.4 MB | テスト用の 4 表 `cms_stg_scout_text_*` だけ。本番のスケジュールドクエリ（設定 ID `6b487217-…`）は未変更 |
| 2026-12-24 | **本番に反映（ユーザーの OK のあと）**。NotebookLM 用のスカウト文面データの本番の 3 表 `cms_scout_text_templates / _segments / _company_occ` を `scout_text/scheduled_query.sql` で作成し、週 1 回のスケジュールドクエリ（設定 ID `6b487217-0000-2844-9c1c-9898fbcb393d`。毎週月曜 23:20 UTC = 火曜 08:20 JST。初回の定期実行は 2026-12-29）を登録 | 手動実行 20.0 GB・63 秒。確認クエリ 12.2 MB | templates 4,756 行（497 社・送信 200,570 通・興味あり 14,110）、segments 24,993 行、company_occ 5,143 行（533 社）。期間 2025-12-24〜2026-12-23。文面の合計 = 文面 × 職種 の合計（不一致 0 件）、3 通未満の文面 0 件、件名・本文に残ったメールアドレス 0 件。テスト用（482 社・4,754 行。期間が 1 日前・企業マスタがテスト用）との差は期間と企業マスタの違い。Worker は `requireNotebook`（変数 `NOTEBOOK_ALLOWED_EMAILS` の人だけ）で読む |
| 2026-12-23 | **テスト環境まで（本番は未反映）**。**NotebookLM 用のスカウト文面データ**の 3 表 `cms_scout_text_templates / _segments / _company_occ` を新設。日次のスクリプトとは別の `bq/scout_text/scheduled_query.sql`（週 1 回の想定。`messages` の件名・本文を全件読むため）。件名・本文は JavaScript UDF でマスクし、同じ文面を 3 通以上送ったものだけ載せる。会員 ID は持たない。`cms_refresh_log` には書かない（日次の版を変えない）。定義・列・確認結果は [`scout_text/README.md`](./scout_text/README.md) | スクリプト 21.46 GB・54 秒（うち `messages` 19.8 GB）。Worker の照会は dry run で templates 10.5 MB / segments 10.4 MB / company_occ 0.4 MB（`company_id` クラスタ。上限 64 MB / 200 MB） | テスト用 `cms_stg_scout_text_*` を作成（2026-12-23）。本番の表とスケジュールドクエリは未作成 |
| 2026-11-30 | **本番に反映済み（2026-11-30 15:45 JST。テスト環境で確認 → ユーザーの OK のあと。PR #57）**。① **企業種別・契約体系を企業種別マスター基準に**: `cms_company_master.company_type` を `company_effect_summary_daily_contract`（働くDB の契約）から決め（CTE `ces_last` / `ces_pick` / `company_groups` / `htdb_now` / `ctm`。出所の順は master → htdb_contract → master_past → da_name → company_profiles）、`contract_type_unified / contract_plan_unified / htdb_service / contract_source / contract_source_date / contract_application_code / company_type_profiles` を追加。`plan_name` の Daijob 側判定（`plan_daijob`）もマスターの種別・契約種別を使う ② **日次マート 3 表**（企業ページの 週別 / 日別）: `cms_company_daily`（ステップ 11b）/ `cms_company_job_daily`（11c）/ `cms_member_attributes_daily`（14b。属性の中間表を TEMP `attr_long` にして月次と日次の両方を作る）③ `cms_scout_unused_monthly`（14c。スカウト未利用のダッシュボード）④ `cms_company_job_monthly` に `job_updated_on`（求人の更新日）/ `is_published_now`（今日掲載中）⑤ テスト用 SQL から外す範囲に `-- @prod-only-begin / end`（追記表 2 つへの書き込みと GA4 取り込み）。`DATA_VERSION` 24 → 25 | テスト用マート（`cms_stg_*`）の構築: 127 秒・5,095 MB（本番 1 回分とほぼ同じ。日次 3 表の分が増える）。Worker の全クエリを `npm run dryrun:staging` で確認: 各 < 10 MB（`company_jobs_daily` 22.9 MB = 上限 200 MB、`member_attributes_daily` 30 日で 40.5 MB = 上限 4 GB、`member_attributes` 326 MB = 上限 2 GB） | **テスト用マートで実行・確認済み（2026-11-30 10:41 JST）**。本番マートとの突合: `cms_company_monthly` 25,270 行で 閲覧・応募・送信・採用 の差 0、属性マート 4,263,724 行で `scouts / members` の差 0（既存の表は変わらない）。日次 ⇄ 月次: `cms_company_daily` を月で足すと `cms_company_monthly` の 8 指標と全 25,270 行で一致、`cms_company_job_daily` は 68,443 行、属性の日付版は 507,746 行で一致。企業種別の変化（契約中）: 直接 → 紹介 3（5505・9963・10131）、RPO → 直接 1（9036）、派遣 → 紹介 1（8345）、紹介 → 直接 1（9595）。契約種別の変化 7 社、`plan_name` の変化 6 社（`DJ` → `DJ_成果報酬` 3、`RPO` → `RPO_成果報酬` 1、`RPO_成果報酬` → `DJ_成果報酬` 1、`RPO_成果報酬` → `RPO` 1）。**本番への反映（2026-11-30 15:45 JST）**: スケジュールドクエリを `PATCH transferConfigs` で差し替え（差し替え前の SQL は `main` の内容と一致を確認）→ `startManualRuns` で手動実行、150 秒で成功。本番マートとテスト用マートの突合（11.1 MB）: 8 表（`cms_company_master` 893 / `cms_company_monthly` 25,270 / `cms_company_job_monthly` 68,443 / `cms_scout_member_attributes_monthly` 4,263,724 / `cms_company_daily` 206,420 / `cms_company_job_daily` 388,126 / `cms_member_attributes_daily` 8,285,319 / `cms_scout_unused_monthly` 2,658）で行数が一致、送信数・応募数・契約中の社数（384）・更新日のある求人数・掲載中の求人数も一致。Worker の全クエリを `npm run dryrun`（本番マート）で確認（各 < 10 MB。上限つきの 3 本はテスト用マートと同じ値）。契約中 384 社の出所: master 355 / htdb_contract 18 / master_past 5 / da_name 5 / company_profiles 1。**本番への反映は、テスト環境でユーザーの OK が出てから**（スケジュールドクエリ `6aee95cf-…` の差し替え → 手動実行 → `main` へマージ。Worker 用 SA はプロジェクト単位の閲覧権限を持つので新しい 4 表への権限付与は不要。`docs/リリースフロー.md` §3） |
| 2026-11-11 | `cms_company_job_monthly` に**ホットジョブの最新の設定期間** `hotjob_from / hotjob_to / hotjob_last_seen / hotjob_start_unknown`（TEMP `job_hot`。`active_jobs_hotjob_history` を求人キーに寄せ、窓に掛かる行のうち期限が最新の 1 行）。企業ページ「求人ごとの実績」の Hot Job 期間の列用。`DATA_VERSION` 23 → 24 | 手動実行 2,348 MB | 設定 `6aee95cf-…` に反映済み・手動実行 ok（設定のある求人キー 346・企業 98 社（契約中 96）。記録開始日のため全行 `start_unknown`、`(direct)` 行は NULL） |
| 2026-11-04 | **`cms_company_master.plan_name` を今の契約のプランに**。それまでは代表契約（有効かつ期間内 → 有効 → 開始日が新しい）の `ServiceName__c` だったため、期間内の契約が無い企業で何年も前に終わった契約が選ばれていた（契約中 355 社のうち 54 社。例: 株式会社プログリットは RPO 契約中なのに 2025-08 終了の `DJ`、STEMCELL株式会社は DJ 掲載なのに 2026-01 終了の `WA`）。新ロジック: **Daijob 側（種別・掲載サイト・契約種別）を正**とし、今の Daijob 契約期間に重なる SF 契約（「採用成功」を除く）で Daijob 側のサービス・課金と合う最新のものがあればその表記 → 無ければ Daijob 側から同じ表記で作る（`plan_source = 'daijob'`）→ `dj_contract_type`。**SF の成立商談からは推測しない**（DA 契約・RPO 成果報酬は SF に商談を作らない運用。`plan_source = 'sf_opportunity'` は出なくなる）。`companies_now` に `publishing_sites`、CTE `plan_cands` / `plan_daijob` / `plan_pick` を追加し、`sf_signal2.last_won_service` は不要になったので削除。試算（2026-11-04 の契約中 355 社）: 出所 sf_contract 274 / daijob 81、値が変わるのは 89 社（`採用成功報酬型`→`人材紹介` 18、`DJ_成果報酬（採用成功）`→`DJ_成果報酬` 11、`RPO`→`RPO_成果報酬` 10 など）。**プラン別の既定目標（D1 `plan_target_defaults`）はプラン名で引くため、値が変わった企業は適用される既定値が変わる** | 全体の dry run は構文確認のみ（スクリプトは推定 0 を返す）。追加 CTE は SF 契約を読み直さず既存 CTE を使う。試作クエリ 1.0 MB | 2026-11-04 14:18 JST にスケジュールドクエリを PATCH で差し替え、手動実行（成功・約 2.5 分）。契約中 355 社の plan_name が試算と全件一致（出所 sf_contract 274 / daijob 81） |
| 2026-11-02 | `cms_company_job_monthly` に**求人の条件** `job_japanese_level / job_english_level / job_occupation / job_location / job_salary_band`（ステップ 06a `job_title` → `job_attr`。`jobs_latest` に `jobs_all` の条件列を追加）。企業ページ「掲載した求人の条件」の円グラフ用。`DATA_VERSION` 22 → 23（#40 と同日のため） | 手動実行 2,296 MB（`jobs_all` の列が増えた分） | 設定 `6aee95cf-…` に反映済み・手動実行 ok（`(direct)` 行の条件は NULL、年収帯 8 区分・日本語レベル 7 区分・勤務地 88 区分。Network 除外 38） |
| 2026-10-31 | **CT ログインから社内メンバー（`company_users.email` が `@daijob.com`）のログインを除外**（ステップ 10・`init.sql` ステップ 3）。CS が自分のアカウントで企業の画面に入ると企業の最終ログインが更新されるため。**対象は直接・紹介・派遣の企業のみ**（DA / RPO は社内のコンサルタントが運営するので数える。最初に全種別を除外して反映したが、同日に DA / RPO を戻した）。GA4 `get_ID` の `user_id` = `company_users.id`（旧 CT 全期間で企業 ID の不一致 0 件）で、アカウントの所属企業（`company_users.company_id`）の `company_base.company_type` が 直接 / 紹介 / 派遣 のユーザー（489 人）を除く。`user_id` なし（約 3%）・`company_users` に無い `user_id`（削除済み。約 1.4%）は判定できないので数える。`staging+…` のマスク値は社内扱いにしない。ログインのある企業 588 → 572 社（直接の 16 社が記録なしに）、`cms_company_login_daily` 24,160 → 23,042 行、ログイン 1,495,417 → 1,427,975 件、最終ログインが変わった企業 48 社（すべて直接。記録なし 16・日付が過去にずれた 32・最大 132 日）。紹介は社内ログイン 570 件が外れたが最終ログインは不変、派遣・DA・RPO・NW は不変。契約中のアクティブ企業数（30 日以内）は既定の表示対象 206 → 204、DA / RPO は 51 のまま。`DATA_VERSION` 22。事前バックアップ `cms_company_login_daily_bak_20261031` / `cms_company_login_bak_20261031`（変更前の状態） | 事前検証（temp 表へ全期間）約 3 GB。手動実行（`login_backfill_days` を 200 にした一時版で全期間を取り直し）+ 通常版の再実行で各 1 分 30 秒前後 | 設定 `6aee95cf-…` に反映済み（登録 SQL = リポジトリの `scheduled_query.sql` と一致を確認）・手動実行 ok。**`@athuman.com` など他の社内ドメインは未除外** |
| 2026-10-31 | `cms_company_monthly` に **`jobs_in_month`**（月内に 1 日でも掲載期間が重なった求人数。`job_month` / `job_month_acct` で `active_jobs_eom` と並べて集計）。スカウト未利用の登録画面の対象を「前月に掲載あり・前月の送信 0・今日時点で契約中・DA / RPO / NW 以外」に変更（枠数で絞らない。契約終了で枠が 0 に戻り過去月の企業が落ちていた）。`DATA_VERSION` 20 → 21（#38 と同日のため） | 手動実行 1,695 MB | 設定 `6aee95cf-…` に反映済み・手動実行 ok（`jobs_in_month < active_jobs_eom` の行 0、`__ALL__` 12,362 行、2026-09 分の対象 58 社・2026-10 分 69 社、`scout_unused_companies_monthly` 2,711 行は不変） |
| 2026-10-30 | **Network 契約の除外の判定元を変更**。旧: `dm_network_contract_candidates`（SF の件名「NetworkWW」の行動 = 接触履歴。「3 ヶ月アプローチ不可」のメモで契約の有無を表さず、10 社中 3 社（ハーティング・ハリバートン・ネオヴィア）が Network 契約でないのに除外、逆に Network 契約の約 20 社が除外されていなかった）。新: 働くDB の【0円】申込 `htdb_applications_wo_FEE` の `customer_name`（申込元）が新設 `cms_dim_network_partner`（Totaljobs / StepStone / Appcast / Figaro / IrishJobs / Nexxt / Network eG）、またはサービス名に Network を含む申込の `publishing_company_name` を、`companies.internal_name`・`company_profiles_full` の企業名で突き合わせ、申込期間が契約期間に重なる企業をステップ 01b（`network_companies`）で除外。実行記録の `note` に `network_excluded`（除外社数）・`network_unmatched`（社名が結べなかった有効な Network 申込）・`htdb_loaded_at` を残し、働くDB 申込テーブルが 48 時間以上更新されていなければ WARN。master 881 → 863 社（契約中 364 → 356。ハーティング・ネオヴィアが契約中に戻り、Totaljobs 等の Network 契約 10 社が外れる）。事前バックアップ `cms_company_master_bak_20261030` / `cms_company_monthly_bak_20261030` / `cms_industry_benchmark_monthly_bak_20261030` | 手動実行 1.1 GB 程度（1 分 35 秒）。単体検証（新ステップのみ）は数 MB | スケジュールドクエリを PATCH で差し替え済み、転送ランの手動起動でも成功確認。`DATA_VERSION` 20 |
| 2026-10-30 | **障害対応**: 属性マートが約 500 MB になり、Worker の属性照会が「推定スキャン量 > maximumBytesBilled 200 MB」で拒否され、企業ページの円グラフが出なくなった（実際の読み取りは 35 MB）。`memberAttributesQuery` だけ上限を 2 GB に（`BuiltQuery.maxBytes`）。パーティション変更は `CREATE OR REPLACE` でできず、DROP は表の IAM を消すので見送り | — | Worker 側のみ（PR #34） |
| 2026-10-30 | **求人単位の軸を追加**。新表 `cms_company_job_monthly`（企業 × 種別 × 求人 × 月。タイトル・閲覧・応募・応募側の現ステータス st06〜st11・掲載期間。`(direct)` = 企業への直接応募）、`cms_scout_member_attributes_monthly` に `job_key`（view / application の行だけ。scout は NULL）。`jobs_all` は `jobs_latest` で 1 回だけ読み（`job_set` / `job_title`）、`jph` / `view_raw` / `app_fact` で共用。企業ページの「求人ごとの実績」の表と求人フィルタ用。**Worker 用 SA に新表の dataViewer 付与が要る**（README 作業 8）。`DATA_VERSION` 18 → 19 | 手動実行 1,694 MB | 設定 `6aee95cf-…` に反映済み・手動実行 ok（求人行 69,194・求人 22,169 件・直接応募の行 575・タイトル無し 36 行。企業 × 種別 × 月の閲覧・応募が `cms_company_monthly` の種別行と一致（差 0）。属性マート 4,310,184 行（90 万 → 430 万）。所要 約 9 分） |
| 2026-10-30 | **アカウント種別（`account_type` = プロファイルの 直接 / 紹介 / 派遣）の軸を追加**。`pcm` に `account_type`、`cms_company_master` に `account_types`（例 `直接,紹介`）/ `accounts_json`（プロファイル一覧）/ `jobs_json`（窓に掛かる求人の一覧。企業ページが任意の期間で重複排除して数える）、`cms_company_monthly` に `account_type` 列（`'__ALL__'` = 企業全体 + 種別ごとの行。全体だけ読むクエリは `WHERE account_type = '__ALL__'`）、`cms_scout_member_attributes_monthly` に `account_type` と `kind = 'application'`（応募した会員）。`view_raw` で `member_job_detail_views` を 1 回だけ読む。同じ会員が 2 種別で採用なら種別の行には両方に 1 ずつ（全体は 1）。Worker の属性照会は期間・種別で集約する形に変更（`DATA_VERSION` 17 → 18） | 手動実行 1,132 MB | 設定 `6aee95cf-…` に反映済み・手動実行 ok（`__ALL__` 12,334 行 + 直接 10,332 / 紹介 2,100 / 派遣 168 行。種別の合計 = 全体を送信・応募・閲覧・返信・選考中で確認、差 0。`jobs_json` 最大 161 KB） |
| 2026-10-29 | 企業情報の元を `company_profiles`（差分・求人掲載のあるプロファイルのみ）から **`company_profiles_full`（全プロファイル・日次全件洗い替え）** に変更（`pcm` / RA・RDS 除外 / `latest_profiles`）。求人未掲載の契約企業（A-Gold・FP GLOBAL・サイエンテックス等）の企業種別が「不明」になっていた問題を解消。1 企業に複数プロファイルがあり掲載数・日付が同点のときは `profile_id` 最小の行を採用（全件表は `recorded_on` が同一のため順序を固定） | 手動実行 920 MB 級 | 設定 `6aee95cf-…` に反映済み・手動実行 ok（master 880 行のまま、`company_type = '不明'` 12 → 0、契約中 5 → 0）。変更前の `cms_company_master` は `cms_company_master_bak_20261029` に保存 |
| 2026-10-27 | `cms_scout_member_attributes_monthly` に `kind`（scout / view）を追加し、求人を閲覧した会員の属性（`member_job_detail_views` × 会員属性）も同じ表に入れる（企業ページ「誰が求人を見ているか」）。`cms_company_master` に `jobs_window_distinct`（窓に掲載期間が重なる求人数。set_id 重複排除） | 手動実行 1,029 MB | スケジュールドクエリを PATCH で差し替え済み。`DATA_VERSION` 16 |
| 2026-10-27 | GA4 ログインの取り込みに速報表 `events_intraday_*`（前日分まで）を追加。確定表 `events_YYYYMMDD` は翌朝 09〜10 時台に作られ 07:45 の実行では前日分が無かったため。同じ (日, 企業) は確定表を優先、直近 3 日の取り直しはそのまま。速報表が無いデータセットは `INFORMATION_SCHEMA.TABLES` で確認して飛ばす | 手動実行（下記） | スケジュールドクエリを PATCH で差し替え済み。`DATA_VERSION` 15 |
| 2026-10-23 | 枠数（`scout_limit` / `job_posting_limit`）はどこにも値が無ければ 0 に（Equinix のように `companies` 側も NULL の企業）。NW 判定はプロファイルが無い企業（種別 不明）も対象に。ボードの照会（Worker）は NW を除く | 手動実行（下記） | スケジュールドクエリを PATCH で差し替え済み。`DATA_VERSION` 13 |
| 2026-10-23 | 企業種別に `NW`（Network 契約）を追加: 直接 で企業名に DaijobAgent を含まず、求人枠 0 かつ掲載 0、スカウト枠 0 かつ当月送信 0（`scouts` の当月分 26 MB を追加で読む）。契約中 7 社が該当 | 手動実行（下記） | スケジュールドクエリを PATCH で差し替え済み。`DATA_VERSION` 12 |
| 2026-10-23 | アプリの登録ページは既存の `scout_unused_companies_monthly` に `match_method = 'app'` の行を MERGE で書く（アプリ専用表 `cms_scout_unused_app` は同日中に廃止・削除）。`scout_unused_json` は同じ企業・月についてアプリの行を優先し、要素に `source`（app / sheet）を追加 | 手動実行 919.9 MB | スケジュールドクエリを PATCH で差し替え済み。`DATA_VERSION` 11 |
| 2026-10-23 | `cms_company_master` に `scout_unused_json`（`scout_unused_companies_monthly` の契約期間中の記録を JSON 配列で。(月, 理由, 補足) で重複排除）を追加。企業ページの「スカウト未利用状況」用 | 手動実行 919.9 MB | スケジュールドクエリを PATCH で差し替え済み。`DATA_VERSION` 10 |
| 2026-10-23 | 社内用テストアカウント 7196（Daijob Resume Search (Potential Non-Japanese Scouting Service)）を追加で除外 | 手動実行（下記） | スケジュールドクエリを PATCH で差し替え済み。`DATA_VERSION` 9 |
| 2026-10-23 | 社内用テストアカウント 7277（Daijob Resume Search (Working Abroad Scout)）を追加で除外 | 手動実行（下記） | スケジュールドクエリを PATCH で差し替え済み。`DATA_VERSION` 8 |
| 2026-10-23 | 社内用テストアカウント（5542 Daijob.com、8980 レジュメ更新自動リクエスト専用）を `companies_now` で除外。企業名に DaijobAGENT を含む企業は `company_type` を DA、CS 担当（`cs_owner_name_default`）を `DA`（メール NULL）に固定 | 手動実行（下記） | スケジュールドクエリを PATCH で差し替え済み。`DATA_VERSION` 7 |
| 2026-10-23 | 枠数（`scout_limit` / `job_posting_limit`）を `companies` の企業単位の値優先に変更（それまではプロファイル単位の MAX だけで、プロファイルが無い契約中 11 社が NULL、プロファイル側 0 の 8 社が 0 だった）。`dm_network_contract_candidates` の更新（`company_id` 付き 196 件）も同じ実行で反映 | 手動実行（下記） | スケジュールドクエリを PATCH で差し替え済み。`DATA_VERSION` 6 |
| 2026-10-23 | Network 契約（別管理）の企業を `companies_now` で除外（`dm_network_contract_candidates` の `company_id`（NULL 以外）に載る企業。契約中 5 社が対象外に） | 手動実行（下記） | スケジュールドクエリを PATCH で差し替え済み。`DATA_VERSION` 5 |
| 2026-10-23 | CS 担当の既定（`owner_source`）を `sf_account_owner` → `sales_staff`（企業管理ツール `active_companies.sales_staff`）に変更。メールは「名の頭文字-姓@daijob.com」の規則で導出（主要 CS 9 名は `sf_users` のメールと一致を確認） | 手動実行（下記） | スケジュールドクエリを PATCH で差し替え済み。`DATA_VERSION` 4 |
| 2026-10-23 | `companies` から `contract_from` / `contract_to` 列が消えた（ETL のスキーマ変更。同日 09:14 UTC の手動実行で `Unrecognized name: contract_from`）ため、`companies_now` で `CAST(NULL AS DATE)` に置換。マートの列 `contract_from` / `contract_to` は NULL になる（画面の SF 契約期間の表示には影響なし） | – | 同上 |
| 2026-10-23 | `companies.publishing_sites` に `WAWW` を含む企業を `companies_now` で除外（ボード・企業詳細・KPI・ベンチマーク母集団すべてから外れる） | 手動実行（下記） | スケジュールドクエリを PATCH で差し替え済み。`DATA_VERSION` 3 |
| 2026-10-23 | `cms_company_master.company_type` の `紹介（派遣含む）` を `紹介` / `派遣` に分割（`company_profiles.company_type = '派遣'` を独立）。ベンチマークの種別群も同じ値で再計算 | 手動実行 919.5 MB | スケジュールドクエリ（設定 ID 上記）を Data Transfer API の PATCH で差し替え済み。`DATA_VERSION` 2 |

## 手元での検証（claude_analysis の認証キーが必要）

```bash
cd /home/user/claude_analysis && python3 02_データエンジニアリング/scripts/fetch-bq-credentials.py   # /tmp/bq-key.json
# 構文確認（スクリプトはバイト数が出ない）
bq --location=asia-northeast1 query --use_legacy_sql=false --dry_run < bq/marts/scheduled_query.sql
# 手動実行（上限 6 GB）
bq --location=asia-northeast1 query --use_legacy_sql=false --maximum_bytes_billed=6000000000 < bq/marts/scheduled_query.sql
# 実行記録
bq query --use_legacy_sql=false 'SELECT * FROM `bq-hgt.dwh.cms_refresh_log` ORDER BY finished_at DESC LIMIT 5'
```

`bq` CLI がサンドボックスで認証できないときは REST（`jobs.query`）を直接叩く（鍵 JSON → google-auth → POST）。Worker と同じ方式。

## 失敗時
- スクリプトは `BEGIN … EXCEPTION` で `cms_refresh_log` に `error` 行を残す。Worker は前日の `dataVersion` で配信を続け、画面の左レールに「今朝の更新に失敗」と出る
- 再実行は冪等（全件差し替え / 当日分の DELETE → INSERT）。同じ日に何度実行してもよい

## AI 機能の日次マート cms_ai_*（2026-11-27〜。Worker が読む）

② スカウト文面の AI 作成（[docs/AI機能.md](../docs/AI機能.md)）の材料。以前の「セッションが `ai/<機能>/sql/` の SQL で生テーブルを読む」方式は 2026-11-27 にやめた（Worker が Vertex AI を直接呼び、マートだけを読む）。SQL・列定義・置き換えと特徴の正規表現は [`ai/README.md`](./ai/README.md)。

| 項目 | 値 |
|---|---|
| スケジュールドクエリ名 | `cms_ai スカウト文面マート 日次更新（契約企業マネジメントシステム AI / 毎日JST08:10）` |
| 設定 ID | `6b16fcc5-0000-23e6-bf43-b8db38fbb212` |

> **2026-11-27: この設定は無効にしてある**（ユーザー指示。AI 機能の内容の確認が済むまで、`cms_ai_*` の日次更新を止める。Data Transfer の `disabled = true`。本体の `cms_marts 日次更新` は動いたまま）。再開は、BigQuery Studio → スケジュールドクエリ → この設定を有効にする。表は 2026-11-27 時点の内容のまま残っている。

| スケジュール | 毎日 23:10 UTC（= JST 08:10。上の cms_marts 日次更新 07:45 JST の後。`cms_company_master` を読む） |
| SQL | `ai/scout_marts.sql`（スクリプト。宛先テーブルなし） |
| 実行者 | `id-69-213@bq-hgt.iam.gserviceaccount.com` |
| 登録日 | 2026-11-27（Data Transfer API で登録。登録直後の実行 ok） |
| SQL の差し替え | 2026-11-27（求人・会員の 2 表を足した版）→ 同日、候補者の職務経歴・自己PR の表を足した版 → 同日、**その表を作らない版に差し替え**（ユーザー指示で、職務経歴・自己PR を使う機能を取り外した。表 `dwh_restricted.cms_ai_member_resumes` は削除済み）。登録された SQL と `ai/scout_marts.sql` の一致を確認（32,041 文字）。**設定は無効のまま** |

| 表 | 粒度 | 行数（2026-11-27） |
|---|---|---|
| cms_ai_dim_industry_group | 業界 → 類似業界のまとまり（48 → 12） | 48 |
| cms_ai_scout_templates | 文面（企業 × 本文。社名・URL などは置き換え済み） | 23,400（49.8 MB） |
| cms_ai_scout_sends | スカウト 1 通（返信・採用・受け取った人の属性） | 269,616（48.0 MB） |
| cms_ai_scout_drafts | CS が選んだ案（アプリが MERGE で書く） | 0 |
| cms_ai_scout_draft_outcomes | 案と送信実績の照合 | 0 |
| cms_ai_jobs | 求人の内容（求人 ID からの作成用。社名・URL などは置き換え済み。求人 ID の 2,000 番ごとにパーティション） | 42,738（97.8 MB） |
| cms_ai_member_profiles | 候補者の属性（会員 ID からの作成用。退会を除く。会員 ID の 2,000 番ごとにパーティション） | 832,665（204.7 MB） |
| cms_ai_refresh_log | 実行記録（`step = 'scout_marts'`） | 追記 |

| SQL | 読む表 | スキャン（2026-11-27 実測） | 上限 | 時間 |
|---|---|---|---|---|
| `ai/scout_marts.sql`（日次） | cms_company_master / scouts / scout_histories / **messages**（subject・body。1 回の実行で 1 回）/ member_profile_latest / member_details / **jobs_all**（本文 2 列を含む。約 1.9 GB）/ job_publish_history | 24.6 GB（レジュメの表を足す前は 24.2 GB = 足した分は `dwh_restricted.member_work_histories`・`member_resumes` の 0.43 GB。求人・会員の 2 表を足す前は 20.1 GB） | —（手動実行は `--maximum_bytes_billed=40000000000`） | 96 秒（レジュメの表を足す前は 79〜94 秒、求人・会員を足す前は 34〜40 秒） |
| Worker `ai_scout_benchmark` | cms_ai_scout_sends / cms_ai_scout_templates / cms_ai_refresh_log | dry run 93 MB（実行 69〜85 MB） | 400 MB | 1.4〜2.0 秒（キャッシュ 0.6 秒） |
| Worker `ai_scout_options` | cms_ai_scout_sends / cms_ai_refresh_log | 26 MB | 200 MB | 0.5〜0.6 秒 |
| Worker `ai_scout_outcomes` | cms_ai_scout_draft_outcomes | 0 MB | 50 MB | 0.4 秒 |
| Worker `ai_scout_drafts_merge`（書き込み） | cms_ai_scout_drafts | 0 MB | 200 MB | 1.7 秒 |
| Worker `ai_scout_job`（求人 1 件） | cms_ai_jobs | 1.6〜2.3 MB | 200 MB | 0.4〜0.5 秒 |
| Worker `ai_scout_published_jobs`（掲載中の求人の一覧。プルダウン用） | cms_ai_jobs | 約 8 MB | 200 MB | – |
| Worker `ai_scout_member`（会員 1 人） | cms_ai_member_profiles | 0.3〜0.4 MB | 400 MB | 0.4〜0.55 秒 |

- `messages` はパーティションもクラスタリングも無く、件名と本文を読むと期間によらず毎回 約 18.4 GB。日次の 1 回だけにして、依頼ごとには読まない（以前は依頼 1 件につき 1 回 18.4 GB）
- Worker 用 SA（`cms-bq-reader@bq-hgt`）に、読む 6 表（`cms_ai_jobs`・`cms_ai_member_profiles` を含む。この 2 表は 2026-11-27 時点でまだ付けていない）の dataViewer と、`cms_ai_scout_drafts` の dataEditor を表単位で付ける（コマンドは [`ai/README.md`](./ai/README.md)）。`dwh_restricted.cms_ai_member_resumes` の dataViewer も表単位（データセットの ACL は変えない。まだ付けていない。付けるまでは、候補者は属性だけで返る）
- スキャン量は `npm run dryrun` で測り直す（AI の 7 つの照会も入っている）
