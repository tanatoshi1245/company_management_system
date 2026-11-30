import { useCallback, useEffect, useMemo, useState } from 'react';
import { z } from 'zod';
import type { PageProps } from '../../router';
import { Link } from '../../router';
import { useSession } from '../../lib/session';
import { invalidate, useResource } from '../../lib/useResource';
import { useUrlState } from '../../lib/urlState';
import { apiSend, ApiError } from '../../lib/api';
import { PageHeader } from '../../components/ui/PageHeader';
import { Skeleton } from '../../components/ui/Skeleton';
import { Notice } from '../../components/ui/Notice';
import { EmptyState } from '../../components/ui/EmptyState';
import { Button } from '../../components/ui/Button';
import { Help } from '../../components/ui/Help';
import { Badge } from '../../components/ui/Badge';
import { CompanyDetailResponseSchema } from '../../../shared/schema/company';
import { AuditListResponseSchema, CompanyTargetsResponseSchema, PlanDefaultsResponseSchema } from '../../../shared/schema/targets';
import { addMonths, fmtMonthJa, fmtMonthShort } from '../../../shared/calendar/periods';
import { companyTypeLabel, ownerSourceLabel } from '../../../shared/i18n/labels';
import { applyPlanDefaults, copyFromPrevious, diffGrid, dirtyMonths, fromRecords, gridMonths, type GridState } from './targetsModel';
import { MonthGridForm } from './components/MonthGridForm';
import { ChangeHistory } from './components/ChangeHistory';
import { CompanySettingsForm } from './components/CompanySettingsForm';
import { fmtInt } from '../../lib/format';
import { tc } from '../../i18n/common';
import { t as tTargets } from './locale';

const UrlSchema = z.object({ from: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).or(z.literal('')).default('') });

