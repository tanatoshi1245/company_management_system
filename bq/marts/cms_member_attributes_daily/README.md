---
tags: [domain/company-behavior, domain/scout, domain/application, layer/engineering, type/data-mart-spec, source/bq-internal, table/cms_member_attributes_daily, table/member_details, table/scouts, table/member_applications, table/member_job_detail_views]
related:
  - "[[bq/README]]"
  - "[[docs/数値の出所]]"
  - "[[bq/marts/cms_scout_member_attributes_monthly/README]]"
status: active
---

# `bq-hgt.dwh.cms_member_attributes_daily` — 会員属性の内訳の日付版（企業ページの円グラフの 週別 / 日別）

**粒度**: usage_date × company_id × kind（scout / view / application）× account_type × job_key（view / application のみ）× attribute_type × attribute_value。**更新**: 全件差し替え（2026-11-30〜。ステップ 14b）。**日付でパーティション**、`company_id, attribute_type` でクラスタ。約 829 万行・831 MB。

`cms_scout_member_attributes_monthly` と同じ中間表（TEMP `attr_long` = 対象 1 件 × 属性 1 値、日付つき）から集計する。月で足すと月次の `scouts` に一致（2026-11-30 に 2 属性・507,746 行で確認）。月次と違う点: **画面に出す 8 属性だけ**（`last_occupation_group` / `member_category` / `target_flag` は持たない）、**会員数（`members`）は持たない**（distinct は日をまたいで足せない）。

## 列定義

| 列 | 型 | 意味 |
|---|---|---|
| usage_date | DATE | 送信日（scout）/ 閲覧日（view）/ 応募日（application） |
| company_id / kind / account_type / job_key | INT64 / STRING / STRING / STRING | job_key は scout では NULL |
| attribute_type / attribute_value | STRING | japanese_level / english_level / residence_prefecture / experienced_occupation / desired_occupation / current_income_range / desired_income_range / age_group。値は現在のプロフィール |
| scouts | INT64 | 送信数 / 閲覧数 / 応募数 |
| interested_scouts | INT64 | 興味あり返信のあったスカウト数（view / application は 0） |
| refreshed_at | TIMESTAMP | |

## 元テーブル（依存するデータ）

scouts, scout_histories, member_job_detail_views, member_applications, member_details, member_profile_latest（ビュー）

## 読み取り
`memberAttributesDailyQuery`（`/attributes` に日付を渡したとき）。日付のパーティションで期間を絞り、`company_id` のクラスタで 1 社分だけ読む。推定は期間のパーティション全体になるため（30 日で約 40 MB）、この照会だけ上限を 4 GB にしている（実際の課金は読んだ分だけ）。

## 更新
`bq/marts/scheduled_query.sql`（毎日 22:45 UTC = 07:45 JST）。生成ロジックの変更時は Worker の `src/worker/sql/` と `src/shared/schema/` を合わせ、`DATA_VERSION` を +1 する。テスト環境は同じ SQL から作る `cms_stg_*`（`docs/リリースフロー.md`）。
