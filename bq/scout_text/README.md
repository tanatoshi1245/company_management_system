---
tags: [domain/scout, domain/company-behavior, layer/engineering, type/data-mart-spec, source/bq-internal, table/cms_scout_text_templates, table/cms_scout_text_segments, table/cms_scout_text_company_occ, table/scouts, table/scout_histories, table/messages, table/member_details, table/member_applications, table/sf_employees, table/sf_accounts, table/company_profiles_full, table/cms_company_master]
related:
  - "[[bq/README]]"
  - "[[docs/数値の出所]]"
  - "[[docs/リリースフロー]]"
  - "[[src/app/features/company/README]]"
status: active
---

# bq/scout_text — NotebookLM 用のスカウト文面データ（`cms_scout_text_*` 3 表）

## 役割

企業ページ「スカウトの実績」タブの **NotebookLM 用のスカウト文面データ**（`GET /api/companies/:id/scout-text`）が読む表を作る。
CS が契約中の企業のスカウト文面を NotebookLM で添削するために、企業ごとの **文面（件名・本文）・実績・受信者の属性の構成・職種の中央値** をまとめる。

日次のマート（`bq/marts/scheduled_query.sql`）とは別のスクリプトにしてある。理由は、`messages`（パーティションなし・約 20 GB）の本文を毎回全件読むため。日次に入れると毎日 +20 GB になる。

| ファイル | 内容 |
|---|---|
| `scheduled_query.sql` | 3 表を作るスクリプト（全件差し替え。再実行は冪等） |
| `mask_text.js` | 件名・本文のマスキング（BigQuery の JavaScript UDF の本体。スクリプトの `mask_text` に同じものが入っている。`tests/repo/scout-text-mask.test.ts` が一致と伏せ方を検証） |

## 定義

NotebookLM のソース（claude_analysis `01_データ分析/スカウト分析/分析結果一覧とコード/20261223_直接採用_職種別返信率中央値以上企業_新規スカウト/`）に合わせてある。

| 項目 | 定義 |
|---|---|
| 期間 | 送信日（`scouts.sent_at`）が **前日までの直近 1 年**（`window_from`〜`window_to`） |
| 対象企業 | `cms_company_master` に居る企業（Network 契約 `NW` を除く）。プロファイル → 企業は `company_profiles_full` の最新。RA（4928 / 14508）・RDS（7080）は除外 |
| 対象会員 | `member_details` の最新スナップショットで `retired_on IS NULL`（退会者を除く） |
| 新規スカウト | スカウトごとに、企業が最初に送ったメッセージ 1 通（`messages.is_from_company = 1` の最初の 1 通。再送・返信後のやり取りは含めない） |
| 興味あり返信 | `scout_histories` で `from_status IN ('質問する', '開封のみ') AND to_status = '興味あり'` の行があるスカウト |
| 職種（大） | 受信者の `member_details.last_occupation` を 12 区分に寄せたもの（claude_analysis `00_セマンティックレイヤー/最終経験職種_グルーピング定義.md`）。空は `(未入力)`、どれにも当たらなければ `不明` |
| 職種（中） | `last_occupation` の ` - ` の前 |
| 文面 | 企業 × マスク後の件名 × 空白をそろえたマスク後の本文。宛名だけ違う文面は同じ文面になる。**同じ文面を 3 通以上送ったものだけ**載せる（個別に書いた文面は受信者の経歴が入りやすいため） |
| 職種の中央値 | 企業種別が `直接`（`cms_company_master.company_type`）で、業界が「人材紹介会社」でない企業のうち、その職種へ **10 通以上**送った企業の興味あり返信率の中央値（`(未入力)`・`不明` には無い） |
| 採用 | その企業に採用された会員: `scouts.application_status = '11.採用'` / 送信日以降に同じ企業への応募が `11.採用`（`member_applications`）/ Salesforce の採用決定者（`sf_employees`。`IsDeleted` を除く）に同じ会員 × 同じ企業（`sf_accounts.Daijob_ID__c` / `Daijob_ID_Others__c`）で、登録日が送信日以降 |

