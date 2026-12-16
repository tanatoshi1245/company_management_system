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
`Slide.tsx`（部品）・`text.ts`（文言。日本語 / 英語）・`README.md`（直したいときに開くファイル）を置く。枠（`_shared/SlideFrame.tsx`）は slide_creator のものを写した。

| ID | フォルダ | 名前 |
|---|---|---|
| `cover` | [`01_cover/cover`](./01_cover/cover/README.md) | 表紙 |
| `agenda` | [`01_cover/agenda`](./01_cover/agenda/README.md) | アジェンダ |
| `review.selection` | [`02_review/selection`](./02_review/selection/README.md) | 採用状況の確認 |
| `review.kpi` | [`02_review/kpi`](./02_review/kpi/README.md) | 今月の実績 |
| `review.monthly` | [`02_review/monthly`](./02_review/monthly/README.md) | 月別の実績 |
| `review.trend` | [`02_review/trend`](./02_review/trend/README.md) | 閲覧・応募の推移 |
| `review.scout` | [`02_review/scout`](./02_review/scout/README.md) | スカウトの実績 |
| `review.audience` | [`02_review/audience`](./02_review/audience/README.md) | 閲覧者・応募者の属性 |
| `review.jobs` | [`02_review/jobs`](./02_review/jobs/README.md) | 求人別の実績 |
| `review.options` | [`02_review/options`](./02_review/options/README.md) | 施策・オプションの効果 |
| `review.points` | [`02_review/points`](./02_review/points/README.md) | 現状と課題 |
| `plan.rewrite` | [`03_plan/rewrite`](./03_plan/rewrite/README.md) | 求人・スカウトの改善例 |
| `plan.strategy` | [`03_plan/strategy`](./03_plan/strategy/README.md) | 今後の取り組み |
| `plan.contract` | [`03_plan/contract`](./03_plan/contract/README.md) | ご提案プラン（前金・更新） |
| `guide.refresh` | [`04_guide/refresh`](./04_guide/refresh/README.md) | 求人リフレッシュのご案内（定型） |
| `guide.support` | [`04_guide/support`](./04_guide/support/README.md) | 注力求人へのサポートのご案内（定型） |
| `renewal.terms` | [`05_renewal/terms`](./05_renewal/terms/README.md) | 現在のご契約条件（成果報酬・更新） |
| `renewal.fee` | [`05_renewal/fee`](./05_renewal/fee/README.md) | 採用成功とご更新料（成果報酬・更新） |
| `renewal.simulation` | [`05_renewal/simulation`](./05_renewal/simulation/README.md) | プランの比較と試算（成果報酬・更新） |
| `renewal.schedule` | [`05_renewal/schedule`](./05_renewal/schedule/README.md) | ご更新までの日程 |

どの型（契約体系 × 場面）にどのスライドが入るかは `src/shared/csDeck/presets.ts`（[docs/月次レポート.md](../../../../../docs/月次レポート.md) §2 の表）。各テンプレートの README にも「入る型」を書いてある。

| ファイル | 内容 |
|---|---|
| `registry.tsx` | ID → 部品（名前は `src/shared/csDeck/presets.ts` の `TEMPLATE_NAME`） |
| `types.ts` | テンプレートが受け取るもの（`SlideProps`）、章の名前（`SECTIONS`）、出典・注記でよく使う文（`COMMON`）。どれも日本語 / 英語 |
| `_shared/SlideFrame.tsx` | 枠（左端の帯・章名・ロゴ・スライドタイトル・リード文・出典（`source`）/ 出典でない注記（`note`）/ サンプルの印・フッター・ページ番号）と、本文の文字の大きさの自動調整。枠の文言の言語は `SlideLangContext` |
| `_shared/DeckSlideView.tsx` | 1 枚のスライド（実寸）と、置かれた幅に合わせて縮めて出す `ScaledSlide` |
| `_shared/charts.tsx` | 指標ごとの小さな折れ線（インライン SVG・1 系列・1 軸。点が 7 つ以上なら、値と月のラベルを間引く） |
| `_shared/parts.tsx` | よく使う部品（項目名 : 値 の並び `KeyRows`、番号つきの段階 `Steps`、番号つきの 1 文のカードの列 `PointList`） |
| `05_renewal/_contract.ts` | 契約の内容（プラン・期間・枠）の文言と組み立て（契約条件・更新料のスライドで共通） |
| `_shared/fonts.ts` | 書体の読み込みと、PDF の前に読み込みを終える一覧 |

