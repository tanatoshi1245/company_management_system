---
tags: [layer/application, type/guide]
related:
  - "[[features/csDeck/slides/README]]"
  - "[[docs/月次レポート]]"
status: active
---

# `review.monthly` — 月別の実績

## 役割
期間（契約の開始月〜対象月。長い契約は直近 12 か月）の月別の表。行 = 求人掲載数・閲覧・応募・応募率・スカウト送信・興味あり返信・返信率・母集団形成数（応募 + 興味あり返信）・採用、列 = 月 + 合計 + 月平均。率の合計は、合計どうしの割り算（月の率の平均ではない）。表の上に契約の内容（期間・求人掲載の枠・スカウトの枠）。途中の月には「*」を付ける。

## 入る型
前金・定例 / 前金・更新 / 成果報酬・更新 = 必ず入る、成果報酬・定例 = 足せる。型ごとの並びは `src/shared/csDeck/presets.ts`。

## 直したいときに開くファイル
| 直したいもの | ファイル |
|---|---|
| 文言（タイトル・リード文・見出し・注記。日本語 / 英語） | `text.ts`（`TEXT.ja`・`TEXT.en` を同じキーで） |
| 並び・部品 | `Slide.tsx` |
| 色・余白 | `src/app/styles/deck-slide.css` の末尾（`cd-*`） |
| 出す条件（中身が無いときに外す） | `csDeckModel.ts` の `hasContent` |
| 入力欄 | `components/InputPanel.tsx`（入力なし） |

## 依存するデータ
`cms_company_monthly`（月ごとの値）と契約（`cms_company_master`）。期間は `csDeckModel.ts` の `periodStart`（契約の開始月。マートの窓と 12 か月の上限で切る。切れたときは注記に「◯ 月以降の実績」）。

## テスト
`tests/app/csDeck.test.tsx`（「すべてのテンプレートが描ける」「スライドの中身」）。
