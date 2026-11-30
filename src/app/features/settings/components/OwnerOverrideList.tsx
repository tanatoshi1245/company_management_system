import { Link } from '../../../router';
import { useResource } from '../../../lib/useResource';
import { SettingsListResponseSchema } from '../../../../shared/schema/settings';
import { BoardResponseSchema } from '../../../../shared/schema/board';
import { isoToJstDisplay } from '../../../../shared/calendar/periods';
import { fmtInt } from '../../../lib/format';
import { t as tSettings } from '../locale';

/** 担当・枠の上書きがある企業（D1 company_settings） */
export function OwnerOverrideList({ month }: { month: string | null }) {
  const t = tSettings().overrides;
  const list = useResource('/api/settings/overrides', SettingsListResponseSchema, { ttlMs: 0 });
  const board = useResource(month ? `/api/board?month=${month}` : null, BoardResponseSchema, { ttlMs: 5 * 60_000 });
  const names = new Map((board.data?.companies ?? []).map((c) => [c.id, c]));
  const rows = list.data?.rows ?? [];
  return (
    <section className="card" id="overrides">
      <div className="card-head">
        <h2>{t.heading}</h2>
        <span className="lead">{t.count(rows.length, fmtInt(rows.length))}</span>
      </div>
      {rows.length === 0 ? (
        <div className="empty">{t.empty}</div>
      ) : (
        <div className="table-wrap">
          <table className="data compact" aria-label={t.tableAria}>
            <thead>
              <tr>
                <th>{t.thCompany}</th>
                <th>{t.thOwner}</th>
                <th>{t.thSfOwner}</th>
                <th>{t.thScoutLimit}</th>
                <th>{t.thJobLimit}</th>
                <th>{t.thPeriod}</th>
                <th>{t.thMemo}</th>
                <th>{t.thUpdated}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const c = names.get(r.companyId);
                return (
                  <tr key={r.companyId}>
                    <td>
                      <Link to={`/targets/${r.companyId}?from=${month ?? ''}#settings`}>{c?.name ?? `ID ${r.companyId}`}</Link>
                    </td>
                    <td>{r.csOwnerName ?? r.csOwnerEmail ?? <span className="muted">–</span>}</td>
                    <td className="small muted">{c?.sfOwnerName ?? '–'}</td>
                    <td className="num">{r.scoutLimitOverride === null ? <span className="muted">–</span> : fmtInt(r.scoutLimitOverride)}</td>
                    <td className="num">{r.jobLimitOverride === null ? <span className="muted">–</span> : fmtInt(r.jobLimitOverride)}</td>
                    <td className="small">{r.scoutLimitPeriod === 'contract' ? t.periodContract : t.periodMonth}</td>
                    <td className="small">{r.memo ?? ''}</td>
                    <td className="small muted">
                      {r.updatedBy.split('@')[0]}
                      {t.sep}
                      {isoToJstDisplay(r.updatedAt)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
