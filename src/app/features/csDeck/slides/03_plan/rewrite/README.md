---
tags: [layer/application, type/guide]
related:
  - "[[features/csDeck/slides/README]]"
  - "[[docs/月次レポート]]"
status: active
---

# `plan.rewrite` — 求人・スカウトの改善例

## 役割
「現在 / ご提案」を左右に並べる（求人タイトル・冒頭の文・スカウトの件名など。最大 2 組）。文は CS が書く。1 組も無ければ出さない。

## 入る型
どの型でも「足せる」（成果報酬・更新では使わない）。型ごとの並びは `src/shared/csDeck/presets.ts`。

## 直したいときに開くファイル
| 直したいもの | ファイル |
|---|---|
| 文言（タイトル・リード文・見出し・注記。日本語 / 英語） | `text.ts`（`TEXT.ja`・`TEXT.en` を同じキーで） |
| 並び・部品 | `Slide.tsx` |
| 色・余白 | `src/app/styles/deck-slide.css` の末尾（`cd-*`） |
| 出す条件（中身が無いときに外す） | `csDeckModel.ts` の `hasContent` |
| 入力欄 | `components/InputPanel.tsx`（`rewrites`） |

## 依存するデータ
入力だけ（求人の本文・スカウトの文面はマートから取らない）。

## テスト
`tests/app/csDeck.test.tsx`（「すべてのテンプレートが描ける」「スライドの中身」）。
