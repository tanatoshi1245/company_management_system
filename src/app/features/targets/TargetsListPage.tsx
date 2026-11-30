import { useMemo, useState } from 'react';
import { z } from 'zod';
import type { PageProps } from '../../router';
import { Link } from '../../router';
import { useSession } from '../../lib/session';
import { useResource } from '../../lib/useResource';
import { useUrlState } from '../../lib/urlState';
import { PageHeader } from '../../components/ui/PageHeader';
import { Skeleton } from '../../components/ui/Skeleton';
import { Notice } from '../../components/ui/Notice';
import { Chip } from '../../components/ui/Chip';
import { Button } from '../../components/ui/Button';
import { Icon } from '../../components/ui/Icon';
import { BoardResponseSchema } from '../../../shared/schema/board';
import { hasAnyTarget, PlanDefaultsResponseSchema, targetMetricLabel, TARGET_METRICS, TargetsByMonthResponseSchema } from '../../../shared/schema/targets';
import { fmtMonthJa, isoToJstDisplay } from '../../../shared/calendar/periods';
import { isContracted } from '../../../shared/metrics/board';
import { TargetProgressBar } from './components/TargetProgressBar';
import { BulkDefaultsDialog } from './components/BulkDefaultsDialog';
import { fmtInt } from '../../lib/format';
import { tc } from '../../i18n/common';
import { t as tTargets } from './locale';

const UrlSchema = z.object({
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).or(z.literal('')).default(''),
  mine: z.enum(['0', '1']).default('0'),
  missing: z.enum(['0', '1']).default('0'),
  q: z.string().max(100).default(''),
  sort: z.enum(['name', 'updated', 'progress']).default('name'),
});

