import { Hono } from 'hono';
import type { AppEnv, Ctx } from '../types';
import { asD1, type D1Like } from '../d1/db';
import { AuditRepo } from '../d1/auditRepo';
import { logEvent } from '../lib/log';
import { makeClient } from '../services/clients';
import { AI_RESULT_MAX_BYTES, AiFailureSchema, AiJobIdSchema } from '../../shared/ai/common';
import { AiJobsRepo, type AiJobRow } from './repo';
import { tokenMatches } from './token';
import { AI_DISABLED_MESSAGE, aiEnabled } from './enabled';
import { AI_SESSION_ACTOR, companyBrief, jsonBytes } from './service';
import { ScoutRepo } from './scout/repo';
import { summaryOf } from './scout/service';
import { finishScoutSession, parseSessionStored, SESSION_ENGINE_LABEL, sessionContextBody } from './scout/session';

/**
 * セッションが使う入口（/hook/ai の下。docs/AI機能.md「セッションで作る方式」）。Google ログインの外にあり、代わりにジョブごとの合言葉を確かめる。
 *   - 合言葉は Authorization: Bearer。D1 のハッシュと定数時間で比べ、期限と状態（running だけ）を確かめる
 *   - 違うときは一律 401（理由を返さない = ジョブの有無・状態を外から確かめられない）
 *   - 合言葉で読めるのは、そのジョブ 1 件の内容だけ。企業名は返さない
 *   - AI 機能が停止中（AI_ENABLED ≠ "1"）は、ここも 503
 * いま受け付けるのは ② スカウト（kind = scout）だけ。
 */
export const aiHookRoutes = new Hono<AppEnv>();

const NO_STORE = { 'cache-control': 'private, no-store' } as const;
const unauthorized = (c: Ctx) => c.json({ error: 'unauthorized', code: 'unauthorized' }, 401, NO_STORE);

aiHookRoutes.use('*', async (c, next) => {
  if (!aiEnabled(c.env)) return c.json({ error: AI_DISABLED_MESSAGE, code: 'aiDisabled' }, 503, NO_STORE);
  const t0 = Date.now();
  await next();
  // 誰が（ai-session）・どのジョブ・結果を 1 行で残す。合言葉・本文は出さない
  const m = /\/jobs\/([a-z0-9]{16,40})\/(context|result)$/.exec(new URL(c.req.url).pathname);
  logEvent('ai.hook', { reqId: c.get('requestId'), actor: AI_SESSION_ACTOR, method: c.req.method, jobId: m?.[1] ?? null, what: m?.[2] ?? null, status: c.res.status, ms: Date.now() - t0 });
});

/** 合言葉を確かめて、ジョブを返す。合わなければ null（呼ぶ側は一律 401） */
async function authorize(c: Ctx): Promise<{ db: D1Like; row: AiJobRow } | null> {
  const id = AiJobIdSchema.safeParse(c.req.param('jobId'));
  const presented = /^Bearer\s+([0-9a-f]{64})$/.exec(c.req.header('authorization') ?? '')?.[1] ?? '';
  if (!c.env.CMS_DB) return null;
  const db = asD1(c.env.CMS_DB);
  const row = id.success ? await new AiJobsRepo(db).getWithContext(id.data) : null;
  // ジョブが無いときも同じ比較をする（有無で時間が変わらないように）
  const ok = await tokenMatches(presented, row?.token_hash ?? null);
  if (!row || !ok || row.kind !== 'scout' || row.status !== 'running' || !row.token_expires_at || row.token_expires_at <= new Date().toISOString()) return null;
  return { db, row };
}

