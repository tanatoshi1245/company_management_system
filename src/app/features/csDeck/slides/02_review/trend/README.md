---
tags: [layer/application, type/guide]
related:
  - "[[features/csDeck/slides/README]]"
  - "[[docs/月次レポート]]"
status: active
---

# `review.trend` — 直近の推移

## 役割
閲覧件数・応募件数・スカウト送信数・興味あり返信数 の、直近 6 か月の折れ線を 2 × 2 に並べる（指標ごとに 1 枚・1 軸。桁の違う指標を重ねない）。すべての点に値を出す。

## 直したいときに開くファイル
| 直したいもの | ファイル |
|---|---|
| 文言（タイトル・リード文・見出し・注記） | `text.ts` |
| 並び・部品 | `Slide.tsx` |
| 色・余白 | `src/app/styles/deck-slide.css` の末尾（`cd-*`） |
| 出す条件 | `csDeckModel.ts` の `planSlides`（月が 2 つ以上あるとき） |

## 依存するデータ
`cms_company_monthly` の対象月までの 6 か月（マートの窓にある月だけ）。グラフの並びは `text.ts` の `CHARTS`、描く部品は `_shared/charts.tsx` の `MetricTrend`。
