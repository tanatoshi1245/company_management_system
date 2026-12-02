---
tags: [layer/application, type/guide]
related:
  - "[[features/csDeck/slides/README]]"
  - "[[docs/月次レポート]]"
status: active
---

# `review.points` — 良かった点と改善できる点

## 役割
左 = 良かった点、右 = 改善できる点（最大 4 つずつ）。見出しの色に加えて、言葉（良かった点 / 改善できる点）で区別する。

## 直したいときに開くファイル
| 直したいもの | ファイル |
|---|---|
| 文言（タイトル・リード文・見出し・注記） | `text.ts` |
| 並び・部品 | `Slide.tsx` |
| 色・余白 | `src/app/styles/deck-slide.css` の末尾（`cd-*`） |
| 出す条件 | `csDeckModel.ts` の `planSlides`（どちらか 1 つ以上あるとき） |

## 依存するデータ
CS の入力（`good`・`improve`）。最初は、数値から出した候補が入る（`src/shared/csDeck/insights.ts`。規則は docs/月次レポート.md §4）。
