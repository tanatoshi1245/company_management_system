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
| `routes.ts` | `GET / PUT /api/companies/:id/cs-deck/:month`。企業は URL からだけ。PUT は `requireVerified`・zod strict・保存の前に企業がマスタにあるかを確かめる・監査ログと同じ `db.batch()` |
| `repo.ts` | D1 `cs_decks`（企業 × 対象月で 1 行。`prepare().bind()`）。形が今のスキーマに合わない行は、無いものとして返す |
| `enabled.ts` | 出す環境の判定（`CS_DECK_ENABLED` = 1 / 0、未設定 = テスト環境だけ）。出していない環境では、上の API は 404 |

スライドの数値は、ここでは扱わない（画面が、企業詳細の API から組み立てる）。BigQuery を読むのは、保存の前の企業の確認（`cms_company_master`）だけ。

## 依存するデータ
D1 `cs_decks`・`audit_log`（`d1/migrations/0007_cs_decks.sql`）、`cms_company_master`（企業の確認）。

## 編集の入口
入力の形 = `src/shared/csDeck/schema.ts`、表 = `d1/migrations/`（新しいファイルを足す）、出す環境 = `enabled.ts` と docs/月次レポート.md §7。

## テスト
`tests/worker/csDeck.test.ts`（出す環境・保存と読み出し・監査ログ・検証・権限・古い行・表が無い D1）
