---
tags: [layer/application, type/guide]
related:
  - "[[features/csDeck/slides/README]]"
  - "[[docs/月次レポート]]"
status: active
---

# `cover` — 表紙

## 役割
資料の名前（月次ご報告）・企業名・対象月・作成日・CS 担当を出す。途中の月は「◯日時点の実績」、サンプルデータは【サンプル】を添える。

## 直したいときに開くファイル
| 直したいもの | ファイル |
|---|---|
| 文言（タイトル・リード文・見出し・注記） | `text.ts` |
| 並び・部品 | `Slide.tsx` |
| 色・余白 | `src/app/styles/deck-slide.css` の末尾（`cd-*`） |
| 出す条件 | `csDeckModel.ts` の `planSlides`（必ず出す。一覧から外せない） |

## 依存するデータ
企業名・CS 担当 = `cms_company_master`（`GET /api/companies/:id` の `company.name`・`owner.name`）。対象月・作成日 = 画面の選択と今日。
