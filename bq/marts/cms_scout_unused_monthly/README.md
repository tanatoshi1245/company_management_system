---
tags: [domain/scout, domain/company-behavior, layer/engineering, type/data-mart-spec, source/bq-internal, table/cms_scout_unused_monthly, table/scout_unused_companies_monthly]
related:
  - "[[bq/README]]"
  - "[[docs/数値の出所]]"
  - "[[src/app/features/scoutUnused/README]]"
status: active
---

# `bq-hgt.dwh.cms_scout_unused_monthly` — スカウト未利用の記録（対象月 × 企業 = 1 行。ダッシュボード用）

**粒度**: month × entity_key（企業）。**2024-05 以降**（理由が今の 8 区分になった月。2024-04 は旧区分のため入れない）。**更新**: 全件差し替え（2026-11-30〜。ステップ 14c）。約 2,700 行。

`scout_unused_companies_monthly`（シート取込 + アプリの登録 `match_method = 'app'`）は同じ企業が複数プロファイルで重複するため、対象月 × 企業で 1 行にまとめる: **アプリの行 → 理由のある行 → 取込の新しい行** の順で 1 つ選ぶ。`company_id` の無い行（突合できなかったシートの行）はプロファイル ID / 企業名を `entity_key` にして 1 件と数える。

## 列定義

| 列 | 型 | 意味 |
|---|---|---|
| month / month_ym | DATE / STRING | 対象月（月初）/ `YYYY-MM` |
| entity_key | STRING | 企業の識別（`company_id`、無ければ `p<profile_id>`、それも無ければ `n:<企業名>`） |
| company_id / company_name | INT64 / STRING | |
| sales_rep | STRING | CS 担当（シート取込 = 記入時の DGR 側営業担当、アプリの登録 = 企業の CS 担当） |
| unused_reason | STRING | 理由（番号付きの原文。未記入は NULL） |
| source | STRING | `sheet` / `app` |
| company_type / contract_plan_unified | STRING | 今日の企業種別・契約プラン（契約企業マスタ `cms_company_master` に無い企業は NULL） |
| refreshed_at | TIMESTAMP | |

## 元テーブル（依存するデータ）

scout_unused_companies_monthly, cms_company_master（company_base）

## 読み取り
`src/worker/sql/scoutUnused.ts` の `scoutUnusedStatsQuery`（`GET /api/scout-unused/stats`）。Worker が D1 `scout_unused_entries` の最新の登録を重ねてから集計する（`buildScoutUnusedStats`）。

## 更新
`bq/marts/scheduled_query.sql`（毎日 22:45 UTC = 07:45 JST）。生成ロジックの変更時は Worker の `src/worker/sql/` と `src/shared/schema/` を合わせ、`DATA_VERSION` を +1 する。テスト環境は同じ SQL から作る `cms_stg_*`（`docs/リリースフロー.md`）。
