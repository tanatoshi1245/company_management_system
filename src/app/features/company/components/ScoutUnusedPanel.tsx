import type { ScoutUnusedRow } from '../../../../shared/schema/company';
import { Help } from '../../../components/ui/Help';
import { fmtMonthJa } from '../../../../shared/calendar/periods';
import { reasonLabel } from '../../../../shared/i18n/labels';
import { Link } from '../../../router';
import { tp } from '../locale.panels';

/** スカウト未利用状況（CS が月次で記入した理由と補足。契約期間中の全月） */
export function ScoutUnusedPanel({ rows }: { rows: ScoutUnusedRow[] }) {
  const t0 = tp().unused;
  return (
    <section className="card" aria-label={t0.title}>
      <div className="card-head">
        <h2>
          {t0.title} <Help text={t0.help} />
        </h2>
        <span className="lead">{rows.length ? t0.lead(rows.length) : ''}</span>
        <Link to="/scout-unused" className="btn ghost sm">
          {t0.register}
        </Link>
      </div>
      {rows.length ? (
        <div className="table-wrap">
          <table className="data compact unused" aria-label={t0.tableAria}>
            <thead>
              <tr>
                <th>{t0.col.month}</th>
                <th>{t0.col.reason}</th>
                <th>{t0.col.remarks}</th>
                <th>{t0.col.source}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={`${r.month}-${i}`}>
                  <td className="nowrap">{fmtMonthJa(r.month)}</td>
                  <td>{r.reason === null ? <span className="muted">–</span> : reasonLabel(r.reason)}</td>
                  <td>{r.remarks ?? <span className="muted">–</span>}</td>
                  <td className="nowrap muted small">{r.source === 'app' ? t0.source.app : t0.source.sheet}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="empty">{t0.empty}</div>
      )}
    </section>
  );
}
