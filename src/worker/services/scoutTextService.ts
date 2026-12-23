import { z } from 'zod';
import type { BqClient } from '../bq/client';
import type { Row } from '../bq/parseRows';
import { cacheGet, cacheKey, cachePut } from '../lib/cache';
import { DATA_VERSION } from '../../shared/schema/common';
import { SCOUT_TEXT_MAX_TEMPLATES, SCOUT_TEXT_VERSION, TopValueSchema, type ScoutTextResponse, type ScoutTextSegment, type ScoutTextTemplate, type TopValue } from '../../shared/schema/scoutText';
import { martTtlSec, type RefreshMeta } from './refreshMeta';
import { num, numOrNull } from './boardService';
import { companyMasterByIdQuery } from '../sql/companyDetail';
import { scoutTextCompanyOccQuery, scoutTextSegmentsQuery, scoutTextTemplatesQuery } from '../sql/scoutText';

/** この応答のキャッシュの上限（秒）。マートは週 1 回、日次のマートとは別の時刻に更新されるので、日次の TTL（翌朝まで）より短くする */
export const SCOUT_TEXT_TTL_CAP_SEC = 3600;

/** マートの JSON 列（[{"v":値,"n":通数}]）→ 配列。壊れていれば空 */
export function parseTop(raw: unknown): TopValue[] {
  if (typeof raw !== 'string' || !raw) return [];
  try {
    const r = z.array(TopValueSchema).safeParse(JSON.parse(raw));
    return r.success ? r.data : [];
  } catch {
    return [];
  }
}

const nullableStr = (v: unknown): string | null => (v === null || v === undefined || v === '' ? null : String(v));
/** 文字列の列（NULL は空文字） */
const str = (v: unknown): string => (v === null || v === undefined ? '' : String(v));

function toSegment(r: Row): ScoutTextSegment {
  const ageN = num(r.age_n);
  const [p25, p50, p75] = [numOrNull(r.age_p25), numOrNull(r.age_p50), numOrNull(r.age_p75)];
  return {
    occ: str(r.occ_l),
    sends: num(r.sends),
    replies: num(r.replies),
    autoSends: num(r.auto_sends),
    hires: num(r.hires),
    age: ageN > 0 && p25 !== null && p50 !== null && p75 !== null ? { n: ageN, p25, p50, p75 } : null,
    occMid: parseTop(r.occ_mid_json),
    nationality: parseTop(r.nationality_json),
    residence: parseTop(r.residence_json),
    japanese: parseTop(r.japanese_json),
    english: parseTop(r.english_json),
  };
}

/** 1 社分。企業がマスタに無ければ null（ルートが 404 にする） */
export async function loadScoutText(client: BqClient, companyId: string): Promise<ScoutTextResponse | null> {
  const [master, tpl, seg, occ] = await Promise.all([
    client.run(companyMasterByIdQuery(companyId)),
    client.run(scoutTextTemplatesQuery(companyId, SCOUT_TEXT_MAX_TEMPLATES)),
    client.run(scoutTextSegmentsQuery(companyId, SCOUT_TEXT_MAX_TEMPLATES)),
    client.run(scoutTextCompanyOccQuery(companyId)),
  ]);
  const m = master.rows[0];
  if (!m) return null;
  const segs = new Map<string, ScoutTextSegment[]>();
  for (const r of seg.rows) {
    const k = str(r.template_key);
    const xs = segs.get(k);
    if (xs) xs.push(toSegment(r));
    else segs.set(k, [toSegment(r)]);
  }
  const templates: ScoutTextTemplate[] = tpl.rows.map((r) => {
    const full = str(r.template_key);
    return {
      key: full.slice(0, 8),
      rank: num(r.rank_in_company),
      subject: nullableStr(r.subject),
      body: str(r.body),
      chars: num(r.body_chars),
      sends: num(r.sends),
      replies: num(r.replies),
      autoSends: num(r.auto_sends),
      hires: num(r.hires),
      firstSent: str(r.first_sent_on),
      lastSent: str(r.last_sent_on),
      segments: segs.get(full) ?? [],
    };
  });
  const o0 = occ.rows[0];
  return {
    company: {
      id: companyId,
      name: str(m.company_name),
      industry: nullableStr(m.industry),
      type: str(m.company_type),
      contractPlan: nullableStr(m.contract_plan_unified),
      // 契約期間は企業詳細のヘッダと同じ列（掲載開始日〜掲載終了日）
      contractFrom: nullableStr(m.active_from),
      contractTo: nullableStr(m.active_to),
    },
    window: o0 ? { from: str(o0.window_from), to: str(o0.window_to), refreshedAt: str(o0.refreshed_at) } : null,
    occupations: occ.rows.map((r) => ({ occ: str(r.occ_l), sends: num(r.sends), replies: num(r.replies), sendsWithText: num(r.sends_with_text), benchRate: numOrNull(r.bench_median_rate), benchCompanies: numOrNull(r.bench_companies) })),
    templates,
    templatesTotal: tpl.rows[0] ? num(tpl.rows[0].templates_total) : 0,
  };
}

type CacheOpts = { now?: Date; refresh?: boolean; capSec?: number; ctx?: { waitUntil(p: Promise<unknown>): void } };

/** キャッシュつき（キー = 企業・日次のデータ版数・キャッシュの世代・応答の版数・マートの系統）。無い企業は body = null（キャッシュしない） */
export async function getScoutText(client: BqClient, companyId: string, refresh: RefreshMeta, cacheEpoch: string, opts: CacheOpts = {}): Promise<{ body: ScoutTextResponse | null; hit: boolean }> {
  const now = opts.now ?? new Date();
  const key = await cacheKey('company-scout-text', { id: companyId, dv: refresh.dataVersion, epoch: cacheEpoch, v: DATA_VERSION, sv: SCOUT_TEXT_VERSION, mock: client.mock, mart: client.martEnv });
  if (!opts.refresh) {
    const hit = await cacheGet<ScoutTextResponse>(key);
    if (hit) return { body: hit, hit: true };
  }
  const body = await loadScoutText(client, companyId);
  if (body) await cachePut(key, body, Math.min(martTtlSec(refresh, now, opts.capSec), SCOUT_TEXT_TTL_CAP_SEC), opts.ctx);
  return { body, hit: false };
}
