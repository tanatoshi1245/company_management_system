import type { AuditEntry } from '../../../../shared/schema/targets';
import { isoToJstDisplay } from '../../../../shared/calendar/periods';
import { targetMetricLabel, TARGET_METRICS, stageTargetLabel, STAGE_TARGET_KEYS, type TargetValues } from '../../../../shared/schema/targets';
import { t as tTargets } from '../locale';

function summarize(e: AuditEntry): string {
  const tt = tTargets();
  const t = tt.history;
  if (e.entity !== 'company_targets') return e.entity === 'company_settings' ? t.settingsChanged : '';
  const b = (e.before as { values?: TargetValues } | null)?.values;
  const a = (e.after as { values?: TargetValues; copiedFrom?: string; fromPlan?: string } | null)?.values;
  const extra = (e.after as { copiedFrom?: string; fromPlan?: string } | null) ?? {};
  const parts: string[] = [];
  for (const k of TARGET_METRICS) {
    const bv = b?.[k] ?? null;
    const av = a?.[k] ?? null;
    if (bv !== av) parts.push(`${targetMetricLabel(k)} ${bv ?? '–'} → ${av ?? '–'}`);
  }
  for (const k of STAGE_TARGET_KEYS) {
    const bv = b?.stages?.[k] ?? null;
    const av = a?.stages?.[k] ?? null;
    if (bv !== av) parts.push(`${stageTargetLabel(k)} ${bv ?? '–'} → ${av ?? '–'}`);
  }
  if (extra.copiedFrom) parts.push(t.copiedFrom(extra.copiedFrom));
  if (extra.fromPlan) parts.push(t.fromPlan(extra.fromPlan));
  return parts.join(tt.listSep);
}

export function ChangeHistory({ rows }: { rows: AuditEntry[] }) {
  const t = tTargets().history;
  if (!rows.length) return <div className="empty">{t.empty}</div>;
  return (
    <div className="table-wrap">
      <table className="data compact" aria-label={t.aria}>
        <thead>
          <tr>
            <th>{t.thAt}</th>
            <th>{t.thWho}</th>
            <th>{t.thWhat}</th>
            <th>{t.thDetail}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((e) => (
            <tr key={e.id}>
              <td className="num">{isoToJstDisplay(e.at) ?? e.at}</td>
              <td>{e.actor}</td>
              <td>{t.what(t.entity[e.entity] ?? e.entity, e.entity === 'company_targets' ? (e.entityId.split('/')[1] ?? '') : '', e.action)}</td>
              <td className="small">{summarize(e)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
