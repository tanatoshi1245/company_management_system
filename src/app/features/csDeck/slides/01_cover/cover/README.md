---
tags: [layer/application, type/guide]
related:
  - "[[features/csDeck/slides/README]]"
  - "[[docs/月次レポート]]"
status: active
---

# `cover` — 表紙

## 役割
資料の名前（定例 = 月次レポート、更新 = 契約更新のご提案）・企業名・対象の月（更新は期間）・作成日・担当（CS 担当の名前。無ければ出さない）。

## 入る型
どの型でも必ず入る（外せない・先頭のまま）。型ごとの並びは `src/shared/csDeck/presets.ts`。

## 直したいときに開くファイル
| 直したいもの | ファイル |
|---|---|
| 文言（タイトル・リード文・見出し・注記。日本語 / 英語） | `text.ts`（`TEXT.ja`・`TEXT.en` を同じキーで） |
| 並び・部品 | `Slide.tsx` |
| 色・余白 | `src/app/styles/deck-slide.css` の末尾（`cd-*`） |
| 出す条件（中身が無いときに外す） | `csDeckModel.ts` の `hasContent` |
| 入力欄 | `components/InputPanel.tsx`（入力なし） |

## 依存するデータ
企業名・CS 担当は企業詳細（`cms_company_master`）。期間は `DeckData.months`（契約の開始月〜対象月）。

## テスト
`tests/app/csDeck.test.tsx`（「すべてのテンプレートが描ける」「スライドの中身」）。
