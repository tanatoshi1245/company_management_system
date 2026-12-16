---
tags: [layer/application, type/guide]
related:
  - "[[features/csDeck/slides/README]]"
  - "[[docs/月次レポート]]"
status: active
---

# `agenda` — アジェンダ

## 役割
資料に入っているスライドの名前を、順に 2 列で並べる（表紙とアジェンダ自身は除く）。スライドを外す・足す・並べ替えると、そのまま変わる。

## 入る型
どの型でも「足せる」（既定では入らない）。型ごとの並びは `src/shared/csDeck/presets.ts`。

## 直したいときに開くファイル
| 直したいもの | ファイル |
|---|---|
| 文言（タイトル・リード文・見出し・注記。日本語 / 英語） | `text.ts`（`TEXT.ja`・`TEXT.en` を同じキーで） |
| 並び・部品 | `Slide.tsx` |
| 色・余白 | `src/app/styles/deck-slide.css` の末尾（`cd-*`） |
| 出す条件（中身が無いときに外す） | `csDeckModel.ts` の `hasContent` |
| 入力欄 | `components/InputPanel.tsx`（入力なし） |

## 依存するデータ
データなし（`SlideProps.shown` = 資料に入っているスライド。名前は `src/shared/csDeck/presets.ts` の `TEMPLATE_NAME`）。

## テスト
`tests/app/csDeck.test.tsx`（「すべてのテンプレートが描ける」「スライドの中身」）。