## 直す・足す手順
- **文言を直す**: そのテンプレートの `text.ts` だけ。**日本語（`TEXT.ja`）と英語（`TEXT.en`）を、同じキーで両方直す。**
- **見た目・並びを直す**: `Slide.tsx` と、`src/app/styles/deck-slide.css` の末尾（`cd-*`）。
- **型への出し入れを変える**（必ず入る / 既定で入る / 足せる・順）: `src/shared/csDeck/presets.ts` の `DECK_PRESETS` → docs/月次レポート.md §2 の表 → そのテンプレートの README「入る型」。
- **テンプレートを足す**: フォルダを作る（`Slide.tsx`・`text.ts`・`README.md`）→ `src/shared/csDeck/schema.ts` の `CS_DECK_TEMPLATES` → `presets.ts`（`DECK_PRESETS`・`TEMPLATE_NAME`）→ `registry.tsx` → `csDeckModel.ts` の `hasContent`（中身が無いときに外す条件）→ 入力が要るなら `schema.ts`・`components/InputPanel.tsx` → この表と docs/月次レポート.md §2 → `tests/app/csDeck.test.tsx`。
- **ID（`<章>.<名前>`）は変えない**（保存済みの入力の「外した・足した・並べたスライド」が参照する）。
- 直したら、手元でサンプルデータを起動して、プレビューと PDF を見る（文字のはみ出し・重なり。日本語と英語の両方）。

## 書き方の決まり（slide_creator と同じ）
- **スライドタイトル（`kicker`）= 何のページか**、**リード文（`title`）= そのページの結論**（敬体で終える。名詞で止めない）。
- 文字の大きさは、拡大前の値で書く（13px 以下 = 補足、14〜19px = 本文、20〜27px = 中見出し、28px〜 = 大きな数字）。スライド上の大きさは `SlideFrame` が決める（本文 14pt を保ち、入らないときだけ下げる）。入り切らないときは、文字を小さくせず文を削る（入力の上限は `CS_DECK_LIMITS`）。
- 書体は 3 つ（日本語 = Noto Sans JP、英語の本文 = Inter、大きな数字 = Hanken Grotesk）。テンプレートに `fontFamily` を書かない。
- **事実を作らない**: 数値はマートの値だけ。CS が入れた文は、そのまま出す。
- **金額は税抜**で書いてもらう（2026-12-16 ユーザー決定。スライドに「金額は税抜 / Prices exclude tax」と出す。`types.ts` の `COMMON.exTax`）。「税込」と書かない（テストが検査する）。
- **スライドの中の数・日付・値は、スライドの言語で書く**（`src/shared/csDeck/format.ts` の `dNum`・`dYm`・`dYmd`・`dYen`・`dValue`）。画面用の `fmtInt`・`fmtYmd`・`trv` は使わない（画面の表示言語に左右されるため）。
- `nowrap` + 省略（…）にする要素には `data-fit-free` を付ける（文字の自動調整が、はみ出しと見なして全体を縮めないように）。
- グラフ・数値のカードを書く前に `dataviz` スキルをロードする。**軸は 1 つ**（桁の違う指標は、小さなグラフを並べる）。増減は、色だけでなく記号（▲ / ▼）と数値で出す。色を変えたら `validate_palette.js` の結果を [components/charts/README](../../../components/charts/README.md) に記録する。

## 依存するデータ
テンプレートは props（`SlideProps` = `DeckData`・`CsDeckInput`）で受け取るだけ（API・マートに直接依存しない）。数値の元は [docs/月次レポート.md](../../../../../docs/月次レポート.md) §3。

## テスト
`tests/app/csDeck.test.tsx`「すべてのテンプレートが描ける（日本語・英語）」「スライドの中身」。テンプレートのフォルダに 3 つのファイルがあることは `tests/shared/csDeck.test.ts` が検査する。jsdom ではレイアウトが無いので、文字の自動調整は動かない（見た目は画像で確かめる）。
