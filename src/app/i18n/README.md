---
tags: [layer/application, type/guide]
related:
  - "[[README]]"
  - "[[docs/画面設計]]"
status: active
---

# i18n — 表示言語（日本語 / 英語）

## 役割
全ページを日本語と英語で表示する（2026-11-30〜）。英語ページは同じルートの先頭に `/en` を付けた URL（`/en/`、`/en/companies/123`、`/en/scout-unused`）。左レールの「日本語 / English」で、今のページとクエリを保ったまま切り替える。

## 仕組み
| 部品 | 場所 | 内容 |
|---|---|---|
| 言語の状態 | `src/shared/i18n/lang.ts` | `getLang()` / `setLang()` / `byLang(ja, en)`、URL ⇄ 言語（`splitLangPath` / `withLangPath`）。モジュールの変数で持ち、文言・書式の関数が描画のたびに読む |
| ルーター | `src/app/router.tsx` | `useLocation()` は `/en` を外したパスと `lang` を返す。`navigate` / `Link` は今の言語の接頭辞を自動で付けるので、画面のコードは `/companies/123` と書くだけ |
| 切替 | `src/app/App.tsx` | URL の言語を `setLang` し、`key={lang}` で全体を描き直す（コンポーネントは言語を購読しない） |
| 共通の文言 | `src/app/i18n/common.ts`（`tc()`） | 複数の画面で使う文言・単位・レール・ログイン画面・API エラー（code → 英語） |
| ログイン・エラーページ | `src/worker/auth/pages.ts`（`pageLang`） | Worker が出す HTML。行き先のパス（`/en/...`）か同一オリジンの Referer で言語を決める |
| 画面ごとの文言 | 各 feature の `locale.ts`（`t()`。company は `locale.ts` + `locale.panels.ts`、共通部品は `components/ui/locale.ts`） | その画面だけの文言。ルートのチャンクと一緒に読み込まれる（初期 JS を増やさない） |
| 値の表示名 | `src/shared/i18n/values.ts`（`trv()`）、`src/shared/i18n/labels.ts` | マートが返す日本語の値（企業種別・選考ステータス・語学レベル・年収帯・都道府県・未利用の理由…）と、ラベルの対応表の英語版 |
| 書式 | `src/app/lib/format.ts`、`src/shared/calendar/periods.ts` の `fmtMonthJa` / `fmtMonthShort` | 月（`2026年11月` / `Nov 2026`）、残り日数、概数など言葉を含む書式 |

## 書き方の決まり
- 文言は辞書に置く。`const ja = {...}; const en: typeof ja = {...}; export const t = () => byLang(ja, en);`。**ja と en は同じキー**（`typeof ja` で型が揃う）
- 値を埋め込む文言は関数にする: `shown: (n: number) => \`${n} 社を表示\`` / `(n) => \`Showing ${n} companies\``。文を連結して組み立てない（語順が違うため）
- コンポーネントでは描画の中で `const t = tHome();` のように取り出して使う。モジュールの最上位で文言を定数に固定しない（言語を切り替えても変わらなくなる）
- **データの値は変えない**。フィルタのキー・API のパラメータ・`data-*` 属性は日本語の値のまま、表示するところでだけ `trv(value)` やラベル関数を通す
- 企業名・求人タイトル・業種・職種・補足などの自由な値は訳さない（辞書に無い値は `trv` がそのまま返す）
- 既定は日本語。既存のテストは日本語のまま通る。英語は `setLang('en')` してから描画して確かめる（テストの最後に `setLang('ja')` に戻す）

## テスト
tests/shared/i18n.test.ts（言語と URL、値の表示名、書式）、tests/app/*.i18n.test.tsx（home / pages / company.panels の英語での描画）、tests/app/company.grain.test.tsx・scoutUnusedDashboard.test.tsx（英語ページと言語の切替）、tests/worker/authPages.i18n.test.ts（ログイン・エラーページ）

## 依存するデータ
文言だけ（マートに依存しない）。値の表示名の対象は `src/shared/labels.ts` の値と、マート README に書いてある決まった語彙
