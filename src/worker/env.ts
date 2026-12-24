/** Worker に渡る変数・Secret・バインディング（wrangler.jsonc の vars / d1_databases と Cloudflare ダッシュボードの Secrets） */
export interface Env {
  ASSETS: Fetcher;
  /** D1（目標・企業設定・監査ログ・app_meta）。未バインドなら書き込み系 API は 503 storage */
  CMS_DB?: D1Database;
  BQ_PROJECT: string;
  BQ_LOCATION: string;
  /** '1' で BigQuery を呼ばずフィクスチャ（サンプルデータ）で動く。未ログインでも閲覧できる（読み取り専用） */
  BQ_MOCK?: string;
  /** 専用 SA（cms-bq-reader@bq-hgt）の鍵 JSON（Secret） */
  BQ_SA_KEY?: string;
  /** Worker 内蔵の Google ログイン（3 つとも Secret）。GOOGLE_CLIENT_ID があればこの方式。無くて BQ_MOCK も 1 でなければ fail-closed（503） */
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  /** セッション Cookie の署名鍵（32 文字以上。`openssl rand -base64 32`） */
  SESSION_SECRET?: string;
  /** セッションの長さ（秒）。既定 604800（7 日） */
  SESSION_TTL_SEC?: string;
  /** 個別に許可するメール（カンマ区切り。`@partner.example` のようにドメインも書ける） */
  ALLOWED_EMAILS?: string;
  /** 許可するメールドメイン（wrangler.jsonc の vars で `daijob.com`） */
  ALLOWED_EMAIL_DOMAINS?: string;
  /** マート応答のキャッシュ上限（秒）。既定は次回 08:30 JST まで */
  CACHE_TTL_SEC?: string;
  /** CS 担当の既定の出所: sales_staff（既定。企業管理ツール active_companies）/ sf_account_owner / sf_contract_owner。マートの owner_source と合わせる */
  OWNER_SOURCE?: string;
  /** 業界ベンチマークを使う最小企業数（既定 5） */
  BENCH_MIN_N?: string;
  /** モック時のログイン者メール（担当=自分 の確認用） */
  DEV_USER_EMAIL?: string;
  /** 環境の名前（production / staging / preview）。画面の「テスト環境」表示に使う */
  APP_ENV?: string;
  /**
   * 読むマートの系統: 'prod'（既定。bq-hgt.dwh.cms_*）/ 'staging'（テスト環境。bq-hgt.dwh.cms_stg_*。src/shared/marts.ts の許可リストの表だけ）。
   * 'staging' のときは BigQuery への書き込み（スカウト未利用の MERGE）もしない（D1 にだけ保存する）
   */
  MART_ENV?: string;
  /** 月次レポート（/cs-deck）を出すか。"1" = 出す / "0" = 出さない / 未設定 = テスト環境だけ出す（src/worker/csDeck/enabled.ts） */
  CS_DECK_ENABLED?: string;
  /**
   * NotebookLM のリンク（企業詳細の「NotebookLM で開く」）を見られる・登録できる人（カンマ・空白区切りのメールアドレス。`@daijob.com` のようにドメインも書ける）。
   * **未設定なら、誰にも出さない**（src/worker/services/notebookAccess.ts）。メールアドレスはリポジトリに書かず、Worker の変数 / Secret に置く
   */
  NOTEBOOK_ALLOWED_EMAILS?: string;
  /** 共通のノートブックの URL（企業に登録が無いときに開く。https://notebook.google.com/notebook/<ID> の形だけ）。未設定なら、登録のある企業だけリンクが出る */
  NOTEBOOK_URL?: string;
}

export function isMock(env: Env): boolean {
  return env.BQ_MOCK === '1' || env.BQ_MOCK === 'true';
}

export function intVar(v: string | undefined, dflt: number): number {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : dflt;
}
