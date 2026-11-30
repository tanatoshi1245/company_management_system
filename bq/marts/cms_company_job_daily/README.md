---
tags: [domain/company-behavior, domain/application, layer/engineering, type/data-mart-spec, source/bq-internal, table/cms_company_job_daily, table/member_applications, table/member_job_detail_views, table/jobs_all]
related:
  - "[[bq/README]]"
  - "[[docs/数値の出所]]"
  - "[[bq/marts/cms_company_job_monthly/README]]"
status: active
---

# `bq-hgt.dwh.cms_company_job_daily` — 企業 × アカウント種別 × 求人 × 日（求人の表・求人フィルタの 週別 / 日別）

**粒度**: usage_date × company_id × account_type × job_key（`set_id`、無ければ `job_id`。企業への直接応募は `(direct)`）。閲覧か応募がある日だけ。**更新**: 全件差し替え（2026-11-30〜。ステップ 11c）。月でパーティション、`company_id, job_key` でクラスタ。約 39 万行・42 MB。

`cms_company_job_monthly` と同じ数え方の日付版（月で足すと閲覧・応募が全 68,443 行で一致。2026-11-30 確認）。タイトル・条件・掲載期間・更新日・Hot Job 期間は持たない（Worker が同じ企業の `cms_company_job_monthly` の行を `job_key` で結合する）。

## 列定義

| 列 | 型 | 意味 |
|---|---|---|
| usage_date / company_id / account_type / job_key | DATE / INT64 / STRING / STRING | |
| job_views | INT64 | その日の閲覧数（`(direct)` は 0） |
| applications / hires_from_application | INT64 | その日の応募数 / そのうち今のステータスが `11.採用` |
| st06_interview_adjusting … st11_hired | INT64 | その日に応募した人の今の選考ステータス別件数（応募側だけ） |
| refreshed_at | TIMESTAMP | |

## 元テーブル（依存するデータ）

member_job_detail_views, member_applications, jobs_all（set_id）, company_profiles_full

## 読み取り
`companyJobsDailyQuery`（`/jobs` に日付を渡したとき。求人の属性を付けるため `cms_company_job_monthly` も月の絞り込みなしで読む = 推定 約 23 MB、上限 200 MB）、`companyJobDailyQuery`（`/series?job=`）。

## 更新
`bq/marts/scheduled_query.sql`（毎日 22:45 UTC = 07:45 JST）。生成ロジックの変更時は Worker の `src/worker/sql/` と `src/shared/schema/` を合わせ、`DATA_VERSION` を +1 する。テスト環境は同じ SQL から作る `cms_stg_*`（`docs/リリースフロー.md`）。
