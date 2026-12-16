import { dYen } from '../../../../../../shared/csDeck/format';
import { SIM_HEADCOUNTS, simulatePlan } from '../../../../../../shared/csDeck/simulation';
import { SlideFrame } from '../../_shared/SlideFrame';
import { COMMON, SECTIONS, type SlideProps } from '../../types';
import { TEXT } from './text';

/** プランの比較と試算（成果報酬・更新）: 案ごとの期間・固定の料金・料率と、採用人数（1・2・3 名）ごとの総コスト・1 名あたりの単価 */
export function Slide({ data, input, page, total }: SlideProps) {
  const L = data.lang;
  const T = TEXT[L];
  const { salary, plans } = input.simulation;
  const sims = plans.map((p) => simulatePlan(p, salary));
  return (
    <SlideFrame page={page} total={total} sectionLabel={SECTIONS[L].contract} kicker={T.kicker} title={T.lead(plans.length)} note={T.premise(dYen(L, salary))} sample={false}>
      <div className="table-wrap">
        <table className="consult-table cd-plan-table" style={{ fontSize: 16 }} data-testid="sim-table">
          <thead>
            <tr>
              <th />
              {plans.map((p, i) => (
                <th key={i} className="cd-plan-proposal">
                  {p.name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr>
              <td className="rs-td-head">{T.rows.term}</td>
              {plans.map((p, i) => (
                <td key={i}>{p.term || COMMON[L].none}</td>
              ))}
            </tr>
            <tr>
              <td className="rs-td-head">{T.rows.fixed}</td>
              {plans.map((p, i) => (
                <td key={i} className="cd-num">
                  {dYen(L, p.fixed)}
                </td>
              ))}
            </tr>
            <tr>
              <td className="rs-td-head">{T.rows.rate}</td>
              {plans.map((p, i) => (
                <td key={i} className="cd-num">
                  {p.ratePct}%
                </td>
              ))}
            </tr>
            {SIM_HEADCOUNTS.map((h, k) => (
              <tr key={h} data-row={`hires-${h}`} className="cd-monthly-strong">
                <td className="rs-td-head">{T.rows.total(h)}</td>
                {sims.map((s, i) => (
                  <td key={i} className="cd-num">
                    {dYen(L, s[k].total)}
                    <span className="cd-plan-sub">
                      {T.rows.perHire} {dYen(L, s[k].perHire)}
                    </span>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </SlideFrame>
  );
}
