import { Hono } from 'hono';
import { z } from 'zod';
import type { AppEnv } from '../types';
import { intVar } from '../env';
import { makeClient } from '../services/clients';
import { getRefreshMeta } from '../services/refreshMeta';
import { getScoutText } from '../services/scoutTextService';
import { ACCOUNT_TYPES } from '../services/companyService';
import { parseParam, parseQuery } from '../lib/validate';
import { AppError } from '../lib/errors';
import { CompanyIdSchema, YmdSchema } from '../../shared/schema/common';
import { asD1 } from '../d1/db';
import { AppMetaRepo } from '../d1/appMetaRepo';
import { requireNotebook } from '../services/notebookAccess';

export const scoutTextRoutes = new Hono<AppEnv>();

const QuerySchema = z.object({ from: YmdSchema.optional(), to: YmdSchema.optional(), account: z.enum(ACCOUNT_TYPES).optional(), refresh: z.enum(['0', '1']).optional() });

/**
 * NotebookLM 用のスカウト文面データ（1 社分）。期間（送信日 from〜to。企業詳細で選んでいる期間）に 1 通以上送った新規スカウトの文面（マスク済み・直近 1 年で同じ文面 3 通以上）と、
 * その期間の送信・興味あり返信、送り先の職種、職種の中央値。from / to を省くと、マートが持っている期間すべて（直近 1 年）。
 * account（直接 / 紹介 / 派遣。企業詳細のアカウントの切替）を付けると、そのアカウント種別のプロファイルが送った分だけ。
 * 期間がマートの期間の外にかかっていてもエラーにしない（ある分だけ返す。応答の window = マートの期間、period = 指定した期間 を画面が見比べて断りを出す）。
 * 読むだけ（書き込みなし）。企業 ID は URL パスからだけ受け取り、マスタに無ければ 404。会員 ID・氏名は返さない（マートに持っていない）。
 * 表 cms_scout_text_templates / cms_scout_text_daily / cms_scout_text_company_occ（+ 企業の情報は cms_company_master）
 * **見られるのは、変数 NOTEBOOK_ALLOWED_EMAILS に入っている人だけ**（未設定なら誰にも出さない。それ以外の人には 404。services/notebookAccess.ts）
 */
scoutTextRoutes.use('/companies/:id/scout-text', requireNotebook);
scoutTextRoutes.get('/companies/:id/scout-text', async (c) => {
  const id = parseParam(c.req.param('id'), CompanyIdSchema);
  const q = parseQuery(c, QuerySchema);
  if ((q.from === undefined) !== (q.to === undefined)) throw new AppError('badRequest', 400, '期間は開始日と終了日の両方を指定してください', [{ path: q.from === undefined ? 'from' : 'to', message: '未指定' }]);
  if (q.from !== undefined && q.to !== undefined && q.from > q.to) throw new AppError('badRequest', 400, '開始日は終了日以前にしてください', [{ path: 'from', message: `${q.from} > ${q.to}` }]);
  const period = q.from !== undefined && q.to !== undefined ? { from: q.from, to: q.to } : null;
  const now = new Date();
  const client = makeClient(c.env);
  const refresh = await getRefreshMeta(client, now, c.executionCtx, q.refresh === '1');
  const db = c.env.CMS_DB ? asD1(c.env.CMS_DB) : null;
  const epoch = db ? await new AppMetaRepo(db).cacheEpoch().catch(() => '1') : '1';
  const res = await getScoutText(client, id, { period, account: q.account ?? null }, refresh, epoch, { now, refresh: q.refresh === '1', capSec: intVar(c.env.CACHE_TTL_SEC, 0), ctx: c.executionCtx });
  if (!res.body) throw new AppError('notFound', 404, '企業が見つかりません');
  return c.json(res.body, 200, { 'x-cache': res.hit ? 'HIT' : 'MISS', 'cache-control': 'private, no-store' });
});
