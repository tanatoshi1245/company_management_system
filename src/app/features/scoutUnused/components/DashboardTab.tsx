import { useMemo, useState } from 'react';
import { ScoutUnusedStatsResponseSchema } from '../../../../shared/schema/scoutUnused';
import { COMPANY_TYPES, CONTRACT_PLANS, RARE_CONTRACT_PLANS, contractPlanKey, surname } from '../../../../shared/labels';
import { companyTypeLabel, contractPlanLabel, reasonLabel, reasonShortLabel } from '../../../../shared/i18n/labels';
import { fmtMonthJa, fmtMonthShort } from '../../../../shared/calendar/periods';
import { useResource } from '../../../lib/useResource';
import { Skeleton } from '../../../components/ui/Skeleton';
import { Notice } from '../../../components/ui/Notice';
import { FilterChip, FilterGroup, FilterPanel } from '../../../components/ui/FilterPanel';
import { Help } from '../../../components/ui/Help';
import { Segmented } from '../../../components/ui/Segmented';
import { DualLineChart } from '../../../components/charts/DualLineChart';
import { PieChart } from '../../../components/charts/PieChart';
import { ColumnChart, HBarList } from '../../../components/charts/BarChart';
import { MultiPick } from '../../home/components/BoardFilterBar';
import { fmtInt, fmtNum, fmtRate } from '../../../lib/format';
import { tc } from '../../../i18n/common';
import { t as tScout } from '../locale';
import { NO_REP_KEY, OTHER_KEY, TOP_REASONS, buildDashboard, dashPreset, filterStats, repKey, typeKey, type DashFilters } from '../dashboardModel';

export interface DashboardUrl {
  dfrom: string;
  dto: string;
  drep: string;
  dplan: string;
  dtype: string;
  dby: '' | 'rep';
}

/** 既定の期間: データのある直近 12 か月 */
export const DEFAULT_DASH_MONTHS = 12;
/** 期間のクイック選択（直近 n か月。0 = 全期間） */
const DASH_PRESETS = [3, 6, 12, 0];

/**
 * ダッシュボードタブ: スカウト未利用の理由の集計（2024-05 以降）。
 * 理由の月別推移（折れ線。上位 5 + その他）/ 理由ごとの構成比（円。上位 5 + その他）/ 登録数（棒。月別 ⇄ CS 担当別）。
 * 絞り込みパネル（期間（前へ / 次へ・クイック選択）・CS 担当・契約体系・企業種別。下段に表示中の条件の要約・選択中の条件（✕ で外す）・リセット）は
 * ブラウザ側で再計算する（取得は 1 回）。理由の色は理由ごとに固定
 */