/** 企業別の月別目標フォーム（12 か月のグリッド）+ 企業設定 + 変更履歴 */
export default function TargetFormPage({ params }: PageProps) {
  const { meta, me } = useSession();
  const tt = tTargets();
  const t = tt.form;
  const [url, setUrl] = useUrlState(UrlSchema, { from: '' });
  const id = params.id ?? '';
  const validId = /^\d{1,12}$/.test(id);
  const from = url.from || meta?.month || '';
  const months = useMemo(() => (from ? gridMonths(from) : []), [from]);
  const canEdit = Boolean(me?.canEdit);
  const detail = useResource(validId && meta ? `/api/companies/${id}?month=${meta.month}` : null, CompanyDetailResponseSchema, { ttlMs: 5 * 60_000 });
  const targets = useResource(validId && months.length ? `/api/companies/${id}/targets?from=${months[0]}&to=${months[months.length - 1]}` : null, CompanyTargetsResponseSchema, { ttlMs: 0 });
  const history = useResource(validId ? `/api/companies/${id}/targets/history?limit=30` : null, AuditListResponseSchema, { ttlMs: 0 });
  const planDefaults = useResource('/api/settings/plan-defaults', PlanDefaultsResponseSchema, { ttlMs: 60_000 });
  const [grid, setGrid] = useState<GridState | null>(null);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);
  const loadedKey = targets.data ? `${targets.data.companyId}|${targets.data.from}|${targets.data.rows.map((r) => `${r.month}:${r.updatedAt}`).join(',')}` : '';
  useEffect(() => {
    if (targets.data) setGrid(fromRecords(months, targets.data.rows));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadedKey]);
  const dirty = grid ? dirtyMonths(grid) : [];
  useEffect(() => {
    if (!dirty.length) return;
    const h = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [dirty.length]);
  useEffect(() => {
    if (window.location.hash === '#settings' && detail.data) document.getElementById('settings')?.scrollIntoView({ block: 'start' });
  }, [detail.data]);
  const save = useCallback(async () => {
    if (!grid) return;
    if (document.querySelector('.tgrid input[aria-invalid="true"]')) {
      setMsg({ tone: 'err', text: tTargets().form.fixInvalid });
      return;
    }
    const d = diffGrid(grid);
    setSaving(true);
    setMsg(null);
    try {
      for (const p of d.puts) await apiSend('PUT', `/api/companies/${id}/targets/${p.month}`, { ...p.values, note: p.note });
      for (const m of d.deletes) await apiSend('DELETE', `/api/companies/${id}/targets/${m}`);
      invalidate(`/api/companies/${id}`);
      invalidate('/api/board');
      invalidate('/api/targets');
      setMsg({ tone: 'ok', text: tTargets().form.saved(d.puts.length + d.deletes.length) });
    } catch (e) {
      setMsg({ tone: 'err', text: e instanceof ApiError && e.details.length ? `${e.message}: ${e.details.map((x) => `${x.path} ${x.message}`).join(tTargets().listSep)}` : (e as Error).message });
      invalidate(`/api/companies/${id}`);
    } finally {
      setSaving(false);
    }
  }, [grid, id]);
  const notFound = detail.error instanceof ApiError && detail.error.status === 404;
  if (!validId || notFound) return <EmptyState title={t.notFoundTitle} body={t.notFoundBody} action={<Link to="/targets" className="btn">{t.toList}</Link>} />;
  if (detail.error) return <Notice tone="error">{detail.error.message}</Notice>;
  if (!detail.data || !grid || !meta) {
    return (
      <>
        <PageHeader title={t.editTitle} breadcrumb={[{ label: t.breadcrumb, to: '/targets' }]} />
        <Skeleton variant="row" rows={8} />
      </>
    );
  }
  const c = detail.data.company;
  const planDef = c.plan ? planDefaults.data?.plans[c.plan] : undefined;
  return (
    <>
      <PageHeader
        title={
          <>
            {t.titlePrefix ? (
              <>
                <span className="muted small">{t.titlePrefix}</span>{' '}
              </>
            ) : null}
            {c.name}
            {t.titleSuffix ? (
              <>
                {' '}
                <span className="muted small">{t.titleSuffix}</span>
              </>
            ) : null}
          </>
        }
        breadcrumb={[{ label: t.breadcrumb, to: `/targets?month=${meta.month}` }]}
        context={
          <>
            <Badge tone="navy">{companyTypeLabel(c.type)}</Badge> {c.ind}
            {c.plan ? t.plan(c.plan) : ''}
            {t.owner(c.owner.name ?? tc().notSet, c.owner.src === 'override' ? t.ownerOverridden : c.owner.src !== 'none' ? ownerSourceLabel(c.owner.src) : null)}
            {t.limits(c.limits.scout === null ? '–' : fmtInt(c.limits.scout), c.limits.job === null ? '–' : fmtInt(c.limits.job))}
          </>
        }
        actions={
          <Link to={`/companies/${id}?month=${meta.month}`} className="btn ghost sm">
            {t.toCompany}
          </Link>
        }
      />
      {!canEdit ? <Notice tone="warn">{t.readOnly(Boolean(me?.mock))}</Notice> : null}
      <section className="card">
        <div className="card-head">
          <h2>
            {t.monthly} <Help text={t.monthlyHelp} />
          </h2>
          <div className="actions">
            <label className="field">
              <span>{t.startMonth}</span>
              <select className="ctl" value={from} aria-label={t.startMonth} onChange={(e) => setUrl({ from: e.target.value === meta.month ? '' : e.target.value })}>
                {Array.from({ length: 25 }, (_, i) => addMonths(meta.month, i - 12)).map((ym) => (
                  <option key={ym} value={ym}>
                    {t.fromMonth(fmtMonthJa(ym))}
                  </option>
                ))}
              </select>
            </label>
            <Button size="sm" variant="ghost" disabled={!canEdit || !planDef} title={planDef ? t.applyDefaultsTitle : t.noDefaultsTitle} onClick={() => planDef && setGrid(applyPlanDefaults(grid, planDef))}>
              {t.applyDefaults}
            </Button>
          </div>
        </div>
        <MonthGridForm state={grid} onChange={setGrid} onCopyPrev={(m) => setGrid(copyFromPrevious(grid, m))} disabled={!canEdit} currentMonth={meta.month} />
        <div className="save-bar">
          {dirty.length ? (
            <span className="badge warn" role="status">
              {t.unsaved(dirty.length, dirty.map(fmtMonthShort).join(tt.listSep))}
            </span>
          ) : (
            <span className="small muted">{t.noChanges}</span>
          )}
          <Button variant="primary" onClick={save} loading={saving} disabled={!canEdit || !dirty.length}>
            {t.save}
          </Button>
          <Button variant="ghost" disabled={!dirty.length || saving} onClick={() => targets.data && setGrid(fromRecords(months, targets.data.rows))}>
            {t.revert}
          </Button>
          {msg ? (
            <span className={`small ${msg.tone === 'err' ? 'err' : 'muted'}`} role="status">
              {msg.text}
            </span>
          ) : null}
        </div>
      </section>
      <CompanySettingsForm companyId={id} settings={detail.data.settings} defaults={{ ownerName: c.salesStaff ?? c.sfOwnerName, ownerSrc: ownerSourceLabel(meta.ownerSource), scoutLimit: c.limits.scout, jobLimit: c.limits.job }} canEdit={canEdit} onSaved={() => history.refetch()} />
      <section className="card">
        <div className="card-head">
          <h2>{t.history}</h2>
          <span className="lead">{t.historyLead}</span>
        </div>
        <ChangeHistory rows={history.data?.rows ?? []} />
      </section>
    </>
  );
}
