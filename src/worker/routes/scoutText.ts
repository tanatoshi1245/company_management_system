import { Hono } from 'hono';
import { z } from 'zod';
import type { AppEnv } from '../types';
import { intVar } from '../env';
import { makeClient } from '../services/clients';
import { getRefreshMeta } from '../services/refreshMeta';
import { getScoutText } from '../services/scoutTextService';
import { parseParam, parseQuery } from '../lib/validate';
import { AppError } from '../lib/errors';
import { CompanyIdSchema } from '../../shared/schema/common';
import { asD1 } from '../d1/db';
import { AppMetaRepo } from '../d1/appMetaRepo';
import { requireNotebook } from '../services/notebookAccess';

export const scoutTextRoutes = new Hono<AppEnv>();

const QuerySchema = z.object({ refresh: z.enum(['0', '1']).optional() });

/**
 * NotebookLM 用のスカウト文面データ（1 社分）。直近 1 年の新規スカウトの文面（マスク済み・同じ文面 3 通以上）と実績、受信者の属性の構成、職種の中央値。
 * 読むだけ（書き込みなし）。企業 ID は URL パスからだけ受け取り、マスタに無ければ 404。会員 ID・氏名は返さない（マートに持っていない）。
 * 表 cms_scout_text_templates / cms_scout_text_segments / cms_scout_text_company_occ（+ 企業の情報は cms_company_master）
 * **見られるのは、変数 NOTEBOOK_ALLOWED_EMAILS に入っている人だけ**（未設定なら誰にも出さない。それ以外の人には 404。services/notebookAccess.ts）
 */
scoutTextRoutes.use('/companies/:id/scout-text', requireNotebook);
scoutTextRoutes.get('/companies/:id/scout-text', async (c) => {
  const id = parseParam(c.req.param('id'), CompanyIdSchema);
  const q = parseQuery(c, QuerySchema);
  const now = new Date();
  const client = makeClient(c.env);
  const refresh = await getRefreshMeta(client, now, c.executionCtx, q.refresh === '1');
  const db = c.env.CMS_DB ? asD1(c.env.CMS_DB) : null;
  const epoch = db ? await new AppMetaRepo(db).cacheEpoch().catch(() => '1') : '1';
  const res = await getScoutText(client, id, refresh, epoch, { now, refresh: q.refresh === '1', capSec: intVar(c.env.CACHE_TTL_SEC, 0), ctx: c.executionCtx });
  if (!res.body) throw new AppError('notFound', 404, '企業が見つかりません');
  return c.json(res.body, 200, { 'x-cache': res.hit ? 'HIT' : 'MISS', 'cache-control': 'private, no-store' });
});
