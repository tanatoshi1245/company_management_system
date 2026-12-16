---
tags: [layer/application, type/guide]
related:
  - "[[features/csDeck/slides/README]]"
  - "[[docs/月次レポート]]"
status: active
---

# `plan.contract` — ご提案プラン

## 役割
列 = 現在のご契約 + ご提案（1〜3 案）、行 = 期間・求人掲載・スカウト・オプション / 特典・金額。現在の列はマートの値（金額だけは CS が入れる）。ご提案の空の欄は「現在と同じ」。1 案も入れていなければ、「現在と同じ内容」の 1 案を出す。下に、ご更新後の期間と補足。**金額は税抜**（スライドに「金額は税抜」と出す）。

## 入る型
前金・更新 = 必ず入る。ほかの型では使わない。型ごとの並びは `src/shared/csDeck/presets.ts`。

## 直したいときに開くファイル
| 直したいもの | ファイル |
|---|---|
| 文言（タイトル・リード文・見出し・注記。日本語 / 英語） | `text.ts`（`TEXT.ja`・`TEXT.en` を同じキーで） |
| 並び・部品 | `Slide.tsx` |
| 色・余白 | `src/app/styles/deck-slide.css` の末尾（`cd-*`） |
| 出す条件（中身が無いときに外す） | `csDeckModel.ts` の `hasContent` |
| 入力欄 | `components/InputPanel.tsx`（`currentPrice`・`plans`・`planNote`） |

## 依存するデータ
現在の契約（プラン・期間・枠）は `cms_company_master`。ご更新後の期間は `src/shared/csDeck/renewal.ts`（今の契約の翌日から、同じ長さ）。契約金額はマートに無い。

## テスト
`tests/app/csDeck.test.tsx`（「すべてのテンプレートが描ける」「スライドの中身」）。
