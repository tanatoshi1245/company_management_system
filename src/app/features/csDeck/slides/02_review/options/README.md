---
tags: [layer/application, type/guide]
related:
  - "[[features/csDeck/slides/README]]"
  - "[[docs/月次レポート]]"
status: active
---

# `review.options` — 施策・オプションの効果

## 役割
実施した施策・オプション（名前・実施時期）と、その結果の表。Hot Job は、入力欄の「Hot Job を取り込む」で期間つきの行にできる（結果の文は CS が書く）。1 行も無ければ出さない。

## 入る型
前金の 2 つの型 = 足せる。成果報酬の型では使わない。型ごとの並びは `src/shared/csDeck/presets.ts`。

## 直したいときに開くファイル
| 直したいもの | ファイル |
|---|---|
| 文言（タイトル・リード文・見出し・注記。日本語 / 英語） | `text.ts`（`TEXT.ja`・`TEXT.en` を同じキーで） |
| 並び・部品 | `Slide.tsx` |
| 色・余白 | `src/app/styles/deck-slide.css` の末尾（`cd-*`） |
| 出す条件（中身が無いときに外す） | `csDeckModel.ts` の `hasContent` |
| 入力欄 | `components/InputPanel.tsx`（`options`） |

## 依存するデータ
入力だけ。Hot Job の期間は求人の API（`hot`）から取り込む。メール配信・特集などの実績はマートに無いので、CS が書く。

## テスト
`tests/app/csDeck.test.tsx`（「すべてのテンプレートが描ける」「スライドの中身」）。
