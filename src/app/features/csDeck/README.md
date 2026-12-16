---
tags: [domain/company-behavior, domain/scout, domain/job-posting, domain/application, layer/application, type/app-spec, table/cms_company_monthly, table/cms_company_master, table/cms_member_attributes_daily, table/cms_company_job_monthly]
related:
  - "[[docs/月次レポート]]"
  - "[[features/csDeck/slides/README]]"
  - "[[features/company/README]]"
  - "[[components/charts/README]]"
status: active
---

# features/csDeck — 月次レポート（CS 向けのスライド作成。`/cs-deck`）

## 役割
CS が契約企業へお出しする、定例（月次の振り返り）と更新（契約更新の提案）の資料を作るページ。企業・対象月・場面を選ぶと、数値の入ったスライドと、所見の候補が入った下書きができる。
CS が直して保存し、PDF でダウンロードする。**AI は使わない**。全体の説明は [docs/月次レポート.md](../../../../docs/月次レポート.md)。
**いまは本番以外（テスト環境とプレビュー）だけに出している**（`/api/meta` の `csDeck`）。

資料の型は 4 つ（契約体系 = 前金 / 成果報酬 × 場面 = 定例 / 更新）。スライドは部品の組み合わせで、型ごとの既定の並びは `src/shared/csDeck/presets.ts`。スライドの言語（日本語 / 英語）は、画面の表示言語とは別に選ぶ。

| ファイル | 内容 |
|---|---|
| `CsDeckPage.tsx` | ページ（default export）。企業・対象月・場面・契約体系・スライドの言語の選択、保存、PDF、左 = 入力 / 右 = プレビューとスライドの一覧（外す・足す・並べ替え） |
| `csDeckModel.ts` | 画面を持たない部分: 企業詳細・属性・求人の応答 → スライドの数値（`buildDeckData`）、期間（`periodStart`・`detailRange`）、候補とひな形を入れる（`fillSuggestions`・`QUESTION_TEMPLATES`）、保存できる形（`cleanInput`・`validateInput`）、どのスライドを出すか（`planSlides`・`hasContent`）、並べ替え（`orderedPreset`・`moveSlide`）、既定の対象月、ファイル名 |
| `components/InputPanel.tsx` | 入力欄。**いまの資料に入っているスライドの分だけ**出す（採用状況の確認・現状と課題・今後の取り組み・属性の注目点・施策の効果・改善例・契約条件・更新料・試算・ご提案プラン・日程） |
| `locale.ts` | 画面の文言（日本語 / 英語。操作まわり）。スライドの中身は、各テンプレートの `text.ts`（スライドの言語ごと） |
| `slides/` | テンプレート（1 枚 = 1 フォルダ）と枠・部品・グラフ → [README](./slides/README.md) |
| `pdf/` | PDF の作成 → [README](./pdf/README.md) |

## URL 状態
`/cs-deck?company=<企業 ID>&month=YYYY-MM&scene=renewal&slide=<テンプレート ID>`
- `month` が空・選べない月のときは既定（月の 15 日までは前月、16 日からは当月）。選べる月は、マートの窓（直近 13 か月 + 当月）のうち契約が始まった月以降。
- `scene` が空 = 定例、`renewal` = 更新。
- 契約体系・スライドの言語・外した / 足したスライド・並びは、URL ではなく入力（保存する JSON）に持つ。

## 依存するデータ（画面要素 → API → 元）
| 画面要素 | API | 元 |
|---|---|---|
| 企業の選択肢 | `GET /api/board?month=`（ボードと同じ応答。キャッシュを共有） | `cms_company_master` |
| スライドの数値・契約・ベンチマーク | `GET /api/companies/:id?month=<当月>`（企業ページと同じ応答） | `cms_company_monthly`・`cms_company_master`・`cms_industry_benchmark_monthly`（項目ごとの対応は docs/月次レポート.md §3） |
| 閲覧者・応募者の属性 | `GET /api/companies/:id/attributes?from=&to=`（定例 = 対象月、更新 = 期間） | `cms_member_attributes_daily` |
| 求人別の実績・Hot Job の期間 | `GET /api/companies/:id/jobs?from=&to=`（同上） | `cms_company_job_monthly` |
| 保存した入力 | `GET /api/companies/:id/cs-deck/:month/:scene` | D1 `cs_decks` |
| 保存 | `PUT /api/companies/:id/cs-deck/:month/:scene`（`CsDeckInput`） | D1 `cs_decks` + `audit_log` |
| 出しているか | `GET /api/meta` の `csDeck` | Worker の変数（`src/worker/csDeck/enabled.ts`） |

入力の形・上限は `src/shared/csDeck/schema.ts`、型ごとの並びは `presets.ts`、候補の規則は `insights.ts`、契約更新の日付は `renewal.ts`、試算は `simulation.ts`、スライドの中の書式は `format.ts`。

## 編集するときの入口
- スライドの文言・見た目: `slides/<章>/<名前>/text.ts`・`Slide.tsx`（[slides/README](./slides/README.md)）
- 型ごとの並び（必ず入る / 既定で入る / 足せる）: `src/shared/csDeck/presets.ts`（docs/月次レポート.md §2 の表も直す）
- 入力の項目を足す: `src/shared/csDeck/schema.ts`（`emptyCsDeckInput` も）→ `components/InputPanel.tsx` → `csDeckModel.ts`（`cleanInput`・`hasContent`）→ 使うテンプレート
- 候補の規則・閾値: `src/shared/csDeck/insights.ts`（docs/月次レポート.md §4 の表も直す。日本語と英語の両方）
- 契約更新の日付: `src/shared/csDeck/renewal.ts`（Salesforce の Flow と同じロジック。片方だけ変えない）
- 画面の見た目: `src/app/styles/cs-deck.css`、スライドの中: `src/app/styles/deck-slide.css` の末尾（`cd-*`）

## テスト
`tests/app/csDeck.test.tsx`（出していない環境・前金 / 定例の下書きと入力・外す / 足す / 並べ替え・保存の本文・場面 / 契約体系 / 言語の切替・最初の下書きがそのまま保存できること・全テンプレート × 日本語 / 英語の描画・スライドの中身）、`tests/shared/csDeck.test.ts`、`tests/worker/csDeck.test.ts`。
見た目は、手元でサンプルデータを起動して、ページと PDF を画像で確かめる（jsdom では文字の自動調整と PDF は動かない）。
