import type { CompanyModel } from '../companyModel';
import type { CompanyDetailResponse } from '../../../../shared/schema/company';
import { METRIC_BY_KEY, HEAT_COLUMNS_TARGET } from '../../../../shared/metrics/definitions';
import { targetMetricLabel } from '../../../../shared/schema/targets';
import { heatToken } from '../../../../shared/metrics/heatmap';
import { Link } from '../../../router';
import { Help } from '../../../components/ui/Help';
import { fmtInt, fmtRate } from '../../../lib/format';
import { tp } from '../locale.panels';

export function TargetVsActualPanel({ d, m }: { d: CompanyDetailResponse; m: CompanyModel }) {
  const s = m.scored;
  const t0 = tp().target;
  return (
    <section className="card" id="targets">
      <div className="card-head">
        <h2>
          {t0.title} <Help text={t0.help} />
        </h2>
        <Link to={`/targets/${d.company.id}?from=${d.meta.month}`} className="btn sm">
          {t0.edit}
        </Link>
      </div>
      {!s.hasTargets ? (
        <div className="empty">
          <b>{t0.emptyTitle}</b>
          {t0.emptyBody}
        </div>
      ) : (
        <div className="table-wrap">
          <table className="data compact" aria-label={t0.tableAria}>
            <thead>
              <tr>
                <th>{t0.col.metric}</th>
                <th className="num">{t0.col.target}</th>
                <th className="num">{t0.col.expected}</th>
                <th className="num">{t0.col.actual}</th>
                <th className="num">{t0.col.rate}</th>
                <th>{t0.col.progress}</th>
              </tr>
            </thead>
            <tbody>
              {HEAT_COLUMNS_TARGET.map((k) => {
                const def = METRIC_BY_KEY[k];
                const t = s.target[k];
                if (!t || !def.targetKey) return null;
                const pct = t.progress === null ? 0 : Math.min(1.5, t.progress);
                return (
                  <tr key={k}>
                    <td>{targetMetricLabel(def.targetKey)}</td>
                    <td className="num">{t.target === null ? '–' : fmtInt(t.target)}</td>
                    <td className="num">{t.expected === null ? '–' : fmtInt(t.expected)}</td>
                    <td className="num">{fmtInt(t.actual)}</td>
                    <td className="num">{fmtRate(t.progress)}</td>
                    <td>
                      <span className="progress" title={t0.rateTitle(fmtRate(t.progress))}>
                        <span className={`fill heat-${heatToken(t.score)}`} style={{ width: `${(pct / 1.5) * 100}%` }} />
                        <span className="mark" style={{ left: `${(1 / 1.5) * 100}%` }} />
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {d.settings?.updatedBy ? <p className="small muted">{t0.updated(d.settings.updatedAt ?? '', d.settings.updatedBy)}</p> : null}
        </div>
      )}
    </section>
  );
}
