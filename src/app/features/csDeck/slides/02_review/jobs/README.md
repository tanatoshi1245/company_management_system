---
tags: [layer/application, type/guide]
related:
  - "[[features/csDeck/slides/README]]"
  - "[[docs/月次レポート]]"
status: active
---

# `review.jobs` — 求人別の実績

## 役割
求人ごとの閲覧数・応募数・応募率を、閲覧の多い順に 12 件まで出す（`csDeckModel.ts` の `JOBS_ROWS`）。Hot Job を設定した求人には印を付ける。企業への直接応募の行は出さない。求人が届くまで・1 件も無いときは出さない。

## 入る型
成果報酬・定例 = 必ず入る、成果報酬・更新 = 既定で入る、前金の 2 つの型 = 足せる。型ごとの並びは `src/shared/csDeck/presets.ts`。

## 直したいときに開くファイル
| 直したいもの | ファイル |
|---|---|
| 文言（タイトル・リード文・見出し・注記。日本語 / 英語） | `text.ts`（`TEXT.ja`・`TEXT.en` を同じキーで） |
| 並び・部品 | `Slide.tsx` |
| 色・余白 | `src/app/styles/deck-slide.css` の末尾（`cd-*`） |
| 出す条件（中身が無いときに外す） | `csDeckModel.ts` の `hasContent` |
| 入力欄 | `components/InputPanel.tsx`（入力なし） |

## 依存するデータ
`/api/companies/:id/jobs`（`cms_company_job_monthly`）。期間は、定例 = 対象月、更新 = 期間全体。13 件目以降は載せない（注記に全体の件数を書く）。

## テスト
`tests/app/csDeck.test.tsx`（「すべてのテンプレートが描ける」「スライドの中身」）。
