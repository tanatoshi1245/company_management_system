---
tags: [domain/scout, layer/application, type/readme]
related:
  - "[[docs/AI機能]]"
  - "[[ai/session]]"
  - "[[scripts/ai/README]]"
status: active
---

# ai/ — AI 機能のセッション用の手順書

アプリの画面の依頼で立ち上がる **Claude Code のセッション**が読む文書（docs/AI機能.md「セッションで作る方式」。2026-12-02〜）。
人が読む設計・設定の説明は [`docs/AI機能.md`](../docs/AI機能.md)。

| ファイル | 役割 |
|---|---|
| [`session.md`](./session.md) | セッションの手順（受け取る → 作る → 返す）と、守ること |
| [`scout/guide.md`](./scout/guide.md) | スカウト文面の作り方（受け取る内容・要点のまとめ方・モデルごとの書き分け・返す形） |

## 依存するデータ

セッションは BigQuery を読まない。分析対象（返信率の高い文面）・求人の内容・モデルの作り方は、Worker が `dwh.cms_ai_*` と D1 から集めて、
`GET /hook/ai/jobs/:id/context` で渡す（`src/worker/ai/scout/session.ts` の `sessionContextBody`）。

## 編集するときの入口

- 渡す内容を変える: `src/worker/ai/scout/session.ts`（`sessionContextBody`）→ `scout/guide.md` の「受け取る内容」
- 返す形を変える: `src/worker/ai/scout/session.ts`（`ScoutSessionResultSchema`）→ `scout/guide.md` の「返す形」
- 道具: `scripts/ai/`（`context.mjs`・`submit.mjs`）

## テスト

`tests/worker/aiScoutSession.test.ts`（発火・受け口・結果の検証）、`tests/repo/aiSessionScripts.test.ts`（道具の送り先の制限・手順書と道具の対応）。
