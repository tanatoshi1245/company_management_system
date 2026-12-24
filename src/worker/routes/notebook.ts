import { Hono } from 'hono';
import type { AppEnv } from '../types';
import { requireVerified } from '../auth/middleware';
import { parseJson, parseParam } from '../lib/validate';
import { logEvent } from '../lib/log';
import { nowIso } from '../d1/db';
import { AuditRepo } from '../d1/auditRepo';
import { NotebookRepo, type NotebookSaved } from '../d1/notebookRepo';
import { CompanyIdSchema } from '../../shared/schema/common';
import { NotebookInputSchema, type NotebookResponse } from '../../shared/schema/notebook';
import { actorOf, assertCompanyExists, clientOf, requireDb } from '../services/writeContext';
import { AppError } from '../lib/errors';
import { defaultNotebookUrl, notebookAllowed } from '../services/notebookAccess';

/**
 * 企業ごとの NotebookLM のノートブックへのリンク（企業詳細の「NotebookLM で開く」）。
 * 扱うのは URL の保存と読み出しだけ。Worker は NotebookLM へ取りに行かない（リンクは利用者のブラウザが別タブで開く）。
 * 企業は URL からだけ受け取り、保存の前にマスタにあるかを確かめる。URL は NotebookLM のノートブックの形だけを受け付ける。
 * **見られる・登録できるのは、変数 NOTEBOOK_ALLOWED_EMAILS に入っている人だけ**（未設定なら誰にも出さない。services/notebookAccess.ts）。
 * それ以外の人には、入口ごと無いものとして返す（404。共通のノートブックの URL も返さない）。
 * 企業に登録が無いときは、共通のノートブック（変数 NOTEBOOK_URL）を defaultUrl として返す。
 */
export const notebookRoutes = new Hono<AppEnv>();

const toBody = (id: string, s: NotebookSaved | null, defaultUrl: string | null, registrable = true): NotebookResponse => ({ companyId: id, url: s?.url ?? null, defaultUrl, registrable, updatedBy: s?.updatedBy ?? null, updatedAt: s?.updatedAt ?? null });

notebookRoutes.use('/companies/:id/notebook', async (c, next) => {
  if (!notebookAllowed(c.env, c.get('identity'))) throw new AppError('notFound', 404, 'not found');
  await next();
});

notebookRoutes.get('/companies/:id/notebook', async (c) => {
  const id = parseParam(c.req.param('id'), CompanyIdSchema);
  let saved: NotebookSaved | null = null;
  // 保存先（D1 の表）が無いあいだは、企業ごとの登録はできない（共通のノートブックを開くだけ）
  let registrable = Boolean(c.env.CMS_DB);
  if (c.env.CMS_DB) {
    try {
      saved = await new NotebookRepo(requireDb(c)).get(id);
    } catch (e) {
      // 表がまだ無い D1（マイグレーション 0009 の前）でも、企業ページは開けるようにする（登録は無いものとして返す）
      if (!/no such table/i.test(e instanceof Error ? e.message : String(e))) throw e;
      registrable = false;
      logEvent('notebook.table_missing', { reqId: c.get('requestId'), companyId: id });
    }
  }
  return c.json(toBody(id, saved, defaultNotebookUrl(c.env), registrable), 200, { 'cache-control': 'private, no-store' });
});

notebookRoutes.put('/companies/:id/notebook', requireVerified, async (c) => {
  const id = parseParam(c.req.param('id'), CompanyIdSchema);
  const input = await parseJson(c, NotebookInputSchema);
  const db = requireDb(c);
  const actor = actorOf(c);
  await assertCompanyExists(clientOf(c), id);
  const repo = new NotebookRepo(db);
  const before = await repo.get(id);
  const at = nowIso();
  await db.batch([
    repo.upsertStmt(id, input.url, actor.email, at),
    new AuditRepo(db).insertStmt({ at, actor: actor.email, action: before ? 'update' : 'create', entity: 'company_notebooks', entityId: id, companyId: Number(id), before: before ? { url: before.url } : null, after: { url: input.url }, requestId: actor.requestId }),
  ]);
  logEvent('notebook.put', { reqId: actor.requestId, actor: actor.email, companyId: id, action: before ? 'update' : 'create' });
  return c.json(toBody(id, { url: input.url, updatedBy: actor.email, updatedAt: at }, defaultNotebookUrl(c.env)), before ? 200 : 201);
});

notebookRoutes.delete('/companies/:id/notebook', requireVerified, async (c) => {
  const id = parseParam(c.req.param('id'), CompanyIdSchema);
  const db = requireDb(c);
  const actor = actorOf(c);
  await assertCompanyExists(clientOf(c), id);
  const repo = new NotebookRepo(db);
  const before = await repo.get(id);
  const at = nowIso();
  // 形の合わない行（get は無いものとして返す）も消せるように、登録の有無にかかわらず DELETE する。監査ログは、消した中身があるときだけ
  const stmts = [repo.deleteStmt(id)];
  if (before) stmts.push(new AuditRepo(db).insertStmt({ at, actor: actor.email, action: 'delete', entity: 'company_notebooks', entityId: id, companyId: Number(id), before: { url: before.url }, after: null, requestId: actor.requestId }));
  await db.batch(stmts);
  logEvent('notebook.delete', { reqId: actor.requestId, actor: actor.email, companyId: id, existed: Boolean(before) });
  return c.json(toBody(id, null, defaultNotebookUrl(c.env)));
});
