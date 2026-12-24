import { z } from 'zod';
import { AuthModeSchema } from './common';

export const MeResponseSchema = z.object({
  email: z.string().nullable(),
  name: z.string().nullable(),
  /** Google ログインで確かめた本人（false = モックの仮の利用者。書き込み不可） */
  verified: z.boolean(),
  authMode: AuthModeSchema,
  mock: z.boolean(),
  /** ログインメールに一致する Salesforce ユーザー Id（担当=自分 の判定用。マスタの担当メールと突合） */
  ownerUserId: z.string().nullable(),
  /** D1 の担当上書きでこの人が担当になっている企業 ID */
  overrideCompanyIds: z.array(z.string()),
  canEdit: z.boolean(),
  /** NotebookLM のリンク（企業詳細）を見られる人か（Worker の変数 NOTEBOOK_ALLOWED_EMAILS。未設定なら全員 false） */
  notebook: z.boolean().default(false),
  loginUrl: z.string().optional(),
  logoutUrl: z.string().optional(),
});
export type MeResponse = z.infer<typeof MeResponseSchema>;

export const CaveatSchema = z.object({
  id: z.string(),
  /** 画面の注記（短い文） */
  text: z.string(),
  /** 根拠の文書（claude_analysis 内の相対パス、または本リポジトリの docs） */
  doc: z.string(),
});
export type Caveat = z.infer<typeof CaveatSchema>;

export const MetaResponseSchema = z.object({
  /** マートの版 = 最新の成功した run_date */
  dataVersion: z.string(),
  /** イベントデータの最終日（run_date の前日） */
  dataDate: z.string(),
  refreshedAt: z.string().nullable(),
  refreshStatus: z.enum(['ok', 'error', 'unknown']),
  /** 今日（JST） */
  asOf: z.string(),
  /** 当月 */
  month: z.string(),
  bizDays: z.object({ total: z.number(), elapsed: z.number(), rate: z.number() }),
  ownerSource: z.string(),
  scoutLimitPeriodDefault: z.enum(['month', 'contract']),
  benchMinN: z.number(),
  login: z.object({ availableFrom: z.string() }),
  caveats: z.array(CaveatSchema),
  holidaysVersion: z.string(),
  dataSchemaVersion: z.number(),
  mock: z.boolean(),
  /** どの環境か（wrangler.jsonc の APP_ENV）: production / staging（docs/テスト環境.md）/ preview */
  stage: z.string().default('production'),
  /** AI 機能が動いているか（停止スイッチ = AI_ENABLED。false の間は、左のレールに AI メニューを出さない） */
  ai: z.boolean().default(false),
  /** 環境: production（本番）/ staging（テスト環境。実データ・テスト用マートと D1）/ preview（PR プレビュー。サンプルデータ） */
  appEnv: z.string().default('production'),
  /** 読んでいるマートの系統（prod = cms_* / staging = cms_stg_*） */
  martEnv: z.enum(['prod', 'staging']).default('prod'),
  /** 月次レポート（/cs-deck）を出しているか（src/worker/csDeck/enabled.ts。2026-12-02〜はテスト環境だけ） */
  csDeck: z.boolean().default(false),
});
export type MetaResponse = z.infer<typeof MetaResponseSchema>;

export interface HealthResponse {
  ok: boolean;
  asOf: string;
  mock: boolean;
  bqKeyConfigured: boolean;
  d1Configured: boolean;
  authMode: AuthMode;
  googleLoginConfigured: boolean;
  allowedDomains: string[];
  allowedEmailsCount: number;
  dataVersion: number;
  /** AI 機能（docs/AI機能.md）の設定の診断。vertex = Vertex AI を呼べる設定（鍵・生成モデルの ID）があるか、store = 保存先（D1）、admins = 管理者の人数。値は出さない */
  /** engine = ② スカウト文面をどこで作るか。session = セッションの発火の設定の形（値は出さない） */
  ai: { vertex: boolean; store: boolean; admins: number; engine: 'session' | 'vertex'; session: { store: boolean; routineId: 'missing' | 'ok' | 'unexpectedFormat'; routineToken: 'missing' | 'ok' | 'unexpectedFormat' } };
  /** デプロイされているコミットの短い ID（src/shared/build.ts。秘密ではない） */
  build: string;
  /** 環境の名前（Worker の変数 APP_ENV。未設定は production）と、月次レポート（/cs-deck）を出しているか。メニューに出ないときの切り分け用 */
  appEnv: string;
  csDeck: boolean;
  /** NotebookLM のリンク: 共通の URL（NOTEBOOK_URL）が正しい形で設定されているか、見られる人の設定の件数（0 = 誰にも出ない）。値は出さない */
  notebook: { urlConfigured: boolean; allowCount: number };
}
type AuthMode = z.infer<typeof AuthModeSchema>;
