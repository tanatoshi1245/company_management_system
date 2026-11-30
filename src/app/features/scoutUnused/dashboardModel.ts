import type { ScoutUnusedStatRow } from '../../../shared/schema/scoutUnused';
import { PIE_COLORS, PIE_OTHER_COLOR, contractPlanKey, reasonNo } from '../../../shared/labels';

/** ダッシュボードの絞り込み。reps / plans / types の空 = すべて */
export interface DashFilters {
  from: string;
  to: string;
  /** CS 担当（repKey の配列） */
  reps: string[];
  /** 契約体系（契約プランのキー） */
  plans: string[];
  /** 企業種別（typeKey の配列。今日の企業種別。契約企業マスタに無い企業は 不明） */
  types?: string[];
}

/** 企業種別のキー（マスタに無い企業 = 不明） */
export const typeKey = (r: Pick<ScoutUnusedStatRow, 'type'>): string => r.type ?? '不明';

/** 期間のクイック選択: 直近 n か月（データのある月の末尾から）。n = 0 は全期間 */
export function dashPreset(all: string[], n: number): { from: string; to: string } {
  const to = all[all.length - 1];
  return { from: n > 0 ? all[Math.max(0, all.length - n)] : all[0], to };
}

export const NO_REP_KEY = '(未設定)';
export const repKey = (r: Pick<ScoutUnusedStatRow, 'rep'>): string => r.rep ?? NO_REP_KEY;
/** 折れ線・円に出す理由の数（これより下は「その他」） */
export const TOP_REASONS = 5;
export const OTHER_KEY = '__other__';

/**
 * 理由の色。理由の番号（1〜8）ごとに固定（順位では決めない。絞り込みで順位が変わっても同じ理由は同じ色）。
 * 識別色は円グラフと同じ検証済みの 8 色（PIE_COLORS）。番号の無い理由と「その他」はグレー
 */
export function reasonColor(reason: string): string {
  const no = Number(reasonNo(reason));
  return no >= 1 && no <= PIE_COLORS.length ? (PIE_COLORS[no - 1] as string) : PIE_OTHER_COLOR;
}

/** 期間・CS 担当・契約体系・企業種別で絞る（except の項目は絞らない。選択肢の件数を他のフィルタと連動させるため） */
export function filterStats(rows: ScoutUnusedStatRow[], f: DashFilters, except?: 'reps' | 'plans' | 'types'): ScoutUnusedStatRow[] {
  const types = f.types ?? [];
  return rows.filter(
    (r) =>
      r.month >= f.from &&
      r.month <= f.to &&
      (except === 'reps' || !f.reps.length || f.reps.includes(repKey(r))) &&
      (except === 'plans' || !f.plans.length || f.plans.includes(contractPlanKey(r.plan))) &&
      (except === 'types' || !types.length || types.includes(typeKey(r))),
  );
}

export interface ReasonSeries {
  /** 理由の全文（「その他」は OTHER_KEY） */
  key: string;
  color: string;
  /** months と同じ長さ */
  values: number[];
  total: number;
}

export interface Dashboard {
  months: string[];
  /** 理由が登録された件数（企業 × 月） */
  total: number;
  /** 理由の記入が無い件数 */
  blank: number;
  /** 理由ごとの件数（多い順。同数は理由の番号順） */
  reasons: { reason: string; n: number; share: number }[];
  /** 上位 TOP_REASONS の理由 + その他（その他は 0 件なら無い） */
  series: ReasonSeries[];
  /** 対象月ごとの登録数 */
  byMonth: { month: string; n: number }[];
  /** CS 担当ごとの登録数（多い順） */
  byRep: { key: string; rep: string | null; n: number }[];
}

/** 絞り込み済みの行 → ダッシュボードの各系列。months は期間に入る月（古い順。登録の無い月も 0 で残す） */
export function buildDashboard(rows: ScoutUnusedStatRow[], months: string[]): Dashboard {
  const idx = new Map(months.map((m, i) => [m, i]));
  const withReason = rows.filter((r) => r.reason !== null && idx.has(r.month));
  const blank = rows.filter((r) => r.reason === null && idx.has(r.month)).reduce((a, r) => a + r.n, 0);
  const total = withReason.reduce((a, r) => a + r.n, 0);
  const byReason = new Map<string, number[]>();
  for (const r of withReason) {
    const v = byReason.get(r.reason as string) ?? months.map(() => 0);
    v[idx.get(r.month) as number] += r.n;
    byReason.set(r.reason as string, v);
  }
  const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
  const ranked = Array.from(byReason, ([reason, values]) => ({ reason, values, n: sum(values) })).sort((a, b) => b.n - a.n || a.reason.localeCompare(b.reason, 'ja'));
  const top = ranked.slice(0, TOP_REASONS);
  const rest = ranked.slice(TOP_REASONS);
  const series: ReasonSeries[] = top.map((r) => ({ key: r.reason, color: reasonColor(r.reason), values: r.values, total: r.n }));
  if (rest.length) {
    const values = months.map((_, i) => rest.reduce((a, r) => a + r.values[i], 0));
    series.push({ key: OTHER_KEY, color: PIE_OTHER_COLOR, values, total: sum(values) });
  }
  const byMonth = months.map((month, i) => ({ month, n: ranked.reduce((a, r) => a + r.values[i], 0) }));
  const reps = new Map<string, { key: string; rep: string | null; n: number }>();
  for (const r of withReason) {
    const k = repKey(r);
    const cur = reps.get(k) ?? { key: k, rep: r.rep, n: 0 };
    cur.n += r.n;
    reps.set(k, cur);
  }
  const byRep = Array.from(reps.values()).sort((a, b) => (a.rep === null ? 1 : b.rep === null ? -1 : b.n - a.n || a.key.localeCompare(b.key, 'ja')));
  return { months, total, blank, reasons: ranked.map((r) => ({ reason: r.reason, n: r.n, share: total ? r.n / total : 0 })), series, byMonth, byRep };
}
