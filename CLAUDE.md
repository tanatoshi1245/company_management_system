# CLAUDE.md — company_management_system

契約企業マネジメントシステム（CS 向け。Cloudflare Workers + React + BigQuery マート + D1）。編集前に次を読む。

1. [`README.md`](./README.md)（全体像・API・セキュリティの前提）
2. 触る画面の `src/app/features/<feature>/README.md`、触るマートの `bq/marts/<table>/README.md`
3. 数字の式を変えるなら [`docs/指標定義.md`](./docs/指標定義.md) と `src/shared/metrics/definitions.ts`（同じ内容を両方に書く）。マートのロジック（結合・絞り込み・重複排除・期間）や元の列を変えたら [`docs/数値の出所.md`](./docs/数値の出所.md) も直す
4. BQ 接続・テーブル定義・ビジネス定義（RA/RDS 除外、興味あり判定、スナップショット重複排除）は `tanatoshi1245/claude_analysis` の `CLAUDE.md` を正とする

## リリースの順番（必須。2026-11-30 ユーザー決定）

**修正・機能追加は、必ず テスト環境に実装 → ユーザーが確認して「OK」と明示 → 本番に実装 の順で進める。** 依頼文に「テスト環境で」と無くても適用する。手順・環境の作り方は [`docs/リリースフロー.md`](./docs/リリースフロー.md)。

- OK が出る前に、本番へ出さない: `main` へのマージ、本番のスケジュールドクエリ（設定 ID は `bq/README.md`）の差し替え・手動実行、本番 D1 のマイグレーション
- `staging` ブランチはテスト環境へ出すための写し。ほかの変更が確認中で載っているときは上書きせず、作業ブランチを `staging` にマージする。`staging` を `main` へマージしない・`staging` から作業ブランチを作らない
- テスト環境 = Worker `company-management-system-staging`（ブランチ `staging`、`wrangler.jsonc` の `env.staging`）+ テスト用マート `bq-hgt.dwh.cms_stg_*`（`npm run marts:staging-sql` で作る SQL を実行）+ テスト用 D1。BigQuery の本番の表には書き込まない
- マートを変えるときは、先にテスト用マートで実行し、本番マートとの突合結果を `bq/README.md` に記録する。本番へは OK のあと、**スケジュールドクエリ → D1 → Worker（main）** の順に出す
- 作業の報告では「テスト環境まで」か「本番まで」かを必ず書く。テスト環境で確認してほしい点（画面・操作・数字）を具体的に伝える
- 文書だけの変更は対象外

## 守ること

- **SQL は `@param` だけ**（`src/worker/sql/*`）。文字列連結でクエリを組み立てない。テーブル名は `bq-hgt.dwh.cms_*` 固定（テスト環境の `cms_stg_*` への切替は `src/shared/marts.ts` の許可リストと `MART_ENV` だけで行う）。生テーブルを Worker から読まない（マートに列を足す）
- **D1 は `prepare().bind()`**。更新と監査ログ（`AuditRepo.insertStmt`）を同じ `db.batch()` に入れる。`company_id` は URL パスからだけ受け取る
- **書き込みルートは `requireVerified`** を付ける（`sameOriginGuard` は `/api/*` に掛かっている）。入力は `src/shared/schema/*` の zod（`.strict()`）で検証する
- **認証情報をコード・フロント・リポジトリに置かない**（Workers Secret のみ）。`git ls-files` で確認する。`/api/health` に値を出さない
- **応答の形・指標の式・ヒートマップの閾値を変えたら `DATA_VERSION`（`src/shared/schema/common.ts`）を +1** し、`docs/指標定義.md` と README を直す
- **チャート / ヒートセルを書く前に `dataviz` スキルをロード**し、パレットを変えたら `validate_palette.js` の結果を `src/app/components/charts/README.md` に記録する
- **新しいディレクトリには README**（YAML フロントマター `tags`（claude_analysis の `00_セマンティックレイヤー/タグ体系.md`）、役割、依存するデータ、編集の入口、テスト）。`tests/repo/readme-frontmatter.test.ts` が検証する
- **画面の文言は日本語と英語の両方を書く**（`src/app/i18n/README.md`。各 feature の `locale.ts` に ja / en を同じキーで。データの値は変えず、表示するところで `trv()` / ラベル関数を通す）
- 変更後は `npm run typecheck && npm test && npm run build && npx wrangler deploy --dry-run --outdir /tmp/wr` を通してからコミットする（テスト環境の設定は `rm -rf dist .wrangler/deploy && npm run build:staging && npx wrangler deploy --dry-run --outdir /tmp/wr-stg`。`--env staging` では切り替わらない）
- マートの SQL を変えたら dry run でスキャン量を確認し、`bq/README.md` に記録する。登録済みスケジュールドクエリ（設定 ID は `bq/README.md`）にも貼り替える
- コミットメッセージ・コード・ドキュメントにモデル名を書かない
- 企業種別・契約種別・契約プランは企業種別マスター（働くDB の契約。`cms_company_master.company_type / contract_type_unified / contract_plan_unified`）を使う。プロファイルの `company_type` / `contract_type` / `rpo_contract` で判定しない（`dj_contract_type` は参考表示のみ）
- PR を `main` にマージしたら [`docs/変更履歴.md`](./docs/変更履歴.md) に 1 行足す（日付・PR・種別・変更内容・反映先の文書）

