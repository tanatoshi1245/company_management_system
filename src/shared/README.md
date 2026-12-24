---
tags: [domain/application, layer/application, type/code-index]
related:
  - "[[README]]"
  - "[[docs/指標定義]]"
status: active
---

# shared — Worker とブラウザで共用する純粋関数

## 役割
- `calendar/`: JST の日付・月・営業日（祝日 `jp-holidays.json`、年末年始）
- `schema/`: 応答の zod スキーマと DATA_VERSION
- `metrics/`: 消化率・ペース・ベンチマーク・ヒートマップ・ヘルス（M1）
- `caveats.ts`: データの注記、`labels.ts`: 日本語ラベル（M1）

## 依存するデータ
マートの列名は `schema/` の型に現れる。元テーブルは `bq/marts/*/README.md`。

## テスト
tests/shared/*.test.ts

## 2026-11-30 の追加
- `i18n/`: 表示言語（`lang.ts` = 言語の状態と URL ⇄ 言語、`values.ts` = マートの値の英語の表示名 `trv()`、`labels.ts` = ラベルの対応表の英語版）。Worker は言語を持たない（API の値は日本語のまま）。書き方は `src/app/i18n/README.md`
- `marts.ts`: テスト環境用のマート（`cms_stg_*`）の許可リスト `STAGED_MARTS`、SQL の書き換え `toStagingSql`、本番のスクリプト → テスト用 `toStagingScript`（`docs/リリースフロー.md`）
- `calendar/buckets.ts`: 企業ページの期間の粒度（月別 / 週別 / 日別）と、期間を週 / 日に区切るバケツ
- `labels.ts`: 契約プラン（`CONTRACT_PLANS` / `contractPlanKey`）、契約体系の出所、スカウト未利用の理由の短い表示名

## 2026-12-23 の追加
- `schema/scoutText.ts`: NotebookLM 用のスカウト文面データの応答（`ScoutTextResponseSchema`）と `SCOUT_TEXT_VERSION`（この応答だけの版。`DATA_VERSION` とは別に上げる）
- `scoutTextDoc.ts`: 応答 → NotebookLM のチャットに貼る文面（`buildScoutTextChat`。依頼文 + 添削するデータを 1 つにした Markdown）。文面の番号は一覧の番号（`rank`）のままで、選んだ文面だけを載せても振り直さない（依頼文の番号の並びは `scoutTextNos`）。添削に使わない情報（作成日・文面 ID・契約の情報など）は書かない。文面は表示言語に関係なく日本語（NotebookLM のソースと同じ言葉にそろえるため）
- `marts.ts`: `STAGED_SCOUT_TEXT_MARTS`（`cms_scout_text_*` 3 表）と、`toStagingScript(script, 'scout-text')`（`npm run scout-text:staging-sql`）
