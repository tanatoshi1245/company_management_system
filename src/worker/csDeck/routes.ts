import { Hono } from 'hono';
import type { AppEnv } from '../types';
import { requireVerified } from '../auth/middleware';
import { parseJson, parseParam } from '../lib/validate';
import { AppError } from '../lib/errors';
import { logEvent } from '../lib/log';
import { nowIso } from '../d1/db';
import { AuditRepo } from '../d1/auditRepo';
import { CompanyIdSchema, MonthSchema } from '../../shared/schema/common';
import { z } from 'zod';
import { CS_DECK_SCENES, CsDeckInputSchema, type CsDeckSavedResponse } from '../../shared/csDeck/schema';
import { actorOf, assertCompanyExists, clientOf, requireDb } from '../services/writeContext';
import { csDeckEnabled } from './enabled';
import { CsDeckRepo } from './repo';

/**
 * 月次レポート（CS が企業へ出すスライド）の入力の保存と読み出し（docs/月次レポート.md）。
 * スライドの数値は、画面が企業詳細の API（/api/companies/:id）から組み立てる。ここは CS が入力した内容だけを扱う。
 * 企業は URL からだけ受け取り、保存の前にマスタにあるかを確かめる。
 */
export const csDeckRoutes = new Hono<AppEnv>();
const SceneSchema = z.enum(CS_DECK_SCENES);

/** 機能を出していない環境では、入口ごと無いものとして返す */
csDeckRoutes.use('/companies/:id/cs-deck/*', async (c, next) => {
  if (!csDeckEnabled(c.env)) throw new AppError('notFound', 404, 'not found');
  await next();
});

csDeckRoutes.get('/companies/:id/cs-deck/:month/:scene', async (c) => {
  const id = parseParam(c.req.param('id'), CompanyIdSchema);
  const month = parseParam(c.req.param('month'), MonthSchema);
  const scene = parseParam(c.req.param('scene'), SceneSchema);
  // 表がまだ無い D1（マイグレーション前）でも、ページは開けるようにする（保存した入力は無いものとして返す）
  let saved: Awaited<ReturnType<CsDeckRepo['get']>> = null;
  if (c.env.CMS_DB) {
    try {
      saved = await new CsDeckRepo(requireDb(c)).get(id, month, scene);
    } catch (e) {
      // 表が無い・場面の列がまだ無い（0008 の前）D1 でも、ページは開けるようにする
      if (!/no such (table|column)/i.test(e instanceof Error ? e.message : String(e))) throw e;
      logEvent('cs_deck.table_missing', { reqId: c.get('requestId'), companyId: id, month, scene });
    }
  }
  const body: CsDeckSavedResponse = { companyId: id, month, scene, input: saved?.input ?? null, updatedBy: saved?.updatedBy ?? null, updatedAt: saved?.updatedAt ?? null };
  return c.json(body, 200, { 'cache-control': 'private, no-store' });
});

csDeckRoutes.put('/companies/:id/cs-deck/:month/:scene', requireVerified, async (c) => {
  const id = parseParam(c.req.param('id'), CompanyIdSchema);
  const month = parseParam(c.req.param('month'), MonthSchema);
  const scene = parseParam(c.req.param('scene'), SceneSchema);
  const input = await parseJson(c, CsDeckInputSchema);
  const db = requireDb(c);
  const actor = actorOf(c);
  await assertCompanyExists(clientOf(c), id);
  const repo = new CsDeckRepo(db);
  const before = await repo.get(id, month, scene);
  const at = nowIso();
  await db.batch([
    repo.upsertStmt(id, month, scene, input, actor.email, at),
    new AuditRepo(db).insertStmt({ at, actor: actor.email, action: before ? 'update' : 'create', entity: 'cs_decks', entityId: `${id}:${month}:${scene}`, companyId: Number(id), before: before?.input ?? null, after: input, requestId: actor.requestId }),
  ]);
  logEvent('cs_deck.put', { reqId: actor.requestId, actor: actor.email, companyId: id, month, scene, action: before ? 'update' : 'create' });
  const body: CsDeckSavedResponse = { companyId: id, month, scene, input, updatedBy: actor.email, updatedAt: at };
  return c.json(body, before ? 200 : 201);
});