## よく触る場所

| やりたいこと | 場所 |
|---|---|
| テスト環境に出す / 本番に出す | [`docs/リリースフロー.md`](./docs/リリースフロー.md) |
| 月次レポート（CS 向けのスライド作成。`/cs-deck`。本番以外だけ）のスライドを直す・足す | [`docs/月次レポート.md`](./docs/月次レポート.md) → `src/app/features/csDeck/slides/README.md`（1 枚 = 1 フォルダ。文言は `text.ts` に日本語 / 英語の両方）。型（前金 / 成果報酬 × 定例 / 更新）ごとの並び = `src/shared/csDeck/presets.ts`、候補の規則 = `insights.ts`、契約更新の日付 = `renewal.ts`（Salesforce の Flow と同じロジック。片方だけ変えない）。金額は税抜で出す |
| 企業詳細・スカウトの実績タブの NotebookLM の連携（「NotebookLM 用のスカウト文面データ」のパネルと、その中の「NotebookLM で開く」。埋め込みはできないのでリンクだけ。**パネルもリンクも、見られるのは Worker の変数 `NOTEBOOK_ALLOWED_EMAILS` の人だけ = 未設定なら誰にも出ない。メールアドレスはリポジトリに書かない**。開く先は企業ごとの URL、無ければ共通のノートブック = `wrangler.jsonc` の `NOTEBOOK_URL`。文面データのマートは週 1 回 = `bq/scout_text/README.md`） | `src/app/features/company/CompanyPage.tsx`（出し分け）→ `components/ScoutTextPanel.tsx` → `components/NotebookLink.tsx` → `src/shared/schema/notebook.ts`（URL の検証。ホスト名は固定）→ `src/worker/services/notebookAccess.ts`（見られる人の判定。`requireNotebook` を `routes/notebook.ts`・`routes/scoutText.ts` の両方に掛ける）→ D1 `company_notebooks` |
| 画面の文言（日本語 / 英語） | 各 feature の `locale.ts`、共通は `src/app/i18n/common.ts`、値の英訳は `src/shared/i18n/values.ts` |
| ボードの列・指標を足す | `src/shared/metrics/definitions.ts` → `bq/marts/scheduled_query.sql`（列）→ `src/worker/sql/companyMonthly.ts` → `src/shared/schema/board.ts` → `features/home/components/CompanyBoard.tsx` |
| 判定の閾値 | `src/shared/metrics/{pace,heatmap,health}.ts` |
| 画面の文言・ラベル | `src/shared/labels.ts`、注記は `src/shared/caveats.ts` |
| 目標の項目を増やす | `d1/migrations/`（新規ファイル）→ `src/shared/schema/targets.ts` → `src/worker/d1/targetsRepo.ts` → `features/targets/targetsModel.ts` |
| 祝日 | `npm run holidays:update <CSV>` |
