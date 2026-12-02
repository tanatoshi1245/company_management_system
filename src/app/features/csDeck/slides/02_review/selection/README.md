---
tags: [layer/application, type/guide]
related:
  - "[[features/csDeck/slides/README]]"
  - "[[docs/月次レポート]]"
status: active
---

# `review.selection` — 現時点の選考状況

## 役割
先方へのヒアリングで聞いた、ポジションごとの選考の段階・人数・補足を表で出す。リード文は、選考中（書類選考〜最終面接）と、内定・入社予定の人数の合計。出典に「貴社へのヒアリング（◯日時点）」。

## 直したいときに開くファイル
| 直したいもの | ファイル |
|---|---|
| 文言（タイトル・リード文・見出し・注記） | `text.ts` |
| 並び・部品 | `Slide.tsx` |
| 色・余白 | `src/app/styles/deck-slide.css` の末尾（`cd-*`） |
| 出す条件 | `csDeckModel.ts` の `planSlides`（1 行以上入れたとき） |

## 依存するデータ
CS の入力（`CsDeckInput.selection`・`hearingDate`。D1 `cs_decks`）。**マートの数値は使わない**（入力欄の下に、参考としてシステムの件数を出すだけ）。段階の一覧は `src/shared/csDeck/schema.ts` の `SELECTION_STAGES`、数え方は `text.ts` の `ACTIVE_STAGES`・`OFFER_STAGES`。
