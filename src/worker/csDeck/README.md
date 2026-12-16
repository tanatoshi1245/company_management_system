---
tags: [domain/company-behavior, layer/application, type/app-spec]
related:
  - "[[docs/月次レポート]]"
  - "[[src/worker/routes/README]]"
  - "[[d1/README]]"
status: active
---

# worker/csDeck — 月次レポートの入力の保存

## 役割
| ファイル | 内容 |
|---|---|
| `routes.ts` | `GET / PUT /api/companies/:id/cs-deck/:month/:scene`（scene = `regular` 定例 / `renewal` 更新）。企業は URL からだけ。PUT は `requireVerified`・zod strict・保存の前に企業がマスタにあるかを確かめる・監査ログと同じ `db.batch()`（監査の entityId は `<企業>:<月>:<場面>`） |
| `repo.ts` | D1 `cs_decks`（企業 × 対象月 × 場面で 1 行。`prepare().bind()`）。古い版（v1）の行は読み替えて返し、どの版の形にも合わない行は、無いものとして返す |
| `enabled.ts` | 出す環境の判定（`CS_DECK_ENABLED` = 1 / 0、未設定 = 本番以外（テスト環境・プレビュー））。出していない環境では、上の API は 404 |

スライドの数値は、ここでは扱わない（画面が、企業詳細・属性・求人の API から組み立てる）。BigQuery を読むのは、保存の前の企業の確認（`cms_company_master`）だけ。
表・場面の列が無い D1（マイグレーションの前）でも、GET は 200 で「保存なし」を返す（ページを開けるようにするため）。

## 依存するデータ
D1 `cs_decks`・`audit_log`（`d1/migrations/0007_cs_decks.sql`・`0008_cs_decks_scene.sql`）、`cms_company_master`（企業の確認）。

## 編集の入口
入力の形 = `src/shared/csDeck/schema.ts`、表 = `d1/migrations/`（新しいファイルを足す）、出す環境 = `enabled.ts` と docs/月次レポート.md §7。

## テスト
`tests/worker/csDeck.test.ts`（出す環境・保存と読み出し・場面ごとの行・監査ログ・検証・権限・v1 の読み替え・古い行・表や列が無い D1・マイグレーション 0008）
