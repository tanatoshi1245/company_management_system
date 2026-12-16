---
tags: [layer/application, type/guide]
related:
  - "[[features/csDeck/slides/README]]"
  - "[[docs/月次レポート]]"
status: active
---

# `review.kpi` — 今月の実績

## 役割
対象月の 求人掲載数・閲覧件数・応募件数・スカウト送信数・興味あり返信数 を 5 枚のカードで出す。カードの下に前月の値と前月比（▲ / ▼ と %。色だけで伝えない）。下の帯に応募率（応募 ÷ 閲覧）とスカウトの返信率（興味あり返信 ÷ 送信）。途中の月は前月比を出さない。

## 入る型
前金・定例 = 必ず入る、成果報酬・定例 = 足せる。更新の型では使わない（期間で見るため）。型ごとの並びは `src/shared/csDeck/presets.ts`。

## 直したいときに開くファイル
| 直したいもの | ファイル |
|---|---|
| 文言（タイトル・リード文・見出し・注記。日本語 / 英語） | `text.ts`（`TEXT.ja`・`TEXT.en` を同じキーで） |
| 並び・部品 | `Slide.tsx` |
| 色・余白 | `src/app/styles/deck-slide.css` の末尾（`cd-*`） |
| 出す条件（中身が無いときに外す） | `csDeckModel.ts` の `hasContent` |
| 入力欄 | `components/InputPanel.tsx`（入力なし） |

## 依存するデータ
`cms_company_monthly`（`job_views`・`applications`・`scout_sent`・`interested_by_reply_month`）と、求人の一覧（`cms_company_master.jobs_json`）。企業ページの実績カードと同じ値。カードの並びは `text.ts` の `CARDS`。

## テスト
`tests/app/csDeck.test.tsx`（「すべてのテンプレートが描ける」「スライドの中身」）。
