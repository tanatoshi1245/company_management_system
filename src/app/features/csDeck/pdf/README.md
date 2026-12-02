---
tags: [layer/application, type/guide]
related:
  - "[[features/csDeck/README]]"
  - "[[features/csDeck/slides/README]]"
status: active
---

# features/csDeck/pdf — PDF の作成

## 役割
資料に入るスライドを 1 枚ずつ画像にして、1 つの PDF（1 スライド = 1 ページ・1920×1080）にまとめる。**ブラウザの中で作る（サーバーへ送らない）**。
ファイル名は `月次レポート_<企業名>_<対象月>.pdf`（`csDeckModel.ts` の `pdfFilename`）。

**slide_creator の `src/app/export/` を写したもの**（AI 機能のレポート `features/ai/report/pdf` と同じ内容）。

| ファイル | 元（slide_creator） | 変えたところ |
|---|---|---|
| `renderQueue.ts`・`pdf.ts`・`fontSubset.ts`・`blob.ts` | 同名 | なし |
| `fonts.ts` | `export/fonts.ts` | 書体と太さの一覧を `slides/_shared/fonts.ts` から受け取る |
| `exportPdf.tsx` | `export/usePdfExport.tsx` | フックではなく関数（`downloadDeckPdf`）。何を描くかは呼ぶ側が渡す（`render(i)`）。画像は JPEG・1.5 倍 |

## 読み込み
`html-to-image`・`jspdf` は重いので、「PDF をダウンロード」を押したときに `import('./pdf/exportPdf')` で読み込む（初期の JS にも、ページのチャンクにも入れない）。
フォントは、スライドの文字を含む部分（unicode-range）だけを画像に埋め込む（`fontSubset.ts`）。そのため CSP の `font-src` に `data:` が要る（`src/worker/lib/securityHeaders.ts`）。

## 依存するデータ
画面に出ているスライド（保存していない変更を含む）だけ。API・マートには依存しない。

## テスト
jsdom では画像にできないので、単体テストは無い。確かめるときは、ブラウザで 1 回作って、ページ数と見た目（グラフの文字・日本語の書体）を見る。
