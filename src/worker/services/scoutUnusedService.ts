import type { BqClient } from '../bq/client';
import type { D1Like } from '../d1/db';
import { nowIso } from '../d1/db';
import { ScoutUnusedRepo, type ScoutUnusedRow } from '../d1/scoutUnusedRepo';
import { companyOwnersQuery, scoutUnusedMergeQuery, scoutUnusedStatsQuery } from '../sql/scoutUnused';
import type { ScoutUnusedStatRow, ScoutUnusedStatsResponse } from '../../shared/schema/scoutUnused';
import type { Row } from '../bq/parseRows';
import type { ScoutUnusedRow as DetailRow } from '../../shared/schema/company';
import { parseScoutUnused } from './companyService';

/** D1 の 1 行を BigQuery（scout_unused_companies_monthly の match_method = 'app' の行）に写す。成功で bq_synced_at、失敗で bq_error。モック・テスト環境は書かずに成功扱い */
export async function syncOne(client: BqClient, db: D1Like, row: ScoutUnusedRow, display: { salesRep: string | null; companyName: string | null }): Promise<{ synced: boolean; error: string | null }> {
  const repo = new ScoutUnusedRepo(db);
  try {
    // モックとテスト環境（MART_ENV=staging）は BigQuery に書かない（本番の表を汚さない）。D1 には保存済みなので反映済みとして扱う
    if (!client.skipWrites) {
      await client.run(scoutUnusedMergeQuery({ companyId: String(row.company_id), month: row.target_month, reason: row.reason, remarks: row.remarks, salesRep: display.salesRep, companyName: display.companyName, updatedBy: row.updated_by, deleted: row.deleted_at !== null }));
    }
    await repo.markSynced(String(row.company_id), row.target_month, nowIso());
    return { synced: true, error: null };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await repo.markError(String(row.company_id), row.target_month, msg);
    return { synced: false, error: msg };
  }
}

/** 企業ページ用: マートの記録（シート + アプリ、翌朝更新）に D1 の最新を重ねる。同じ月は D1（アプリ）が勝つ */
export function overlayScoutUnused(martJson: unknown, d1Rows: ScoutUnusedRow[]): DetailRow[] {
  const mart = parseScoutUnused(martJson);
  const app = new Map(d1Rows.filter((r) => r.deleted_at === null).map((r) => [r.target_month, r]));
  const deleted = new Set(d1Rows.filter((r) => r.deleted_at !== null).map((r) => r.target_month));
  const out: DetailRow[] = [];
  const seen = new Set<string>();
  for (const [month, r] of app) {
    out.push({ month, reason: r.reason, remarks: r.remarks, source: 'app' });
    seen.add(month);
  }
  for (const m of mart) {
    if (seen.has(m.month)) continue;
    // アプリで削除した月は、マートに残っている古いアプリの行を出さない（シートの行は残す）
    if (m.source === 'app' && deleted.has(m.month)) continue;
    out.push(m);
    seen.add(m.month);
  }
  return out.sort((a, b) => b.month.localeCompare(a.month));
}

interface StatEntity {
  month: string;
  reason: string | null;
  rep: string | null;
  type: string | null;
  plan: string | null;
  source: 'sheet' | 'app';
}

const strOrNull = (v: unknown): string | null => (v === null || v === undefined || String(v).trim() === '' ? null : String(v));

/**
 * ダッシュボード用の集計。マート（対象月 × 企業 = 1 行。翌朝更新）に D1 の最新の登録を重ねてから、月 × 理由 × CS 担当 × 企業種別 × 契約プラン で数える。
 * D1 の登録は同じ企業・月のマートの行を置き換える（マートに無ければ足す）。D1 で削除した月は、マートに残っているアプリの行を外す（シートの行は残す）
 */
export function buildScoutUnusedStats(martRows: Row[], owners: Row[], d1Rows: ScoutUnusedRow[]): ScoutUnusedStatsResponse {
  const ents = new Map<string, StatEntity>();
  const keyOf = (month: string, entity: string) => `${month}|${entity}`;
  for (const r of martRows) {
    const month = String(r.month_ym);
    ents.set(keyOf(month, String(r.entity_key)), { month, reason: strOrNull(r.unused_reason), rep: strOrNull(r.sales_rep), type: strOrNull(r.company_type), plan: strOrNull(r.contract_plan_unified), source: r.source === 'app' ? 'app' : 'sheet' });
  }
  const ownerById = new Map(owners.map((o) => [String(o.company_id), o]));
  for (const d of d1Rows) {
    const k = keyOf(d.target_month, String(d.company_id));
    const cur = ents.get(k);
    if (d.deleted_at !== null) {
      if (cur?.source === 'app') ents.delete(k);
      continue;
    }
    const o = ownerById.get(String(d.company_id));
    ents.set(k, { month: d.target_month, reason: strOrNull(d.reason), rep: cur?.rep ?? strOrNull(o?.cs_owner_name_default), type: cur?.type ?? strOrNull(o?.company_type), plan: cur?.plan ?? strOrNull(o?.contract_plan_unified), source: 'app' });
  }
  const agg = new Map<string, ScoutUnusedStatRow>();
  for (const e of ents.values()) {
    const k = JSON.stringify([e.month, e.reason, e.rep, e.type, e.plan, e.source]);
    const cur = agg.get(k);
    if (cur) cur.n += 1;
    else agg.set(k, { ...e, n: 1 });
  }
  const rows = Array.from(agg.values()).sort((a, b) => a.month.localeCompare(b.month) || (a.reason ?? '~').localeCompare(b.reason ?? '~', 'ja') || (a.rep ?? '~').localeCompare(b.rep ?? '~', 'ja'));
  return { months: Array.from(new Set(rows.map((r) => r.month))).sort(), rows };
}

export async function loadScoutUnusedStats(client: BqClient, db: D1Like | null): Promise<ScoutUnusedStatsResponse> {
  const [mart, owners, d1] = await Promise.all([client.run(scoutUnusedStatsQuery()), client.run(companyOwnersQuery()), db ? new ScoutUnusedRepo(db).all() : Promise.resolve([])]);
  return buildScoutUnusedStats(mart.rows, owners.rows, d1);
}