### 分析（NotebookLM のソース）との違い

- 期間が動く（分析は 2025-12-14〜2026-12-13 の固定。こちらは実行日の前日までの 1 年）。**職種の中央値も毎回計算し直す**ので、ソースに書いてある中央値とは少し違う値になる。企業数の少ない職種（クリエイティブ・電機・機械 = 30 社前後）は 0% の企業が多く、期間が数日ずれるだけで中央値が動く
- 対象企業は直接採用だけでなく、マートに居る企業すべて（紹介・派遣・RPO・Daijob Agent も文面を出せる）。中央値の母集団だけ直接採用
- 直接採用の判定は `cms_company_master.company_type`（今の種別）。分析は送信日の種別（企業種別マスターの日次の行）と契約期間で絞っていた
- 採用は「送信日以降に採用」の判定に、その会員 × 企業の**最後の**採用の日を使う（分析は最初の日）
- マスキングは全角の 0 で始まる電話番号も伏せる（分析の規則には無い）

## 個人情報の扱い

- 表に **会員 ID・スカウト ID・氏名は持たない**。受信者の属性は 文面 × 職種（大） ごとの構成（上位 5 つの値と通数）と、年齢の四分位だけ
- 本文・件名は表に入れる前にマスクする: メールアドレス → `[メールアドレス]`、電話番号 → `[電話番号]`、会員 ID → `[会員ID]`、冒頭 2 行の宛名（氏名）→ `〇〇様` / `Dear Candidate`（本文中の同じ氏名も置き換える）
- 同じ文面の送信が 3 通未満の文面は載せない
- 残りうるもの: 企業の担当者名・社名（企業が自分で書いた情報）、宛名以外の場所に書かれた受信者の氏名（冒頭 2 行に宛名が無い文面）。気づいたら `mask_text.js` に規則を足す

## 列定義

### `bq-hgt.dwh.cms_scout_text_templates`（企業 × 文面。`CLUSTER BY company_id`）

| 列 | 型 | 意味 |
|---|---|---|
| company_id | INT64 | 企業 ID |
| template_key | STRING | 文面のキー（`MD5(company_id, マスク後の件名, 空白をそろえたマスク後の本文)` の 16 進 32 桁）。画面の「文面 ID」は先頭 8 桁 |
| rank_in_company | INT64 | 企業の中での順位（送信の多い順 → 最初の送信日の早い順） |
| subject / body | STRING | マスク後の件名・本文（その文面で最初に送った 1 通のもの） |
| body_chars | INT64 | 本文の文字数 |
| sends / replies | INT64 | 送信数 / 興味あり返信のあったスカウト数 |
| auto_sends | INT64 | うち自動スカウト（`scouts.is_auto_scout`） |
| hires | INT64 | 採用された会員数（distinct） |
| first_sent_on / last_sent_on | DATE | その文面を送った最初 / 最後の日 |
| window_from / window_to | DATE | 集計した期間 |
| refreshed_at | TIMESTAMP | 作り直した日時 |

### `bq-hgt.dwh.cms_scout_text_segments`（企業 × 文面 × 受信者の職種（大）。`CLUSTER BY company_id`）

| 列 | 型 | 意味 |
|---|---|---|
| company_id / template_key / occ_l | INT64 / STRING / STRING | 企業・文面・受信者の最終経験職種（大） |
| sends / replies / auto_sends / hires | INT64 | 上と同じ（その職種あての分） |
| age_n | INT64 | 年齢のある受信者の数（15〜90 歳の値だけ） |
| age_p25 / age_p50 / age_p75 | INT64 | 年齢の四分位（`APPROX_QUANTILES`） |
| occ_mid_json / nationality_json / residence_json / japanese_json / english_json | STRING | 最終経験職種（中）/ 国籍 / 現住所（`country_of_residence`）/ 日本語レベル / 英語レベル の上位 5 つ。`[{"v":値,"n":通数}]`。空は `(未入力)` |
| refreshed_at | TIMESTAMP | |

