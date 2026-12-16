---
tags: [layer/application, type/guide]
related:
  - "[[features/csDeck/slides/README]]"
  - "[[docs/月次レポート]]"
status: active
---

# `renewal.simulation` — プランの比較と試算

## 役割
案ごとの 期間・固定の料金・料率 と、採用人数（1・2・3 名）ごとの総コスト・1 名あたりの単価の表。総コスト = 固定の料金 + 想定年収 × 料率 × 採用人数。前提（想定年収）を注記に書く。**金額は税抜**。案が無い・想定年収が 0 なら出さない。入力から計算した値なので、サンプルの印は出さない。

## 入る型
成果報酬・更新 = 足せる。ほかの型では使わない。型ごとの並びは `src/shared/csDeck/presets.ts`。

## 直したいときに開くファイル
| 直したいもの | ファイル |
|---|---|
| 文言（タイトル・リード文・見出し・注記。日本語 / 英語） | `text.ts`（`TEXT.ja`・`TEXT.en` を同じキーで） |
| 並び・部品 | `Slide.tsx` |
| 色・余白 | `src/app/styles/deck-slide.css` の末尾（`cd-*`） |
| 出す条件（中身が無いときに外す） | `csDeckModel.ts` の `hasContent` |
| 入力欄 | `components/InputPanel.tsx`（`simulation`（`salary`・`plans[{ name, term, fixed, ratePct }]`）） |

## 依存するデータ
入力だけ。計算は `src/shared/csDeck/simulation.ts`（値を作らない。前提は CS が入れる）。

## テスト
`tests/app/csDeck.test.tsx`（「すべてのテンプレートが描ける」「スライドの中身」）。