/** 目標一覧: 企業 × 当月の目標 × 達成率。企業名・実績はボード、目標の登録情報は D1 */
export default function TargetsListPage(_props: PageProps) {
  const { meta, me } = useSession();
  const common = tc();
  const tt = tTargets();
  const t = tt.list;
  const [url, setUrl] = useUrlState(UrlSchema, { month: '', mine: '0', missing: '0', q: '', sort: 'name' });
  const month = url.month || meta?.month || null;
  const board = useResource(month ? `/api/board?month=${month}` : null, BoardResponseSchema, { ttlMs: 5 * 60_000 });
  const targets = useResource(month ? `/api/targets?month=${month}` : null, TargetsByMonthResponseSchema, { ttlMs: 0 });
  const planDefaults = useResource('/api/settings/plan-defaults', PlanDefaultsResponseSchema, { ttlMs: 60_000 });
  const [dialog, setDialog] = useState(false);
  const [done, setDone] = useState<number | null>(null);
  const rows = useMemo(() => {
    if (!board.data) return null;
    const rec = new Map((targets.data?.rows ?? []).map((r) => [r.companyId, r]));
    const q = url.q.trim().toLowerCase();
    const list = board.data.companies
      .filter((c) => isContracted(c, board.data!.meta))
      .filter((c) => (url.mine === '1' ? c.isMine : true))
      .filter((c) => (url.missing === '1' ? !hasAnyTarget(c.targets) : true))
      .filter((c) => (q ? c.name.toLowerCase().includes(q) || (c.plan ?? '').toLowerCase().includes(q) : true))
      .map((c) => ({ c, rec: rec.get(c.id) ?? null, progress: c.targets?.scout_sent ? c.m.sent / c.targets.scout_sent : null }));
    const cmp = {
      name: (a: (typeof list)[number], b: (typeof list)[number]) => a.c.name.localeCompare(b.c.name, 'ja'),
      updated: (a: (typeof list)[number], b: (typeof list)[number]) => (b.rec?.updatedAt ?? '').localeCompare(a.rec?.updatedAt ?? ''),
      progress: (a: (typeof list)[number], b: (typeof list)[number]) => (a.progress ?? 9) - (b.progress ?? 9),
    }[url.sort];
    return list.sort(cmp);
  }, [board.data, targets.data, url.q, url.mine, url.missing, url.sort]);
  const bm = board.data?.meta;
  const rate = bm?.bizDays.rate ?? 0;
  const mineIds = (board.data?.companies ?? []).filter((c) => c.isMine).map((c) => c.id);
  const withTarget = (board.data?.companies ?? []).filter((c) => isContracted(c, board.data!.meta) && hasAnyTarget(c.targets)).length;
  const total = (board.data?.companies ?? []).filter((c) => isContracted(c, board.data!.meta)).length;
  return (
    <>
      <PageHeader
        title={t.title}
        context={bm ? t.context(fmtMonthJa(bm.month), fmtInt(withTarget), fmtInt(total), bm.isCurrentMonth ? Math.round(rate * 100) : null) : null}
        actions={
          <>
            <label className="field">
              <span>{common.month}</span>
              <select className="ctl" value={bm?.month ?? month ?? ''} aria-label={t.monthAria} onChange={(e) => setUrl({ month: e.target.value === (meta?.month ?? '') ? '' : e.target.value })}>
                {[...(bm?.months ?? [])].reverse().map((m) => (
                  <option key={m} value={m}>
                    {fmtMonthJa(m)}
                  </option>
                ))}
              </select>
            </label>
            <Button size="sm" disabled={!me?.canEdit} title={me?.canEdit ? t.bulkTitle : t.loginToEdit} onClick={() => setDialog(true)}>
              {t.bulkButton}
            </Button>
          </>
        }
      />
      {board.error ? <Notice tone="error">{board.error.message}</Notice> : null}
      {done !== null ? <Notice tone="info">{t.created(done)}</Notice> : null}
      <div className="filter-bar">
        <Chip label={common.mineOnly} on={url.mine === '1'} onClick={() => setUrl({ mine: url.mine === '1' ? '0' : '1' })} count={mineIds.length} icon={<Icon name="filter" size={14} />} />
        <Chip label={t.missingOnly} on={url.missing === '1'} onClick={() => setUrl({ missing: url.missing === '1' ? '0' : '1' })} count={total - withTarget} />
        <input className="ctl" type="search" placeholder={t.searchPlaceholder} aria-label={t.searchAria} value={url.q} onChange={(e) => setUrl({ q: e.target.value })} />
        <label className="field">
          <span>{t.sort}</span>
          <select className="ctl" aria-label={t.sort} value={url.sort} onChange={(e) => setUrl({ sort: e.target.value as 'name' | 'updated' | 'progress' })}>
            <option value="name">{t.sortName}</option>
            <option value="updated">{t.sortUpdated}</option>
            <option value="progress">{t.sortProgress}</option>
          </select>
        </label>
      </div>
      {!rows ? (
        <Skeleton variant="row" rows={10} />
      ) : rows.length === 0 ? (
        <div className="empty">
          <b>{t.empty}</b>
        </div>
      ) : (
        <div className="table-wrap card">
          <table className="data targets" aria-label={t.tableAria}>
            <thead>
              <tr>
                <th>{t.thCompany}</th>
                <th>{t.thPlan}</th>
                <th>{t.thOwner}</th>
                {TARGET_METRICS.map((k) => (
                  <th key={k} className="num">
                    {targetMetricLabel(k)}
                  </th>
                ))}
                <th>{t.thScoutProgress}</th>
                <th>{t.thAppsProgress}</th>
                <th>{t.thUpdated}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ c, rec }) => (
                <tr key={c.id}>
                  <td>
                    <Link to={`/targets/${c.id}?from=${bm?.month ?? ''}`} className="co-link">
                      {c.name}
                    </Link>
                  </td>
                  <td className="small">{c.plan ?? '–'}</td>
                  <td className="small">{c.owner.name ?? <span className="muted">{common.notSet}</span>}</td>
                  {TARGET_METRICS.map((k) => (
                    <td key={k} className="num">
                      {c.targets?.[k] === null || c.targets?.[k] === undefined ? <span className="muted">–</span> : fmtInt(c.targets[k])}
                    </td>
                  ))}
                  <td>
                    <TargetProgressBar actual={c.m.sent} target={c.targets?.scout_sent} rate={rate} label={targetMetricLabel('scout_sent')} />
                  </td>
                  <td>
                    <TargetProgressBar actual={c.m.apps} target={c.targets?.applications} rate={rate} label={targetMetricLabel('applications')} />
                  </td>
                  <td className="small muted">{rec ? `${rec.updatedBy.split('@')[0]}${tt.sep}${isoToJstDisplay(rec.updatedAt)}` : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {dialog && bm ? (
        <BulkDefaultsDialog
          month={bm.month}
          planDefaults={planDefaults.data}
          mineIds={mineIds}
          onClose={() => setDialog(false)}
          onDone={(n) => {
            setDialog(false);
            setDone(n);
          }}
        />
      ) : null}
    </>
  );
}
