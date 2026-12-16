---
tags: [layer/application, type/guide]
related:
  - "[[features/csDeck/slides/README]]"
  - "[[docs/月次レポート]]"
status: active
---

# `review.trend` — 閲覧・応募の推移

## 役割
閲覧数・応募数・応募率・求人掲載数の、月ごとの動きを、指標ごとの小さな折れ線で出す（軸は 1 つずつ。桁の違う指標を 1 つのグラフに重ねない）。月が 7 つ以上のときは、値と月のラベルを間引く。月が 2 つ未満なら出さない。

## 入る型
成果報酬・定例 = 必ず入る、前金・更新 = 既定で入る、前金・定例 / 成果報酬・更新 = 足せる。型ごとの並びは `src/shared/csDeck/presets.ts`。

## 直したいときに開くファイル
| 直したいもの | ファイル |
|---|---|
| 文言（タイトル・リード文・見出し・注記。日本語 / 英語） | `text.ts`（`TEXT.ja`・`TEXT.en` を同じキーで） |
| 並び・部品 | `Slide.tsx` |
| 色・余白 | `src/app/styles/deck-slide.css` の末尾（`cd-*`） |
| 出す条件（中身が無いときに外す） | `csDeckModel.ts` の `hasContent` |
| 入力欄 | `components/InputPanel.tsx`（入力なし） |

## 依存するデータ
`cms_company_monthly`。グラフは `_shared/charts.tsx` の `MetricTrend`（色は [components/charts/README](../../../../../components/charts/README.md) のパレット）。

## テスト
`tests/app/csDeck.test.tsx`（「すべてのテンプレートが描ける」「スライドの中身」）。
