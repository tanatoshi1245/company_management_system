---
tags: [domain/scout, domain/company-behavior, layer/application, type/app-spec, table/cms_company_master, table/cms_company_monthly, table/scout_unused_companies_monthly, table/cms_scout_unused_monthly]
related:
  - "[[README]]"
  - "[[docs/指標定義]]"
  - "[[features/company/README]]"
status: active
---

# features/scoutUnused — スカウト未利用の理由・補足の登録とダッシュボード

## 役割
**2 タブ（2026-11-30〜。`tab=dashboard`）**: 「理由の登録」（下の従来の画面）と「ダッシュボード」（登録された理由の集計。2024-05 以降）。
ダッシュボード = 集計タイル 4 枚（登録数（期間計）/ 月平均 / 最多の理由 / 理由の記入なし）→ 理由の月別推移（折れ線。上位 5 つの理由 + その他。「表で見る」あり）→ 理由ごとの構成比（円。上位 5 + その他）と 登録数（棒。月別 ⇄ CS 担当別）。絞り込みは 期間（開始月〜終了月。既定はデータのある直近 12 か月）/ CS 担当 / 契約体系 で、ブラウザ側で再計算する（取得は 1 回）。理由の色は理由の番号ごとに固定（`reasonColor`。折れ線と円で同じ色。絞り込みで順位が変わっても変えない）。

理由の登録タブ: **対象月（前月・2 か月前・3 か月前から選ぶ。既定は前月。2026-12-01〜。それまでは前月固定）**に「1 日でも求人を掲載しながらスカウトを 1 件も送らなかった、今日時点で契約中の企業（DA / RPO / NW 以外。枠数では絞らない）」と CS 担当を 種別 / CS 担当 / 企業名 / 理由 / 補足 / 登録 の列で並べ、プルダウン（理由 8 件）と自由記述（補足 500 文字）で登録する。広告掲載（`contractKind = 'ad'`）の企業は企業名を薄い黄色で強調する。フィルタは 担当 = 自分 / CS 担当 / 登録状況 / 企業種別 / 契約種別 / 検索で、選択肢の件数は他のフィルタに連動する（ボードと同じ）。保存先は D1 `scout_unused_entries`（正）。保存のたびにシート取込と同じ表 BigQuery `dwh.scout_unused_companies_monthly` に `match_method = 'app'` の行として MERGE で写し（シートの行には触らない）、翌朝のマートで `cms_company_master.scout_unused_json` に統合される（同じ企業・月はアプリの行がシートの行より優先）。企業ページの「スカウト未利用状況」には D1 の最新を即時に重ねて表示する。

## 依存するデータ（画面要素 → API → マート列 → BQ 元テーブル）
| 画面要素 | API | マート.列 / D1 | BQ 元テーブル |
|---|---|---|---|
| 対象企業（前月に掲載あり・前月の送信 0・今日時点で契約中）、種別、CS 担当、契約種別（広告掲載の強調・フィルタ） | `GET /api/board?month=<前月>` | `cms_company_monthly.jobs_in_month / scout_sent`、`cms_company_master.contract_state / cs_owner_name_default / company_type / account_types / contract_kind` | companies, job_publish_history, scouts, active_companies, company_profiles_full |
| 登録済みの理由・補足・BQ 反映状態 | `GET /api/scout-unused?month=` | D1 `scout_unused_entries` | — |
| BQ に既にある記録（シート取込。入力欄の初期値と「登録済み」の表示） | 同上 | `cms_company_master.scout_unused_json`（`source = 'sheet'`） | scout_unused_companies_monthly |
| 保存 / 削除 | `PUT / DELETE /api/scout-unused/:companyId/:month` | D1 + `audit_log` → BQ `scout_unused_companies_monthly`（`match_method = 'app'` の行を MERGE） | — |
| BQ に再同期 | `POST /api/scout-unused/sync` | D1 の `bq_synced_at` が無い / 古い行 | — |
| ダッシュボード（推移・構成比・登録数） | `GET /api/scout-unused/stats` | `cms_scout_unused_monthly`（対象月 × 企業 = 1 行。理由・CS 担当・出所・今日の企業種別 / 契約プラン）に D1 `scout_unused_entries` の最新の登録を重ねて、月 × 理由 × CS 担当 × 種別 × プラン で数えたもの | scout_unused_companies_monthly |

## URL 状態
対象月は `month=YYYY-MM`（前月〜3 か月前だけ有効。空 = 前月で、前月を選んだら URL から外す。範囲外は前月として開く。`registerMonths` / `resolveRegisterMonth`。絞り込みの「クリア」では対象月は変えない）。過去の月を選んでも、並ぶのは**今日時点で契約中**の企業（その月のあとに契約が終わった企業は出ない）。`mine=1`（担当 = 自分）、`owner=a,b`（CS 担当。複数選択）、`status=none|done|unsynced`（登録状況: 未登録 / 登録済み（アプリ or シート）/ BQ 未反映）、`type=直接,紹介`（企業種別。副アカウントの種別でも一致）、`plan=ad,success_fee,success_nofee`（契約体系 = 企業種別マスターの契約プラン。2026-11-30 に `kind` から変更）、`q`（企業名・担当）。クリアで全部消す。登録済みの行も同じ欄で編集でき、変更すると登録ボタンが有効になって PUT で更新する。

ダッシュボードタブ: `tab=dashboard`、`dfrom` / `dto`（期間）、`drep=a,b`（CS 担当）、`dplan=ad,…`（契約体系）、`dby=rep`（棒を CS 担当別に）。タブを切り替えても互いの絞り込みは残る。

ダッシュボードの絞り込みパネル（2026-11-30〜。`components/ui/FilterPanel.tsx`）: 上段 = 期間（前へ / 開始月〜終了月 / 次へ。前へ・次へは同じ月数だけずらす）・対象を絞る（CS 担当・契約体系・**企業種別**（`dtype=直接,紹介…`。今日の企業種別。マスタに無い企業は 不明））。下段 = クイック選択（直近 3 / 6 / 12 か月・全期間。`dashPreset`）・表示中の条件の要約（期間・月数・登録件数）・選択中の条件のチップ（✕ で 1 つずつ外す）・リセット（既定 = 直近 12 か月・すべて。既定と同じ期間は URL に書かない）

テスト環境（`meta.martEnv = 'staging'`）では登録は D1 にだけ保存され、BigQuery には書き込まない（画面に注記を出す）。

## 編集するときの入口
ScoutUnusedPage.tsx（タブと URL 状態）→ components/RegisterTab.tsx（一覧・行ごとの保存）/ components/DashboardTab.tsx（ダッシュボード）→ dashboardModel.ts（絞り込み `filterStats`・集計 `buildDashboard`・理由の色）/ scoutUnusedModel.ts（対象企業の判定 `isScoutUnused`）→ locale.ts（日本語 / 英語の文言）。旧: ScoutUnusedPage.tsx（一覧・行ごとの保存）→ `src/shared/schema/scoutUnused.ts`（入力・応答）→ Worker `routes/scoutUnused.ts` → `d1/scoutUnusedRepo.ts` / `services/scoutUnusedService.ts`（BQ MERGE・企業ページへの重ね合わせ）→ `sql/scoutUnused.ts`。理由の文言は `src/shared/labels.ts` の `SCOUT_UNUSED_REASONS`（シート取込と同じ文言を保つ）。

## テスト
tests/app/scoutUnused.test.tsx, tests/app/scoutUnusedDashboard.test.tsx, tests/worker/scoutUnused.test.ts, tests/worker/series.test.ts（/stats）