export function DashboardTab({ url, setUrl }: { url: DashboardUrl; setUrl: (patch: Partial<DashboardUrl>) => void }) {
  const t = tScout().dash;
  const c0 = tc();
  const stats = useResource('/api/scout-unused/stats', ScoutUnusedStatsResponseSchema, { ttlMs: 60_000 });
  const [trendTable, setTrendTable] = useState(false);
  const all = stats.data?.months ?? [];
  const split = (v: string) => (v ? v.split(',').filter(Boolean) : []);
  const filters: DashFilters | null = useMemo(() => {
    if (!all.length) return null;
    const to = all.includes(url.dto) ? url.dto : all[all.length - 1];
    const defFrom = all[Math.max(0, all.indexOf(to) - (DEFAULT_DASH_MONTHS - 1))];
    let from = all.includes(url.dfrom) ? url.dfrom : defFrom;
    if (from > to) from = to;
    return { from, to, reps: split(url.drep), plans: split(url.dplan), types: split(url.dtype) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [all, url.dfrom, url.dto, url.drep, url.dplan, url.dtype]);
  const months = useMemo(() => (filters ? all.filter((m) => m >= filters.from && m <= filters.to) : []), [all, filters]);
  const dash = useMemo(() => (stats.data && filters ? buildDashboard(filterStats(stats.data.rows, filters), months) : null), [stats.data, filters, months]);
  /** CS 担当の選択肢（他のフィルタを通った行。理由のある登録の多い順。選択中は 0 件でも残す） */
  const reps = useMemo(() => {
    if (!stats.data || !filters) return [];
    const m = new Map<string, { key: string; label: string; title: string; count: number }>();
    for (const r of filterStats(stats.data.rows, filters, 'reps')) {
      if (r.reason === null) continue;
      const k = repKey(r);
      const cur = m.get(k) ?? { key: k, label: r.rep ? (surname(r.rep) ?? r.rep) : t.repNotSet, title: r.rep ?? t.repNotSet, count: 0 };
      cur.count += r.n;
      m.set(k, cur);
    }
    for (const k of filters.reps) if (!m.has(k)) m.set(k, { key: k, label: k === NO_REP_KEY ? t.repNotSet : (surname(k) ?? k), title: k, count: 0 });
    return Array.from(m.values()).sort((a, b) => (a.key === NO_REP_KEY ? 1 : b.key === NO_REP_KEY ? -1 : b.count - a.count || a.label.localeCompare(b.label, 'ja')));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stats.data, filters]);
  /** 契約体系の選択肢（今日の契約プラン。契約企業マスタに無い企業は 不明） */
  const plans = useMemo(() => {
    if (!stats.data || !filters) return [];
    const m = new Map<string, number>();
    for (const r of filterStats(stats.data.rows, filters, 'plans')) if (r.reason !== null) m.set(contractPlanKey(r.plan), (m.get(contractPlanKey(r.plan)) ?? 0) + r.n);
    return CONTRACT_PLANS.filter((k) => k !== 'success' && (!RARE_CONTRACT_PLANS.has(k) || m.get(k) || filters.plans.includes(k))).map((k) => ({ key: k as string, label: contractPlanLabel(k), count: m.get(k) ?? 0 }));
  }, [stats.data, filters]);
  /** 企業種別の選択肢（今日の企業種別。登録のある種別と選択中の種別だけ） */
  const types = useMemo(() => {
    if (!stats.data || !filters) return [];
    const m = new Map<string, number>();
    for (const r of filterStats(stats.data.rows, filters, 'types')) if (r.reason !== null) m.set(typeKey(r), (m.get(typeKey(r)) ?? 0) + r.n);
    const sel = filters.types ?? [];
    const known = COMPANY_TYPES.filter((k) => m.get(k) || sel.includes(k)) as string[];
    const extra = [...new Set([...m.keys(), ...sel])].filter((k) => !known.includes(k)).sort();
    return [...known, ...extra].map((k) => ({ key: k, label: companyTypeLabel(k), count: m.get(k) ?? 0 }));
  }, [stats.data, filters]);

  if (stats.error) return <Notice tone="error">{stats.error.message}</Notice>;
  if (!stats.data || !filters || !dash) {
    return stats.data && !all.length ? (
      <div className="empty">
        <b>{t.noData}</b>
      </div>
    ) : (
      <>
        <Skeleton variant="tile" />
        <Skeleton variant="row" rows={6} />
      </>
    );
  }
  const range = `${fmtMonthJa(filters.from)}${c0.rangeSep}${fmtMonthJa(filters.to)}`;
  const lead = t.lead(range, fmtInt(dash.total));
  const filtering = Boolean(url.dfrom || url.dto || url.drep || url.dplan || url.dtype);
  const selTypes = filters.types ?? [];
  /** 期間を URL に書く（既定 = 直近 12 か月 と同じなら URL から外す） */
  const setPeriod = (from: string, to: string) => {
    const def = dashPreset(all, DEFAULT_DASH_MONTHS);
    setUrl(from === def.from && to === def.to ? { dfrom: '', dto: '' } : { dfrom: from, dto: to });
  };
  /** 期間を同じ月数だけ前 / 後へずらす（データのある月の端まで） */
  const shift = (dir: -1 | 1): { from: string; to: string } | null => {
    const i = all.indexOf(filters.from);
    const j = all.indexOf(filters.to);
    const len = j - i + 1;
    const move = dir < 0 ? Math.max(i - len, 0) - i : Math.min(j + len, all.length - 1) - j;
    return move === 0 ? null : { from: all[i + move], to: all[j + move] };
  };
  const prev = shift(-1);
  const next = shift(1);
  const repLabel = (k: string) => reps.find((r) => r.key === k)?.label ?? k;
  const seriesLabel = (key: string) => (key === OTHER_KEY ? t.otherReasons : reasonShortLabel(key));
  const top = dash.reasons[0] ?? null;
  const by = url.dby === 'rep' ? 'rep' : 'month';
  const monthsDesc = [...all].reverse();
  return (
    <div role="tabpanel" id="su-panel-dashboard" aria-labelledby="su-tab-dashboard" className={stats.refreshing ? 'visually-dim' : ''}>
      <FilterPanel
        ariaLabel={t.filterAria}
        sticky
        testId="su-filter"
        summary={t.summary(range, months.length, fmtInt(dash.total))}
        chips={
          <>
            {filters.reps.map((k) => (
              <FilterChip key={`rep-${k}`} label={t.chip(c0.csOwner, repLabel(k))} removeLabel={t.remove(repLabel(k))} onRemove={() => setUrl({ drep: filters.reps.filter((x) => x !== k).join(',') })} />
            ))}
            {filters.plans.map((k) => (
              <FilterChip key={`plan-${k}`} label={t.chip(c0.contractPlan, contractPlanLabel(k))} removeLabel={t.remove(contractPlanLabel(k))} onRemove={() => setUrl({ dplan: filters.plans.filter((x) => x !== k).join(',') })} />
            ))}
            {selTypes.map((k) => (
              <FilterChip key={`type-${k}`} label={t.chip(c0.companyType, companyTypeLabel(k))} removeLabel={t.remove(companyTypeLabel(k))} onRemove={() => setUrl({ dtype: selTypes.filter((x) => x !== k).join(',') })} />
            ))}
          </>
        }
        actions={
          <button type="button" className="btn ghost sm" disabled={!filtering} title={t.resetTitle} onClick={() => setUrl({ dfrom: '', dto: '', drep: '', dplan: '', dtype: '' })}>
            {t.reset}
          </button>
        }
      >
        <FilterGroup label={t.period}>
          <div className="fp-period">
            <button type="button" className="step" aria-label={t.prev} title={t.prev} disabled={!prev} onClick={() => (prev ? setPeriod(prev.from, prev.to) : undefined)}>
              ‹
            </button>
            <select className="ctl" value={filters.from} aria-label={t.fromAria} onChange={(e) => setPeriod(e.target.value, e.target.value > filters.to ? e.target.value : filters.to)}>
              {monthsDesc.map((m) => (
                <option key={m} value={m}>
                  {fmtMonthJa(m)}
                </option>
              ))}
            </select>
            <span className="sep">{c0.rangeSep}</span>
            <select className="ctl" value={filters.to} aria-label={t.toAria} onChange={(e) => setPeriod(e.target.value < filters.from ? e.target.value : filters.from, e.target.value)}>
              {monthsDesc.map((m) => (
                <option key={m} value={m}>
                  {fmtMonthJa(m)}
                </option>
              ))}
            </select>
            <button type="button" className="step" aria-label={t.next} title={t.next} disabled={!next} onClick={() => (next ? setPeriod(next.from, next.to) : undefined)}>
              ›
            </button>
          </div>
        </FilterGroup>
        <FilterGroup label={t.quick}>
          <div className="fp-presets">
            {DASH_PRESETS.map((n) => {
              const p = dashPreset(all, n);
              const on = p.from === filters.from && p.to === filters.to;
              // データの月数以上のプリセットは「全期間」と同じになるので出さない
              if (n > 0 && n >= all.length) return null;
              return (
                <button key={n} type="button" className={`chip${on ? ' on' : ''}`} aria-pressed={on} onClick={() => setPeriod(p.from, p.to)}>
                  {n > 0 ? t.preset.month(n) : t.preset.all}
                </button>
              );
            })}
          </div>
        </FilterGroup>
        <FilterGroup label={t.segment} grow>
          <MultiPick label={c0.csOwner} ariaLabel={c0.csOwner} options={reps} value={filters.reps} onChange={(v) => setUrl({ drep: v.join(',') })} />
          <MultiPick label={c0.contractPlan} ariaLabel={c0.contractPlan} options={plans} value={filters.plans} onChange={(v) => setUrl({ dplan: v.join(',') })} />
          <MultiPick label={c0.companyType} ariaLabel={c0.companyType} options={types} value={selTypes} onChange={(v) => setUrl({ dtype: v.join(',') })} />
        </FilterGroup>
      </FilterPanel>
      {dash.total === 0 ? (
        <div className="empty">
          <b>{t.noData}</b>
          {t.noDataHint}
        </div>
      ) : (
        <div className="stack">
          <section className="card" aria-label={t.kpi.aria} data-testid="su-kpi">
            <div className="stat-grid four">
              <div className="stat" data-stat="total" title={t.kpiHelp.total}>
                <span className="t">{t.kpi.total}</span>
                <span className="v num">{fmtInt(dash.total)}</span>
              </div>
              <div className="stat" data-stat="perMonth">
                <span className="t">{t.kpi.perMonth}</span>
                <span className="v num">{fmtNum(dash.total / Math.max(1, months.length))}</span>
              </div>
              <div className="stat" data-stat="top" title={top ? reasonLabel(top.reason) : undefined}>
                <span className="t">{t.kpi.top}</span>
                <span className="v top-reason">{top ? t.topValue(reasonShortLabel(top.reason), fmtRate(top.share)) : c0.none}</span>
              </div>
              <div className="stat" data-stat="blank" title={t.kpiHelp.blank}>
                <span className="t">{t.kpi.blank}</span>
                <span className="v num">{fmtInt(dash.blank)}</span>
              </div>
            </div>
          </section>
          <section className="card" aria-label={t.trendTitle} data-testid="su-trend">
            <div className="card-head">
              <h2>
                {t.trendTitle} <Help text={t.trendHelp} />
              </h2>
              <span className="lead">{lead}</span>
              <button type="button" className="btn ghost sm" onClick={() => setTrendTable((v) => !v)}>
                {trendTable ? c0.showChart : c0.showTable}
              </button>
            </div>
            {trendTable ? (
              <div className="table-wrap">
                <table className="data compact" aria-label={t.trendTableAria}>
                  <thead>
                    <tr>
                      <th>{t.monthCol}</th>
                      {dash.series.map((s) => (
                        <th key={s.key} className="num" title={s.key === OTHER_KEY ? undefined : reasonLabel(s.key)}>
                          {seriesLabel(s.key)}
                        </th>
                      ))}
                      <th className="num">{t.totalCol}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {months.map((m, i) => (
                      <tr key={m}>
                        <td className="nowrap">{fmtMonthJa(m)}</td>
                        {dash.series.map((s) => (
                          <td key={s.key} className="num">
                            {fmtInt(s.values[i])}
                          </td>
                        ))}
                        <td className="num">{fmtInt(dash.byMonth[i].n)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <DualLineChart months={months} series={dash.series.map((s) => ({ key: s.key, label: seriesLabel(s.key), values: s.values, color: s.color }))} format={fmtInt} ariaLabel={t.trendAria} height={240} formatTip={fmtMonthJa} />
            )}
          </section>
          <div className="grid-2">
            <section className="card" aria-label={t.shareTitle} data-testid="su-share">
              <div className="card-head">
                <h2>
                  {t.shareTitle} <Help text={t.shareHelp} />
                </h2>
                <span className="lead">{lead}</span>
              </div>
              <PieChart rows={dash.series.filter((s) => s.total > 0).map((s) => ({ label: s.key, display: seriesLabel(s.key), value: s.total, color: s.color }))} ariaLabel={t.shareAria} unit={c0.unit.count} maxSlices={TOP_REASONS + 2} />
            </section>
            <section className="card" aria-label={t.countTitle} data-testid="su-count">
              <div className="card-head">
                <h2>
                  {t.countTitle} <Help text={t.countHelp} />
                </h2>
                <span className="lead">{lead}</span>
                <Segmented
                  options={[
                    { key: 'month', label: t.countBy.month },
                    { key: 'rep', label: t.countBy.rep },
                  ]}
                  value={by}
                  onChange={(v) => setUrl({ dby: v === 'rep' ? 'rep' : '' })}
                  ariaLabel={t.countBy.aria}
                />
              </div>
              {by === 'month' ? (
                <ColumnChart data={dash.byMonth.map((r) => ({ key: r.month, label: fmtMonthShort(r.month), tip: fmtMonthJa(r.month), value: r.n }))} format={fmtInt} ariaLabel={t.countAriaMonth} height={220} />
              ) : (
                <HBarList data={dash.byRep.slice(0, 15).map((r) => ({ key: r.key, label: r.rep ? (surname(r.rep) ?? r.rep) : t.repNotSet, tip: r.rep ?? t.repNotSet, value: r.n }))} format={fmtInt} ariaLabel={t.countAriaRep} />
              )}
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
