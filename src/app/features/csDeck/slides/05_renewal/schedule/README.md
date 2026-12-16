---
tags: [layer/application, type/guide]
related:
  - "[[features/csDeck/slides/README]]"
  - "[[docs/月次レポート]]"
status: active
---

# `renewal.schedule` — ご更新までの日程

## 役割
ご提案・ご相談 →（1 次のご回答）→ お申込み → 現在のご契約の満了 → ご更新後のご契約開始 を、番号つきの段階で並べる。日付の無い段階は出さない。お申込みの期限が空なら、Salesforce の契約更新商談の自動作成（SF-20261104-01）と同じロジックの日付を使う。

## 入る型
前金・更新 = 必ず入る、成果報酬・更新 = 既定で入る。型ごとの並びは `src/shared/csDeck/presets.ts`。

## 直したいときに開くファイル
| 直したいもの | ファイル |
|---|---|
| 文言（タイトル・リード文・見出し・注記。日本語 / 英語） | `text.ts`（`TEXT.ja`・`TEXT.en` を同じキーで） |
| 並び・部品 | `Slide.tsx` |
| 色・余白 | `src/app/styles/deck-slide.css` の末尾（`cd-*`） |
| 出す条件（中身が無いときに外す） | `csDeckModel.ts` の `hasContent` |
| 入力欄 | `components/InputPanel.tsx`（`schedule`（`feedbackBy`・`applyBy`・`note`）） |

## 依存するデータ
契約の終了日（`cms_company_master`）と `src/shared/csDeck/renewal.ts`（Salesforce の Flow と同じ日付のロジック。片方だけ変えない）。

## テスト
`tests/app/csDeck.test.tsx`（「すべてのテンプレートが描ける」「スライドの中身」）。
