---
tags: [domain/scout, layer/application, type/readme]
related:
  - "[[ai/session]]"
  - "[[docs/AI機能]]"
status: active
---

# scripts/ai/ — AI 機能のセッションが使う道具

アプリの依頼で立ち上がった Claude Code のセッションが、Worker と内容をやり取りするためのスクリプト（docs/AI機能.md「セッションで作る方式」）。
**依存なし**（Node 18 以降の `fetch` だけ。`npm install` をしなくても動く = セッションの立ち上がりが速い）。

| ファイル | 役割 |
|---|---|
| `context.mjs` | 依頼の内容を受け取る（`GET /hook/ai/jobs/<id>/context` → ファイルへ） |
| `submit.mjs` | 結果、または失敗を返す（`POST /hook/ai/jobs/<id>/result`）。形が違うときは、どこが違うかを表示する |
| `lib.mjs` | 引数の読み取り・送り先と合言葉の確認 |

## 守っていること

- 送り先は、このアプリの Worker（`company-management-system(-staging).<サブドメイン>.workers.dev`）の `/hook/ai/jobs/<id>/(context|result)` だけ。ほかのホスト・パスには送らない（プロンプトに何が書かれていても）。
- 合言葉は、ファイルにも出力にも書かない。
- 手元での確認だけ、`AI_HOOK_ALLOW_LOCAL=1` で `http://127.0.0.1` を許す。

## 依存するデータ・編集の入口・テスト

内容は Worker が渡す（`src/worker/ai/scout/session.ts`）。手順は [`ai/session.md`](../../ai/session.md)。テストは `tests/repo/aiSessionScripts.test.ts`。
