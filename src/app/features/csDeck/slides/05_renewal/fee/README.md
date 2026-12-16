---
tags: [layer/application, type/guide]
related:
  - "[[features/csDeck/slides/README]]"
  - "[[docs/月次レポート]]"
status: active
---

# `renewal.fee` — 採用成功とご更新料

## 役割
現在のご契約 → ご更新後 の 2 枚のカード。現在 = 期間と、期間内の採用成功（内定承諾）の有無（CS が選ぶ: 未確認 / あり / なし）。ご更新後 = 期間と、次回のご更新料（CS が入れる）・補足。参考として、システムのステータスが「採用」の件数を小さく出す。リード文は、採用成功の有無で変わる。

## 入る型
成果報酬・更新 = 必ず入る。ほかの型では使わない。型ごとの並びは `src/shared/csDeck/presets.ts`。

## 直したいときに開くファイル
| 直したいもの | ファイル |
|---|---|
| 文言（タイトル・リード文・見出し・注記。日本語 / 英語） | `text.ts`（`TEXT.ja`・`TEXT.en` を同じキーで） |
| 並び・部品 | `Slide.tsx` |
| 色・余白 | `src/app/styles/deck-slide.css` の末尾（`cd-*`） |
| 出す条件（中身が無いときに外す） | `csDeckModel.ts` の `hasContent` |
| 入力欄 | `components/InputPanel.tsx`（`fee`（`hired`・`nextFee`・`note`）） |

## 依存するデータ
期間は `cms_company_master`、ご更新後の期間は `renewal.ts`。採用の件数は `cms_company_monthly.hires`（期間の合計。内定承諾日ではなくステータスなので、参考）。更新料はマートに無い。

## テスト
`tests/app/csDeck.test.tsx`（「すべてのテンプレートが描ける」「スライドの中身」）。
