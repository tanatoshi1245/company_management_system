---
tags: [layer/application, type/guide]
related:
  - "[[features/csDeck/slides/README]]"
  - "[[docs/月次レポート]]"
status: active
---

# `review.points` — 現状と課題

## 役割
左 = 現状（数字の変化）、右 = 課題（下がったもの・使えていないものと、その原因）。数値から出した候補が入り、CS が企業に伝える言葉に直す（最大 4 つずつ）。両方とも空なら出さない。

## 入る型
前金の 2 つの型 = 必ず入る、成果報酬・定例 = 既定で入る、成果報酬・更新 = 足せる。型ごとの並びは `src/shared/csDeck/presets.ts`。

## 直したいときに開くファイル
| 直したいもの | ファイル |
|---|---|
| 文言（タイトル・リード文・見出し・注記。日本語 / 英語） | `text.ts`（`TEXT.ja`・`TEXT.en` を同じキーで） |
| 並び・部品 | `Slide.tsx` |
| 色・余白 | `src/app/styles/deck-slide.css` の末尾（`cd-*`） |
| 出す条件（中身が無いときに外す） | `csDeckModel.ts` の `hasContent` |
| 入力欄 | `components/InputPanel.tsx`（`facts`・`issues`） |

## 依存するデータ
候補の規則は `src/shared/csDeck/insights.ts`（docs/月次レポート.md §4）。文に入れる数値は、対象月と前月の実績だけ。

## テスト
`tests/app/csDeck.test.tsx`（「すべてのテンプレートが描ける」「スライドの中身」）。
