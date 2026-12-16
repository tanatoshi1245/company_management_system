---
tags: [layer/application, type/guide]
related:
  - "[[features/csDeck/slides/README]]"
  - "[[docs/月次レポート]]"
status: active
---

# `plan.strategy` — 今後の取り組み

## 役割
施策ごとに、すること・時期（頻度）・目安を出す（最大 4 つ）。下に、企業へのお願い事項（最大 3 つ）。課題から出した候補が入り、CS が直す。見出しは場面で変わる（`text.ts` の `kicker`）。両方とも空なら出さない。

## 入る型
前金の 2 つの型 = 既定で入る、成果報酬の 2 つの型 = 足せる（成果報酬・定例は「数字 + 定型の案内」が既定）。型ごとの並びは `src/shared/csDeck/presets.ts`。

## 直したいときに開くファイル
| 直したいもの | ファイル |
|---|---|
| 文言（タイトル・リード文・見出し・注記。日本語 / 英語） | `text.ts`（`TEXT.ja`・`TEXT.en` を同じキーで） |
| 並び・部品 | `Slide.tsx` |
| 色・余白 | `src/app/styles/deck-slide.css` の末尾（`cd-*`） |
| 出す条件（中身が無いときに外す） | `csDeckModel.ts` の `hasContent` |
| 入力欄 | `components/InputPanel.tsx`（`strategy`・`requests`） |

## 依存するデータ
候補の規則は `src/shared/csDeck/insights.ts`。目安に使うのは、前月の値と契約の枠だけ（数値を作らない）。

## テスト
`tests/app/csDeck.test.tsx`（「すべてのテンプレートが描ける」「スライドの中身」）。
