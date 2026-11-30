import { useEffect, useMemo, useState } from 'react';
import { invalidate, useResource } from '../../../lib/useResource';
import { apiSend } from '../../../lib/api';
import { BoardResponseSchema } from '../../../../shared/schema/board';
import { planDefaultLabel, PLAN_DEFAULT_METRICS, PlanDefaultsResponseSchema, type PlanDefaultValues } from '../../../../shared/schema/targets';
import { Button } from '../../../components/ui/Button';
import { Help } from '../../../components/ui/Help';
import { t as tSettings } from '../locale';

type Draft = Record<string, Record<string, string>>;

/** プラン別の既定目標（D1 plan_target_defaults）。行 = プラン（ボードに出ているプラン ∪ 登録済み） */
export function PlanDefaultsEditor({ month, canEdit }: { month: string | null; canEdit: boolean }) {
  const t = tSettings().planDefaults;
  const res = useResource('/api/settings/plan-defaults', PlanDefaultsResponseSchema, { ttlMs: 0 });
  const board = useResource(month ? `/api/board?month=${month}` : null, BoardResponseSchema, { ttlMs: 5 * 60_000 });
  const plans = useMemo(() => {
    const s = new Set<string>(Object.keys(res.data?.plans ?? {}));
    for (const c of board.data?.companies ?? []) if (c.plan) s.add(c.plan);
    return Array.from(s).sort((a, b) => a.localeCompare(b, 'ja'));
  }, [res.data, board.data]);
  const [draft, setDraft] = useState<Draft>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    const d: Draft = {};
    for (const p of plans) {
      d[p] = {};
      for (const m of PLAN_DEFAULT_METRICS) {
        const v = res.data?.plans[p]?.[m];
        d[p][m] = v === null || v === undefined ? '' : String(v);
      }
    }
    setDraft(d);
  }, [plans, res.data]);
  const dirty = (p: string) => PLAN_DEFAULT_METRICS.some((m) => (draft[p]?.[m] ?? '') !== (res.data?.plans[p]?.[m] === undefined ? '' : String(res.data?.plans[p]?.[m])));
  const save = async (p: string) => {
    const values: PlanDefaultValues = {};
    for (const m of PLAN_DEFAULT_METRICS) {
      const s = (draft[p]?.[m] ?? '').trim();
      if (s === '') continue;
      if (!/^\d+$/.test(s)) {
        setMsg(t.invalid(p, planDefaultLabel(m)));
        return;
      }
      values[m] = Number(s);
    }
    setBusy(p);
    setMsg(null);
    try {
      await apiSend('PUT', '/api/settings/plan-defaults', { plan: p, values });
      invalidate('/api/settings/plan-defaults');
      setMsg(t.saved(p));
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(null);
    }
  };
  const count = (p: string) => (board.data?.companies ?? []).filter((x) => x.plan === p).length;
  return (
    <section className="card" id="plan-defaults">
      <div className="card-head">
        <h2>
          {t.heading} <Help text={t.help} />
        </h2>
      </div>
      {plans.length === 0 ? (
        <div className="empty">{t.empty}</div>
      ) : (
        <div className="table-wrap">
          <table className="data compact plan-defaults" aria-label={t.heading}>
            <thead>
              <tr>
                <th>{t.thPlan}</th>
                <th className="num">{t.thCompanies}</th>
                {PLAN_DEFAULT_METRICS.map((m) => (
                  <th key={m} className="num">
                    {planDefaultLabel(m)}
                  </th>
                ))}
                <th />
              </tr>
            </thead>
            <tbody>
              {plans.map((p) => (
                <tr key={p}>
                  <th scope="row">{p}</th>
                  <td className="num muted">{count(p)}</td>
                  {PLAN_DEFAULT_METRICS.map((m) => (
                    <td key={m} className="num">
                      <input className={`ctl num ${dirty(p) ? 'dirty' : ''}`} inputMode="numeric" aria-label={`${p} ${planDefaultLabel(m)}`} disabled={!canEdit} value={draft[p]?.[m] ?? ''} onChange={(e) => setDraft({ ...draft, [p]: { ...draft[p], [m]: e.target.value } })} />
                    </td>
                  ))}
                  <td>
                    <Button size="sm" variant="primary" disabled={!canEdit || !dirty(p)} loading={busy === p} onClick={() => save(p)} aria-label={t.saveAria(p)}>
                      {t.save}
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {msg ? (
        <p className="small muted" role="status">
          {msg}
        </p>
      ) : null}
    </section>
  );
}
