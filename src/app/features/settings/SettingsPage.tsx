import type { PageProps } from '../../router';
import { useSession } from '../../lib/session';
import { useResource } from '../../lib/useResource';
import { PageHeader } from '../../components/ui/PageHeader';
import { isoToJstDisplay } from '../../../shared/calendar/periods';
import { fmtYmd } from '../../lib/format';
import type { HealthResponse } from '../../../shared/schema/me';
import { OwnerOverrideList } from './components/OwnerOverrideList';
import { PlanDefaultsEditor } from './components/PlanDefaultsEditor';
import { CacheBumpButton } from './components/CacheBumpButton';
import { tc } from '../../i18n/common';
import { t as tSettings } from './locale';

function Flag({ ok, label }: { ok: boolean; label: string }) {
  const t = tSettings().settings;
  return (
    <span className={`badge ${ok ? 'good' : 'bad'}`} style={{ marginRight: 6 }}>
      {label}: {ok ? t.configured : t.notConfigured}
    </span>
  );
}

/** 設定: データの鮮度・認証情報の有無（値は出ない）・担当上書き一覧・プラン既定値・キャッシュ */
export default function SettingsPage(_props: PageProps) {
  const { meta, me } = useSession();
  const health = useResource<HealthResponse>('/api/health');
  const t = tSettings().settings;
  return (
    <>
      <PageHeader title={t.title} context={t.context} />
      <div className="grid-2">
        <section className="card">
          <div className="card-head">
            <h2>{tc().rail.freshness}</h2>
          </div>
          {meta ? (
            <dl className="defs">
              <dt>{t.martVersion}</dt>
              <dd>
                <code>{meta.dataVersion}</code> {isoToJstDisplay(meta.refreshedAt) ?? ''}{' '}
                {meta.refreshStatus === 'ok' ? <span className="badge good">{t.statusOk}</span> : meta.refreshStatus === 'error' ? <span className="badge bad">{t.statusError}</span> : <span className="badge neutral">{t.statusUnknown}</span>}
              </dd>
              <dt>{t.dataThrough}</dt>
              <dd>{fmtYmd(meta.dataDate)}</dd>
              <dt>{t.bizDaysTerm}</dt>
              <dd>{t.bizDays(meta.bizDays.elapsed, meta.bizDays.total, Math.round(meta.bizDays.rate * 100), meta.holidaysVersion)}</dd>
              <dt>{t.ownerSourceTerm}</dt>
              <dd>
                <code>{meta.ownerSource}</code>
                {t.ownerSourceNote}
              </dd>
              <dt>{t.scoutPeriodTerm}</dt>
              <dd>{t.scoutPeriodNote}</dd>
              <dt>{t.schemaVersion}</dt>
              <dd>{meta.dataSchemaVersion}</dd>
            </dl>
          ) : null}
        </section>
        <section className="card">
          <div className="card-head">
            <h2>{t.workerHeading}</h2>
            <span className="lead">{t.workerLead}</span>
          </div>
          {health.data ? (
            <div>
              <Flag ok={health.data.googleLoginConfigured} label={t.flagGoogle} />
              <Flag ok={health.data.bqKeyConfigured} label={t.flagBqKey} />
              <Flag ok={health.data.d1Configured} label={t.flagD1} />
              <p className="small muted" style={{ marginTop: 10 }}>
                {t.authLine(health.data.authMode, health.data.allowedDomains, health.data.allowedEmailsCount, health.data.mock)}
              </p>
              <CacheBumpButton canEdit={Boolean(me?.canEdit)} />
            </div>
          ) : null}
        </section>
      </div>
      <PlanDefaultsEditor month={meta?.month ?? null} canEdit={Boolean(me?.canEdit)} />
      <OwnerOverrideList month={meta?.month ?? null} />
    </>
  );
}
