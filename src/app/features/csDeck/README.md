---
tags: [domain/company-behavior, domain/scout, domain/job-posting, domain/application, layer/application, type/app-spec, table/cms_company_monthly, table/cms_company_master]
related:
  - "[[docs/月次レポート]]"
  - "[[features/csDeck/slides/README]]"
  - "[[features/company/README]]"
  - "[[components/charts/README]]"
status: active
---

# features/csDeck — 月次レポート（CS 向けのスライド作成。`/cs-deck`）

## 役割
CS が契約企業へお出しする月次のご報告スライドを作るページ。企業と対象月を選ぶと、数値の入ったスライドと、所見の候補が入った下書きができる。
CS が直して保存し、PDF でダウンロードする。**AI は使わない**。全体の説明は [docs/月次レポート.md](../../../../docs/月次レポート.md)。
**いまはテスト環境だけに出している**（`/api/meta` の `csDeck`）。

| ファイル | 内容 |
|---|---|
| `CsDeckPage.tsx` | ページ（default export）。企業・対象月の選択、保存、PDF、左 = 入力 / 右 = プレビューとスライドの一覧 |
| `csDeckModel.ts` | 画面を持たない部分: 企業詳細の応答 → スライドの数値（`buildDeckData`）、候補を入れる、保存できる形（`cleanInput`・`validateInput`）、どのスライドを出すか（`planSlides`）、既定の対象月、ファイル名 |
| `components/InputPanel.tsx` | 入力欄（選考状況・良かった点・改善できる点・来月の戦略・契約のご提案） |
| `locale.ts` | 画面の文言（日本語 / 英語。操作まわりだけ。**スライドの中身は日本語だけ**） |
| `slides/` | テンプレート（1 枚 = 1 フォルダ）と枠・グラフ → [README](./slides/README.md) |
| `pdf/` | PDF の作成 → [README](./pdf/README.md) |

## URL 状態
`/cs-deck?company=<企業 ID>&month=YYYY-MM&slide=<テンプレート ID>`
`month` が空・選べない月のときは既定（月の 15 日までは前月、16 日からは当月）。選べる月は、マートの窓（直近 13 か月 + 当月）のうち契約が始まった月以降。

## 依存するデータ（画面要素 → API → 元）
| 画面要素 | API | 元 |
|---|---|---|
| 企業の選択肢 | `GET /api/board?month=`（ボードと同じ応答。キャッシュを共有） | `cms_company_master` |
| スライドの数値・契約 | `GET /api/companies/:id?month=<当月>`（企業ページと同じ応答） | `cms_company_monthly`・`cms_company_master`（項目ごとの対応は docs/月次レポート.md §3） |
| 保存した入力 | `GET /api/companies/:id/cs-deck/:month` | D1 `cs_decks` |
| 保存 | `PUT /api/companies/:id/cs-deck/:month`（`CsDeckInput`） | D1 `cs_decks` + `audit_log` |
| 出しているか | `GET /api/meta` の `csDeck` | Worker の変数（`src/worker/csDeck/enabled.ts`） |

入力の形・上限は `src/shared/csDeck/schema.ts`、候補の規則は `insights.ts`、契約のご提案の時期は `renewal.ts`。

## 編集するときの入口
- スライドの文言・見た目: `slides/<章>/<名前>/text.ts`・`Slide.tsx`（[slides/README](./slides/README.md)）
- 入力の項目を足す: `src/shared/csDeck/schema.ts` → `components/InputPanel.tsx` → `csDeckModel.ts`（`cleanInput`・`planSlides`）→ 使うテンプレート
- 候補の規則・閾値: `src/shared/csDeck/insights.ts`（docs/月次レポート.md §4 の表も直す）
- 契約のご提案: `src/shared/csDeck/renewal.ts`（Salesforce の Flow と同じロジック。片方だけ変えない）
- 画面の見た目: `src/app/styles/cs-deck.css`、スライドの中: `src/app/styles/deck-slide.css` の末尾（`cd-*`）

## テスト
`tests/app/csDeck.test.tsx`（出していない環境・下書きと候補・入力がスライドに出る・保存の本文・契約のご提案を出す条件・全テンプレートの描画）、`tests/shared/csDeck.test.ts`、`tests/worker/csDeck.test.ts`。
見た目は、手元でサンプルデータを起動して、ページと PDF を画像で確かめる（jsdom では文字の自動調整と PDF は動かない）。
