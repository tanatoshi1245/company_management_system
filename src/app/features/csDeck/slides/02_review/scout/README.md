---
tags: [layer/application, type/guide]
related:
  - "[[features/csDeck/slides/README]]"
  - "[[docs/月次レポート]]"
status: active
---

# `review.scout` — スカウトの実績

## 役割
上 = 送信数・興味あり返信数・返信率の月ごとの折れ線、下 = 期間の返信率・同じ業種と企業種別の中央値（対象月）・月あたりの枠の利用（枠が月単位の企業だけ）のカード。月が 2 つ未満なら出さない。

## 入る型
成果報酬・定例 = 必ず入る、ほかの 3 つの型 = 既定で入る。型ごとの並びは `src/shared/csDeck/presets.ts`。

## 直したいときに開くファイル
| 直したいもの | ファイル |
|---|---|
| 文言（タイトル・リード文・見出し・注記。日本語 / 英語） | `text.ts`（`TEXT.ja`・`TEXT.en` を同じキーで） |
| 並び・部品 | `Slide.tsx` |
| 色・余白 | `src/app/styles/deck-slide.css` の末尾（`cd-*`） |
| 出す条件（中身が無いときに外す） | `csDeckModel.ts` の `hasContent` |
| 入力欄 | `components/InputPanel.tsx`（入力なし） |

## 依存するデータ
`cms_company_monthly`（`scout_sent`・`interested_by_reply_month`）、ベンチマーク（`benchSeries` の `reply_rate`。件数が少ない組み合わせは出さない）、スカウトの枠（`cms_company_master`）。開封数・「質問する」の返信はマートに無いので出さない。

## テスト
`tests/app/csDeck.test.tsx`（「すべてのテンプレートが描ける」「スライドの中身」）。
