---
tags: [layer/application, type/guide]
related:
  - "[[features/csDeck/slides/README]]"
  - "[[docs/月次レポート]]"
status: active
---

# `review.selection` — 採用状況の確認

## 役割
上 = お伺い事項（打ち合わせで聞くこと）、下 = 聞き取った選考の状況（ポジション × 段階 × 人数・補足）とメモ。3 つとも空なら出さない。お伺い事項には、場面ごとのひな形が入る（`csDeckModel.ts` の `QUESTION_TEMPLATES`）。

## 入る型
前金・定例 / 前金・更新 / 成果報酬・定例 = 既定で入る、成果報酬・更新 = 必ず入る（更新料が採用成功の有無で決まるため）。型ごとの並びは `src/shared/csDeck/presets.ts`。

## 直したいときに開くファイル
| 直したいもの | ファイル |
|---|---|
| 文言（タイトル・リード文・見出し・注記。日本語 / 英語） | `text.ts`（`TEXT.ja`・`TEXT.en` を同じキーで） |
| 並び・部品 | `Slide.tsx` |
| 色・余白 | `src/app/styles/deck-slide.css` の末尾（`cd-*`） |
| 出す条件（中身が無いときに外す） | `csDeckModel.ts` の `hasContent` |
| 入力欄 | `components/InputPanel.tsx`（`questions`・`hearingDate`・`selection`・`hearingMemo`） |

## 依存するデータ
マートの値は使わない（先方から聞いた内容）。入力欄の下に、参考としてシステムのステータス別の件数（`cms_company_monthly.st`）を出すが、スライドには出さない。

## テスト
`tests/app/csDeck.test.tsx`（「すべてのテンプレートが描ける」「スライドの中身」）。
