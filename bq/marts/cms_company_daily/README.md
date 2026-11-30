---
tags: [domain/company-behavior, domain/scout, domain/application, layer/engineering, type/data-mart-spec, source/bq-internal, table/cms_company_daily, table/scouts, table/scout_histories, table/member_applications, table/member_job_detail_views]
related:
  - "[[bq/README]]"
  - "[[docs/数値の出所]]"
  - "[[bq/marts/cms_company_monthly/README]]"
status: active
---

# `bq-hgt.dwh.cms_company_daily` — 企業 × アカウント種別 × 日の実績（企業ページの 週別 / 日別）

**粒度**: usage_date × company_id × account_type（`__ALL__` = 企業全体、直接 / 紹介 / 派遣 = アカウント種別ごと）。**動きのあった日だけ**（全部 0 の日は行が無い。Worker が 0 で埋める）。窓 = 13 か月前の月初〜前日。**更新**: 全件差し替え（2026-11-30〜。ステップ 11b）。月でパーティション、`company_id` でクラスタ。

`cms_company_monthly` と同じ fact（`scout_fact` / `app_fact` / `view_day` / `hire_fact`）・同じ数え方の日付版。**月で足し上げると `cms_company_monthly` の同名列に一致する**（2026-11-30 に全 25,270 行（企業 × 種別 × 月）で 閲覧・応募・送信・興味あり返信・採用（応募 / スカウト経由）・選考中・採用ステータスの差 0 を確認）。

## 列定義

| 列 | 型 | 意味 |
|---|---|---|
| usage_date / company_id / account_type | DATE / INT64 / STRING | |
| job_views | INT64 | その日の求人閲覧数（閲覧レコード数） |
| applications | INT64 | その日の応募数（応募日） |
| scout_sent | INT64 | その日のスカウト送信数（送信日） |
| interested_by_reply | INT64 | その日に「興味あり」返信があったスカウト数（初回返信日。送信日は問わない） |
| hires / hires_from_application / hires_from_scout | INT64 | 採用（会員 × 企業で重複排除）。日付は採用の起点日（応募日 / 興味あり返信日。採用日は無い） |
| st06_interview_adjusting … st11_hired | INT64 | その日に応募した人・興味あり返信した人の、今の選考ステータス別件数（応募 + スカウト） |
| refreshed_at | TIMESTAMP | |

## 元テーブル（依存するデータ）

scouts, scout_histories, member_applications, member_job_detail_views, company_profiles_full（profile → company・アカウント種別）

## 読み取り
`src/worker/sql/companyDetail.ts` の `companyDailyQuery`（`GET /api/companies/:id/series`）。1 社・期間で数 MB。

## 更新
`bq/marts/scheduled_query.sql`（毎日 22:45 UTC = 07:45 JST）。生成ロジックの変更時は Worker の `src/worker/sql/` と `src/shared/schema/` を合わせ、`DATA_VERSION` を +1 する。テスト環境は同じ SQL から作る `cms_stg_*`（`docs/リリースフロー.md`）。
