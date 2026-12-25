import { z } from 'zod';
import type { BqClient } from '../bq/client';
import { cacheGet, cacheKey, cachePut } from '../lib/cache';
import { DATA_VERSION } from '../../shared/schema/common';
import { SCOUT_TEXT_MAX_TEMPLATES, SCOUT_TEXT_VERSION, type ScoutTextResponse, type ScoutTextSegment, type ScoutTextTemplate } from '../../shared/schema/scoutText';
import { martTtlSec, type RefreshMeta } from './refreshMeta';
import { num, numOrNull } from './boardService';
import { companyMasterByIdQuery } from '../sql/companyDetail';
import { SCOUT_TEXT_ALL_FROM, SCOUT_TEXT_ALL_TO, scoutTextCompanyOccQuery, scoutTextTemplatesQuery } from '../sql/scoutText';

/** この応答のキャッシュの上限（秒）。マートは週 1 回、日次のマートとは別の時刻に更新されるので、日次の TTL（翌朝まで）より短くする */
export const SCOUT_TEXT_TTL_CAP_SEC = 3600;

/** 絞り込む期間（送信日。YYYY-MM-DD）。null = マートが持っている期間すべて */
export type ScoutTextPeriod = { from: string; to: string } | null;
/** 絞り込み: 期間と、アカウント種別（直接 / 紹介 / 派遣。null = 企業全体） */
export interface ScoutTextFilter {
  period: ScoutTextPeriod;
  account: string | null;
}
const NO_FILTER: ScoutTextFilter = { period: null, account: null };

/** BigQuery の TO_JSON_STRING は INT64 を数値で返すが、大きい値は文字列になりうるので両方受ける */
const OccRowSchema = z.object({ occ: z.string(), sends: z.coerce.number(), replies: z.coerce.number() });

/** マートの照会が返す職種ごとの内訳（[{"occ","sends","replies"}] の JSON）→ 配列。壊れていれば空 */
export function parseOccJson(raw: unknown): ScoutTextSegment[] {
  if (typeof raw !== 'string' || !raw) return [];
  try {
    const r = z.array(OccRowSchema).safeParse(JSON.parse(raw));
    return r.success ? r.data : [];
  } catch {
    return [];
  }
}

const nullableStr = (v: unknown): string | null => (v === null || v === undefined || v === '' ? null : String(v));
/** 文字列の列（NULL は空文字） */
const str = (v: unknown): string => (v === null || v === undefined ? '' : String(v));

/** 1 社分（期間に送った文面だけ。一覧の実績は期間の数字、year は直近 1 年の数字）。企業がマスタに無ければ null（ルートが 404 にする） */
export async function loadScoutText(client: BqClient, companyId: string, filter: ScoutTextFilter = NO_FILTER): Promise<ScoutTextResponse | null> {
  const { period, account } = filter;
  const [master, tpl, occ] = await Promise.all([
    client.run(companyMasterByIdQuery(companyId)),
    client.run(scoutTextTemplatesQuery(companyId, period?.from ?? SCOUT_TEXT_ALL_FROM, period?.to ?? SCOUT_TEXT_ALL_TO, account, SCOUT_TEXT_MAX_TEMPLATES)),
    client.run(scoutTextCompanyOccQuery(companyId)),
  ]);
  const m = master.rows[0];
  if (!m) return null;
  const templates: ScoutTextTemplate[] = tpl.rows.map((r) => ({
    key: str(r.template_key).slice(0, 8),
    rank: num(r.rank_in_period),
    subject: nullableStr(r.subject),
    body: str(r.body),
    sends: num(r.sends),
    replies: num(r.replies),
    segments: parseOccJson(r.occ_json),
    year: { sends: num(r.year_sends), replies: num(r.year_replies), segments: parseOccJson(r.year_occ_json) },
  }));
  const o0 = occ.rows[0];
  return {
    company: { id: companyId, industry: nullableStr(m.industry) },
    window: o0 ? { from: str(o0.window_from), to: str(o0.window_to), refreshedAt: str(o0.refreshed_at) } : null,
    period,
    account,
    occupations: occ.rows.map((r) => ({ occ: str(r.occ_l), benchRate: numOrNull(r.bench_median_rate) })),
    templates,
    templatesTotal: tpl.rows[0] ? num(tpl.rows[0].templates_total) : 0,
  };
}

type CacheOpts = { now?: Date; refresh?: boolean; capSec?: number; ctx?: { waitUntil(p: Promise<unknown>): void } };

/** キャッシュつき（キー = 企業・期間・アカウント種別・日次のデータ版数・キャッシュの世代・応答の版数・マートの系統）。無い企業は body = null（キャッシュしない） */
export async function getScoutText(client: BqClient, companyId: string, filter: ScoutTextFilter, refresh: RefreshMeta, cacheEpoch: string, opts: CacheOpts = {}): Promise<{ body: ScoutTextResponse | null; hit: boolean }> {
  const now = opts.now ?? new Date();
  const key = await cacheKey('company-scout-text', { id: companyId, from: filter.period?.from ?? '', to: filter.period?.to ?? '', account: filter.account ?? '', dv: refresh.dataVersion, epoch: cacheEpoch, v: DATA_VERSION, sv: SCOUT_TEXT_VERSION, mock: client.mock, mart: client.martEnv });
  if (!opts.refresh) {
    const hit = await cacheGet<ScoutTextResponse>(key);
    if (hit) return { body: hit, hit: true };
  }
  const body = await loadScoutText(client, companyId, filter);
  if (body) await cachePut(key, body, Math.min(martTtlSec(refresh, now, opts.capSec), SCOUT_TEXT_TTL_CAP_SEC), opts.ctx);
  return { body, hit: false };
}
