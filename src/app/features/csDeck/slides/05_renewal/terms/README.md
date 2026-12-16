---
tags: [layer/application, type/guide]
related:
  - "[[features/csDeck/slides/README]]"
  - "[[docs/月次レポート]]"
status: active
---

# `renewal.terms` — 現在のご契約条件

## 役割
左 = ご利用内容（プラン・期間・求人掲載・スカウト。マートの値）、右 = 料金の条件（成功報酬の料率・下限額・お支払い・次回ご更新時の料金。CS が入れる。空の行は出さない）。**金額は税抜**。

## 入る型
成果報酬・更新 = 必ず入る。ほかの型では使わない。型ごとの並びは `src/shared/csDeck/presets.ts`。

## 直したいときに開くファイル
| 直したいもの | ファイル |
|---|---|
| 文言（タイトル・リード文・見出し・注記。日本語 / 英語） | `text.ts`（`TEXT.ja`・`TEXT.en` を同じキーで） |
| 並び・部品 | `Slide.tsx` |
| 色・余白 | `src/app/styles/deck-slide.css` の末尾（`cd-*`） |
| 出す条件（中身が無いときに外す） | `csDeckModel.ts` の `hasContent` |
| 入力欄 | `components/InputPanel.tsx`（`terms`（`rate`・`minFee`・`payment`・`renewalFee`）） |

## 依存するデータ
ご利用内容は `cms_company_master`（`05_renewal/_contract.ts` の `currentContract`）。料率・下限額・お支払い・更新時の料金はマートに無い。

## テスト
`tests/app/csDeck.test.tsx`（「すべてのテンプレートが描ける」「スライドの中身」）。
