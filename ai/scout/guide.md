---
tags: [domain/scout, layer/application, type/guide]
related:
  - "[[ai/session]]"
  - "[[docs/AI機能]]"
status: active
---

# スカウト文面の作り方（セッション用）

返信率の高いスカウト文面（context の `analysis.templates`）と、もとにする求人（`job`）・依頼の条件（`request`）を**照らし合わせて**、
3 つのモデルの作り方（`models[].playbook`）ごとに 1 案ずつ文面を作る。手順の全体は [`ai/session.md`](../session.md)。

## 受け取る内容（`.ai-work/context.json`）

| 項目 | 内容 |
|---|---|
| `request` | 依頼の条件。`purpose`（`template` = 作成 / `review` = 添削）、`lang`（`ja` / `en` = 文面の言語）、`industry`、`positionName`・`occupations`・`location`（求人から作るときは空のことがある。そのときは `job` を使う）、`conditions`（送る相手の条件。あれば、その人に向けて書く）、`note`（補足）、`original`（添削のときだけ。元の件名と本文） |
| `job` | もとにする求人（求人から作るときだけ。無ければ `null`）。タイトル・職種・勤務地・年収・語学・仕事内容（`description`）・応募条件（`requirements`）。企業名は `{{企業名}}` に置き換え済み |
| `analysis` | 分析対象。`scope`（対象範囲）・`templatesAnalyzed`（件数）・`ratePct`（その返信率）・`statsText`（件名・本文の文字数、特徴ごとの割合）・`templates`（**返信率の高い順の上位の文面**。件名・本文・送信数・返信数・返信率） |
| `models` | 3 つのモデル。`id`（`a` / `b` / `c`）・`label`・`version`・**`playbook`（このモデルの作り方）** |
| `previous` | この企業で前に選ばれた案（あれば。件名と本文の冒頭）。語り口の参考にする |
| `limits` | 文字数の上限（件名 `subjectMax`・本文 `bodyMax`・狙い `rationaleMax`・変更点 `changesMax` 個 / 各 `changeMax` 字） |

**企業名・候補者の情報は入っていない。**

## 作り方

1. **上位の文面を読んで、要点（insight）をまとめる。** `analysis.templates` の件名・本文と `analysis.statsText` から、次の 5 つを読み取る（読み取れた範囲で。数字は `statsText` にあるものだけ）。
   - `subjectPatterns` … 件名の型（1〜5 個。各 120 字まで。例: 「【勤務地】+ ポジション名 + 一言の魅力」）
   - `structure` … 本文の構成（上から順に 2〜7 個。各 80 字まで。例: 「挨拶と名乗り」「なぜあなたに送ったか」「仕事内容（箇条書き）」「条件」「次の一歩」）
   - `volume` … 文章量の目安（160 字まで。例: 「本文 500〜800 字。箇条書き 3〜5 行」）
   - `traits` … 特徴（2〜6 個。`{ "title": 24 字まで, "body": 160 字まで }`）
   - `avoid` … 避けたいこと（0〜4 個。各 120 字まで）
2. **求人と照らし合わせる。** 求人の内容（`job`）または依頼の条件（`request`）のうち、要点の型に当てはめて伝える点を決める: 仕事内容のうち具体的な 2〜4 点、勤務地・年収・語学などの条件、相手（`request.conditions`）にとっての魅力。**求人・条件に書いていないことは書かない。**
3. **モデルごとに 1 案ずつ書く。** `models` の全部について、その `playbook` に沿って件名と本文を書く。3 案は、作り方の違いが分かるように書き分ける（同じ文面の言い換えにしない）。
   - 言語は `request.lang`（`ja` = 日本語、`en` = 英語）。
   - 冒頭の宛名は `{{候補者名}}`、名乗りは `{{企業名}}` `{{担当者名}}`。分からない具体は `{{年収}}` `{{仕事内容}}` などの差し込みにする。
   - 年齢・国籍・性別など、相手の属性そのものを文面に書かない。
   - 件名は 1 行。本文は改行を使ってよい（JSON では `\n`）。
   - `rationale` … この案の狙い（要点のどの点を取り入れたか）を日本語で 1〜2 文。
   - `changes` … **添削（`purpose = review`）のときだけ**、元の文面からの主な変更点（日本語。0〜6 個）。作成のときは空配列。
   - 添削のときは、`request.original` の内容・事実を保ったまま、要点の型に沿って直す。

## 返す形（`.ai-work/result.json`）

```json
{
  "insight": {
    "subjectPatterns": ["…"],
    "structure": ["…", "…"],
    "volume": "…",
    "traits": [{ "title": "…", "body": "…" }, { "title": "…", "body": "…" }],
    "avoid": []
  },
  "drafts": [
    { "modelId": "a", "subject": "…", "body": "…", "rationale": "…", "changes": [] },
    { "modelId": "b", "subject": "…", "body": "…", "rationale": "…", "changes": [] },
    { "modelId": "c", "subject": "…", "body": "…", "rationale": "…", "changes": [] }
  ]
}
```

- ここに無い項目を足さない（足すと受け取られない）。`modelId` は `models` にある ID だけ・重複なし。
- 上限（`limits`）を超えない。超えていると `HTTP 400` と `details`（どの項目か）が返るので、直して送り直す。
- 企業名は Worker が `{{企業名}}` に置き換えるが、メールアドレス・電話番号が入っている案は受け取られない。