### `bq-hgt.dwh.cms_scout_text_company_occ`（企業 × 受信者の職種（大）。`CLUSTER BY company_id`）

| 列 | 型 | 意味 |
|---|---|---|
| company_id / occ_l | INT64 / STRING | |
| sends / replies | INT64 | その企業のその職種あての新規スカウト全体（文面を載せていないスカウトも含む） |
| sends_with_text | INT64 | うち、文面を載せているスカウトの数 |
| bench_median_rate | FLOAT64 | 職種の中央値（上の定義） |
| bench_companies | INT64 | 中央値の母集団の企業数 |
| window_from / window_to / refreshed_at | DATE / DATE / TIMESTAMP | |

## 元テーブル（依存するデータ）

`scouts`、`scout_histories`、`messages`（subject / body）、`member_details`、`member_applications`、`sf_employees`、`sf_accounts`、`company_profiles_full`、`cms_company_master`

## 更新

- **本番**: 週 1 回のスケジュールドクエリ（火曜 08:20 JST = 月曜 23:20 UTC。日次マート 07:45 JST の後）。**2026-12-24 に登録済み**: 名前 `cms_scout_text 週次更新（契約企業マネジメントシステム / NotebookLM 用のスカウト文面データ / 毎週火曜JST08:20）`、設定 ID `6b487217-0000-2844-9c1c-9898fbcb393d`、実行者は日次マートと同じサービスアカウント。SQL を変えたら、この設定にも貼り替える
- **テスト環境**: 手動。`npm run scout-text:staging-sql > /tmp/cms_stg_scout_text.sql` → BigQuery で実行。`cms_stg_scout_text_*` に作り、企業は `cms_stg_company_master` を読む
- スキャン量: **約 21.5 GB / 回**（`messages` の件名・本文 19.8 GB + その他 約 1.6 GB）。所要 約 1 分

| 日付 | 実行 | スキャン | 結果 |
|---|---|---|---|
| 2026-12-24 | **本番（`cms_scout_text_*`）を初回作成**（ユーザーの OK のあと。手動実行 → スケジュールドクエリを登録） | 20.0 GB・63 秒 | templates 4,756 行（497 社・送信 200,570 通・10.7 MB）、segments 24,993 行（10.3 MB）、company_occ 5,143 行（0.5 MB）。期間 2025-12-24〜2026-12-23。文面の合計 = 文面 × 職種 の合計（不一致 0 件）・3 通未満の文面 0 件・件名 / 本文に残ったメールアドレス 0 件 |
| 2026-12-23 | テスト環境用（`cms_stg_scout_text_*`）を初回作成 | 21.46 GB・54 秒 | templates 4,754 行（482 社・送信 199,580 通・11.1 MB）、segments 25,036 行（10.8 MB）、company_occ 5,007 行（0.5 MB）。期間 2025-12-23〜2026-12-22 |

確認（2026-12-23）: 分析の検証用 5 件（Nagarro・Teleperformance Malaysia・エデューレエルシーエー・ミナモフーズ・ジャパン・白馬スプリングスホテル）で、文面の送信数（61 / 346 / 82 / 187 / 135）と 文面 × 職種 の実績・受信者の属性の構成が分析の値と一致。企業 × 職種 の送信数の差（例 168 → 180）は期間が 9 日ずれた分。マスキングは分析の Python 版と、手元の 5,318 件の件名・本文で出力が一致（全角の電話番号の 1 件を除く）。

## Worker 側

読み取り SQL = `src/worker/sql/scoutText.ts`（3 ビルダー。企業 ID と上限は `@param`）、組み立て = `src/worker/services/scoutTextService.ts`、応答の型 = `src/shared/schema/scoutText.ts`、文面（Markdown）の組み立て = `src/shared/scoutTextDoc.ts`。
列や定義を変えたら、これらと `SCOUT_TEXT_VERSION`（+1）を合わせる。