/** セッションが受け取る内容: 依頼の条件・求人の内容・分析対象（数値と上位の文面）・3 つのモデルの作り方。企業名は入っていない */
aiHookRoutes.get('/jobs/:jobId/context', async (c) => {
  const auth = await authorize(c);
  if (!auth) return unauthorized(c);
  const stored = parseSessionStored(auth.row.context_json);
  if (!stored) return c.json({ error: 'この依頼の内容を読めません', code: 'gone' }, 410, NO_STORE);
  return c.json(sessionContextBody(auth.row.id, stored), 200, NO_STORE);
});

/**
 * セッションが結果（または失敗）を返す。受け取ったら合言葉は失効（2 度は受け取らない）。
 * 形が違う・連絡先などが入っているときは 400 と、どこが違うか（直して送り直せるよう、合言葉は残す）
 */
aiHookRoutes.post('/jobs/:jobId/result', async (c) => {
  const auth = await authorize(c);
  if (!auth) return unauthorized(c);
  const { db, row } = auth;
  const tooLarge = () => c.json({ error: `結果が大きすぎます（${Math.floor(AI_RESULT_MAX_BYTES / 1024)}KB まで）`, code: 'tooLarge' }, 413, NO_STORE);
  if (Number(c.req.header('content-length') ?? 0) > AI_RESULT_MAX_BYTES) return tooLarge();
  const text = await c.req.text();
  if (jsonBytes(text) > AI_RESULT_MAX_BYTES) return tooLarge();
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return c.json({ error: 'JSON 本文が必要です', code: 'badRequest' }, 400, NO_STORE);
  }
  const now = new Date();
  const at = now.toISOString();
  const jobs = new AiJobsRepo(db);
  const audit = new AuditRepo(db);
  const failure = AiFailureSchema.safeParse(raw);
  if (failure.success) {
    await db.batch([jobs.failStmt(row.id, failure.data.error, at), audit.insertStmt({ at, actor: AI_SESSION_ACTOR, action: 'update', entity: 'ai_jobs', entityId: row.id, companyId: row.company_id, before: { status: 'running' }, after: { status: 'failed' }, requestId: c.get('requestId') })]);
    return c.json({ ok: true, status: 'failed' }, 200, NO_STORE);
  }
  const stored = parseSessionStored(row.context_json);
  if (!stored) return c.json({ error: 'この依頼の内容を読めません', code: 'gone' }, 410, NO_STORE);
  // 企業名は、出力の後始末（{{企業名}} への置き換え）にだけ使う。セッションへは返さない
  const brief = await companyBrief(makeClient(c.env), String(row.company_id), c.executionCtx);
  const done = finishScoutSession({ jobId: row.id, stored, raw, companyNames: [brief?.name, brief?.internalName], summaryOf, elapsedMs: now.getTime() - new Date(row.created_at).getTime() });
  if (!done.ok) return c.json({ error: '結果の形が違います。details を見て直し、送り直してください（ai/scout/guide.md）', code: 'badRequest', details: done.details }, 400, NO_STORE);
  const scout = new ScoutRepo(db);
  await db.batch([
    jobs.completeStmt(row.id, JSON.stringify(done.result), done.result.summary, at),
    ...done.drafts.map((d) => scout.insertDraftStmt({ draft_id: d.draftId, job_id: row.id, companyId: String(row.company_id), model_id: d.modelId, model_version: d.modelVersion, engine: SESSION_ENGINE_LABEL, subject: d.subject, body: d.body, tokens: 0, at })),
    audit.insertStmt({ at, actor: AI_SESSION_ACTOR, action: 'update', entity: 'ai_jobs', entityId: row.id, companyId: row.company_id, before: { status: 'running' }, after: { status: 'done', engine: 'session', drafts: done.drafts.map((x) => `${x.modelId}:v${x.modelVersion}`) }, requestId: c.get('requestId') }),
  ]);
  return c.json({ ok: true, status: 'done', drafts: done.drafts.length }, 200, NO_STORE);
});

/** ほかのパスは何も返さない */
aiHookRoutes.all('*', (c) => c.json({ error: 'not found', code: 'notFound' }, 404, NO_STORE));
