---
tags: [layer/application, type/guide]
related:
  - "[[features/csDeck/slides/README]]"
  - "[[docs/月次レポート]]"
status: active
---

# `review.audience` — 閲覧者・応募者の属性

## 役割
前金 = 閲覧者と応募者を左右に並べる（狙った人に届いているかを見る）、成果報酬 = 応募者だけ。切り口は 日本語レベル・英語レベル・現住所・年代・現年収・経験職種 で、それぞれ上位 3 つを、棒の長さと割合の数値で出す。下に、CS が書く注目点（最大 3 つ）。属性が届くまで・値が無いときは出さない。

## 入る型
成果報酬・定例 = 必ず入る、ほかの 3 つの型 = 既定で入る。型ごとの並びは `src/shared/csDeck/presets.ts`。

## 直したいときに開くファイル
| 直したいもの | ファイル |
|---|---|
| 文言（タイトル・リード文・見出し・注記。日本語 / 英語） | `text.ts`（`TEXT.ja`・`TEXT.en` を同じキーで） |
| 並び・部品 | `Slide.tsx` |
| 色・余白 | `src/app/styles/deck-slide.css` の末尾（`cd-*`） |
| 出す条件（中身が無いときに外す） | `csDeckModel.ts` の `hasContent` |
| 入力欄 | `components/InputPanel.tsx`（`audienceNotes`） |

## 依存するデータ
`/api/companies/:id/attributes`（`cms_member_attributes_daily`。kind = view / application）。期間は、定例 = 対象月、更新 = 期間全体（`detailRange`）。割合の分母には未入力も入れる。国籍・業種・ビザはマートに無い。英語のスライドでも、辞書（`src/shared/i18n/values.ts`）に無い値（職種名など）は日本語のまま出る。

## テスト
`tests/app/csDeck.test.tsx`（「すべてのテンプレートが描ける」「スライドの中身」）。
