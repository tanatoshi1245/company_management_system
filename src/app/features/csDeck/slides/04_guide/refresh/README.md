---
tags: [layer/application, type/guide]
related:
  - "[[features/csDeck/slides/README]]"
  - "[[docs/月次レポート]]"
status: active
---

# `guide.refresh` — 求人リフレッシュのご案内

## 役割
定型の案内: 求人をリフレッシュする手順 2 つと、注意点 2 つ。文は CS の実際の資料のもの（`text.ts`）。企業ごとの入力は無い。

## 入る型
成果報酬・定例 = 既定で入る、前金・定例 / 成果報酬・更新 = 足せる。型ごとの並びは `src/shared/csDeck/presets.ts`。

## 直したいときに開くファイル
| 直したいもの | ファイル |
|---|---|
| 文言（タイトル・リード文・見出し・注記。日本語 / 英語） | `text.ts`（`TEXT.ja`・`TEXT.en` を同じキーで） |
| 並び・部品 | `Slide.tsx` |
| 色・余白 | `src/app/styles/deck-slide.css` の末尾（`cd-*`） |
| 出す条件（中身が無いときに外す） | `csDeckModel.ts` の `hasContent` |
| 入力欄 | `components/InputPanel.tsx`（入力なし） |

## 依存するデータ
データなし（定型文）。手順・仕様が変わったら `text.ts` を直す。

## テスト
`tests/app/csDeck.test.tsx`（「すべてのテンプレートが描ける」「スライドの中身」）。
