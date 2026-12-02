---
tags: [domain/company-behavior, layer/application, type/guide]
related:
  - "[[features/csDeck/README]]"
  - "[[docs/月次レポート]]"
  - "[[components/charts/README]]"
status: active
---

# features/csDeck/slides — テンプレート（1 枚 = 1 フォルダ）

## 役割
月次レポートのスライドを、1920×1080 で描く。**管理のしかたは slide_creator にそろえた**: 1 枚 = 1 フォルダ（`<NN_章>/<名前>/`）で、
`Slide.tsx`（部品）・`text.ts`（文言）・`README.md`（直したいときに開くファイル）を置く。枠（`_shared/SlideFrame.tsx`）は slide_creator のものを写した。

| ID | フォルダ | 名前 |
|---|---|---|
| `cover` | [`01_cover/cover`](./01_cover/cover/README.md) | 表紙 |
| `review.kpi` | [`02_review/kpi`](./02_review/kpi/README.md) | 今月の実績 |
| `review.trend` | [`02_review/trend`](./02_review/trend/README.md) | 直近の推移 |
| `review.selection` | [`02_review/selection`](./02_review/selection/README.md) | 現時点の選考状況 |
| `review.points` | [`02_review/points`](./02_review/points/README.md) | 良かった点と改善できる点 |
| `plan.strategy` | [`03_plan/strategy`](./03_plan/strategy/README.md) | 来月の戦略 |
| `plan.contract` | [`03_plan/contract`](./03_plan/contract/README.md) | ご契約内容のご提案 |

| ファイル | 内容 |
|---|---|
| `registry.tsx` | ID → 名前と部品 |
| `types.ts` | テンプレートが受け取るもの（`SlideProps`）と、章の名前（`SECTIONS`） |
| `_shared/SlideFrame.tsx` | 枠（左端の帯・章名・ロゴ・スライドタイトル・リード文・出典 / サンプルの注記・フッター・ページ番号）と、本文の文字の大きさの自動調整 |
| `_shared/DeckSlideView.tsx` | 1 枚のスライド（実寸）と、置かれた幅に合わせて縮めて出す `ScaledSlide` |
| `_shared/charts.tsx` | 指標ごとの小さな折れ線（インライン SVG・1 系列・1 軸） |
| `_shared/fonts.ts` | 書体の読み込みと、PDF の前に読み込みを終える一覧 |

## 直す・足す手順
- **文言を直す**: そのテンプレートの `text.ts` だけ。
- **見た目・並びを直す**: `Slide.tsx` と、`src/app/styles/deck-slide.css` の末尾（`cd-*`）。
- **テンプレートを足す**: フォルダを作る（`Slide.tsx`・`text.ts`・`README.md`）→ `src/shared/csDeck/schema.ts` の `CS_DECK_TEMPLATES`（並び）→ `registry.tsx` → `csDeckModel.ts` の `planSlides`（出す条件）→ この表と docs/月次レポート.md §2 → `tests/app/csDeck.test.tsx`。
- **ID（`<章>.<名前>`）は変えない**（保存済みの入力の「外したスライド」が参照する）。
- 直したら、手元でサンプルデータを起動して、プレビューと PDF を見る（文字のはみ出し・重なり）。

## 書き方の決まり（slide_creator と同じ）
- **スライドタイトル（`kicker`）= 何のページか**、**リード文（`title`）= そのページの結論**（敬体で終える。名詞で止めない）。
- 文字の大きさは、拡大前の値で書く（13px 以下 = 補足、14〜19px = 本文、20〜27px = 中見出し、28px〜 = 大きな数字）。スライド上の大きさは `SlideFrame` が決める（本文 14pt を保ち、入らないときだけ下げる）。入り切らないときは、文字を小さくせず文を削る（入力の上限は `CS_DECK_LIMITS`）。
- 書体は 3 つ（日本語 = Noto Sans JP、英語の本文 = Inter、大きな数字 = Hanken Grotesk）。テンプレートに `fontFamily` を書かない。
- **事実を作らない**: 数値はマートの値だけ。CS が入れた文は、そのまま出す。
- 金額は税込で書いてもらう（契約のご提案。スライドに「金額は税込」と出す）。
- グラフ・数値のカードを書く前に `dataviz` スキルをロードする。**軸は 1 つ**（桁の違う指標は、小さなグラフを並べる）。増減は、色だけでなく記号（▲ / ▼）と数値で出す。色を変えたら `validate_palette.js` の結果を [components/charts/README](../../../components/charts/README.md) に記録する。

## 依存するデータ
テンプレートは props（`SlideProps` = `DeckData`・`CsDeckInput`）で受け取るだけ（API・マートに直接依存しない）。数値の元は [docs/月次レポート.md](../../../../../docs/月次レポート.md) §3。

## テスト
`tests/app/csDeck.test.tsx`「すべてのテンプレートが描ける」。jsdom ではレイアウトが無いので、文字の自動調整は動かない（見た目は画像で確かめる）。
