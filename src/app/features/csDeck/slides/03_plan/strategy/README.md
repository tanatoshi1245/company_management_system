---
tags: [layer/application, type/guide]
related:
  - "[[features/csDeck/slides/README]]"
  - "[[docs/月次レポート]]"
status: active
---

# `plan.strategy` — 来月の戦略

## 役割
来月に取り組むことを、施策・具体的な動き・目安のカードで出す（最大 4 つ）。タイトルの月は、対象月の翌月。

## 直したいときに開くファイル
| 直したいもの | ファイル |
|---|---|
| 文言（タイトル・リード文・見出し・注記） | `text.ts` |
| 並び・部品 | `Slide.tsx` |
| 色・余白 | `src/app/styles/deck-slide.css` の末尾（`cd-*`） |
| 出す条件 | `csDeckModel.ts` の `planSlides`（1 つ以上あるとき） |

## 依存するデータ
CS の入力（`strategy`）。最初は、改善できる点から出した候補が入る（目安は、前月の水準か契約の枠。`insights.ts`）。
