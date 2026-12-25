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
- `scoutTextDoc.ts`: 応答 → NotebookLM のチャットに貼る文面（`buildScoutTextChat(res, { key })`。**文面は 1 つだけ**。取り決め v1.1 = 依頼 1 行 + 情報 6 行（送信元の業界・主な送り先の職種（1 つ）・元の文面の言語・元の件名の長さ・元の本文の長さ・直し方）+ 件名 + 本文。2026-12-25 に作り直した）。指示・ルール・データの説明・企業種別・職種別の表・受信者の属性は書かない（NotebookLM の側に置く / どのルールも使わない）。本文は切らず、空白だけ詰める（`tidyBody`）。**直し方（`rewritePlan`）**: 直近 1 年の数字（応答の `templates[].year`）で決める（選んでいる期間では変わらない）。主な職種 = 直近 1 年の送信がいちばん多い職種。その職種あて `DOC_SMALL_FIX_MIN_SENDS`（30）通以上 かつ 興味あり返信率 ≧ その職種の中央値 → 小さく直す、それ以外 → 組み直す。**主な職種あてが 30 通未満でも、文面の全体で 30 通以上なら、全体の数字 × ならした中央値で判定する**（取り決め v1.1。2026-12-25。「主な送り先の職種」の行は主な職種のまま。行は「〈職種〉あては 送信 n 通と少ないため、全体で 送信 N 通・興味あり返信率 x.x%、送り先の職種の構成でならした中央値 y.y% と比べた」）。全体でも 30 通未満なら、実績では判定しない。**「直し方」の行は、必ず「- 直し方: 小さく直す（」か「- 直し方: 組み直す（」で始まる**（NotebookLM 側は最初の語に従う。かっこの中は人が確かめるための数字と理由で、形は 11 通り = `tests/shared/scoutTextDoc.test.ts` に一覧）。上限の判定（「上限以内」など）・業界のグループは、情報の行に書かない。いちばん多い職種が送信の `DOC_MIX_MAX_TOP_SHARE`（30%）未満なら「特定の職種に偏らない」とし、文面全体の数字と「送り先の職種の構成でならした中央値」（中央値のある職種あての送信数で重みを付けた平均。その送信が全体の `DOC_MIX_MIN_BENCH_SHARE`（50%）に届かなければ判定しない）で判定する。通数が足りない・中央値が無い・職種が分からないときは組み直す（行に理由を書く）。率は書く値（0.1% 単位）どうしで比べる。**判定の定義の正は NotebookLM 側の文書の「ルール 2・直し方の判定」**（claude_analysis `01_データ分析/スカウト分析/分析結果一覧とコード/20261225_スカウト文面添削_NotebookLM設定とルール/NotebookLM用/00_…`）。値を変えるときは、その文書とここの定数の両方を直す。**件名・本文の長さの上限（何字までか）は、アプリには持たない**（NotebookLM 側のルール 3 だけ。アプリは数えて書くだけ）。元の件名の長さ = 貼る文面に出す件名（1 行にして前後の空白を除いたもの）の字数（言語によらず字数。件名なしは「0 字（件名なし）」。`subjectLengthLabel`）。元の本文の長さ = 英語は語数（`enWordCount`。NotebookLM 側の文書のフォルダの `scripts/textfeat.py` の `en_words` と同じ数え方）、それ以外は字数。文字数の目安 `SCOUT_TEXT_CHAT_TARGET_CHARS`（2,000 字。NotebookLM のチャットの入力の上限は公表されていないので、安全側の目安）。**目安を超えた文面は、2 回に分けても貼れる（次の手。画面は、まず分けずに貼ってもらう = 分けて貼ると NotebookLM の添削がうまくいかないことが多かったため）**（`splitScoutTextChat`。文言は `DOC_SPLIT` = NotebookLM 側のカスタム指示が読むので、変えるときは一緒に。**2 回目にも、1 回目と同じ情報の行（6 行）を書く**。切るのは行の境目だけで、両方が目安に収まる位置 → 併記の文面は言語の境目（日本語の文の 90% 以上が片方・英語の文の 90% 以上がもう片方に入る位置。`DOC_SPLIT_LANG_MIN_SEP`。文の量は `scoutTextLang.ts` の `scoutLineProse`）→ 段落の境目 → まん中に近い位置 の順。3 回以上には分けない）。文面は表示言語に関係なく日本語（NotebookLM のソースと同じ言葉にそろえるため）
- `scoutTextLang.ts`: 件名 + 本文 → 元の文面の言語（`detectScoutLang` = 日本語 / 英語 / 日本語と英語の併記 / その他）。文字の割合ではなく、**文として書かれた量**で決める（ひらがなのある行 = 日本語の文、英単語 4 語以上で the / we / you などを含む行 = 英語の文。URL・社名・職種名・署名の英字は数えない）。英語の割合 0.8 以上 = 英語、0.2 以下 = 日本語、その間 = 併記。**本文で判定し、件名は、本文に数えられる文字が無いとき・本文の割合が閾値のすぐ近く（±0.05）のときだけ使う**（2026-12-25。件名だけ日本語の中国語の文面・「Re:」の件名の日本語の文面を取り違えていた）。日本語・英語・中国語以外の文字（タイ・アラビア・キリルなど）が多い文面、ひらがなの無い漢字の文面、英語の文がほとんど無い英字の文面（英語以外の言語）は「その他」。ひらがなのある行が英字に比べてごく少ない（`LANG_JA_MIN_VS_LATIN`）ときは、日本語として数えない。規則と閾値は `tests/shared/scoutTextLang.test.ts`
- `marts.ts`: `STAGED_SCOUT_TEXT_MARTS`（`cms_scout_text_*` 4 表。2026-12-25 に `cms_scout_text_daily` を追加）と、`toStagingScript(script, 'scout-text')`（`npm run scout-text:staging-sql`）
