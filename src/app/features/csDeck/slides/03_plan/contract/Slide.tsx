import { dYmd } from '../../../../../../shared/csDeck/format';
import { proposedPlans } from '../../../csDeckModel';
import { SlideFrame } from '../../_shared/SlideFrame';
import { CONTRACT_TEXT, currentContract } from '../../05_renewal/_contract';
import { COMMON, SECTIONS, type SlideProps } from '../../types';
import { TEXT } from './text';

/**
 * ご提案プラン（前金・更新）: 列 = 現在のご契約 + ご提案（1〜3 案）、行 = 期間 / 求人掲載 / スカウト / オプション・特典 / 金額。
 * 現在の列はマートの値、ご提案の列は CS が入れる（1 案も入れていなければ「現在と同じ内容」の 1 案）。金額は税抜で、CS が入れる（マートに無い）。
 */
export function Slide({ data, input, page, total }: SlideProps) {
  const L = data.lang;
  const T = TEXT[L];
  const C = CONTRACT_TEXT[L];
  const cur = currentContract(data);
  const plan = data.renewal.plan;
  const to = data.company.contract.to;
  const plans = proposedPlans(data, input, { same: T.same, proposal: T.proposal });
  const nextTerm = plan ? `${C.range(dYmd(L, plan.nextFrom), dYmd(L, plan.nextTo))}${C.paren(C.months(Math.max(1, Math.round(plan.term))))}` : T.same;
  const rows: { key: string; label: string; current: string; cells: string[] }[] = [
    { key: 'period', label: C.rows.period, current: cur.term ? `${cur.period}${C.paren(cur.term)}` : cur.period, cells: plans.map((p) => p.term || nextTerm) },
    { key: 'jobs', label: C.rows.jobs, current: cur.jobs || COMMON[L].none, cells: plans.map((p) => p.jobs || T.same) },
    { key: 'scouts', label: C.rows.scouts, current: cur.scouts || COMMON[L].none, cells: plans.map((p) => p.scouts || T.same) },
    { key: 'extras', label: C.rows.extras, current: COMMON[L].none, cells: plans.map((p) => p.extras || COMMON[L].none) },
    { key: 'price', label: C.rows.price, current: input.currentPrice || COMMON[L].none, cells: plans.map((p) => p.price || COMMON[L].none) },
  ].filter((r) => r.key !== 'extras' || plans.some((p) => p.extras)).filter((r) => r.key !== 'price' || input.currentPrice !== '' || plans.some((p) => p.price));
  const hasPrice = rows.some((r) => r.key === 'price');
  const lead = to ? (input.plans.length > 1 ? T.leadPlans(dYmd(L, to), input.plans.length) : input.plans.length === 1 ? T.leadPlans(dYmd(L, to), 1) : T.lead(dYmd(L, to))) : T.leadManual;
  return (
    <SlideFrame page={page} total={total} sectionLabel={SECTIONS[L].contract} kicker={T.kicker} title={lead} note={hasPrice ? COMMON[L].exTax : undefined} sample={data.sample}>
      <div className="cd-plans rs-fill">
        <div className="table-wrap">
          <table className="consult-table cd-plan-table" style={{ fontSize: 16 }} data-testid="plan-table">
            <thead>
              <tr>
                <th />
                <th>
                  {T.current}
                  <span className="cd-plan-sub">{cur.plan}</span>
                </th>
                {plans.map((p, i) => (
                  <th key={i} className="cd-plan-proposal">
                    {p.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.key} data-row={r.key}>
                  <td className="rs-td-head">{r.label}</td>
                  <td>{r.current}</td>
                  {r.cells.map((v, i) => (
                    <td key={i} className="cd-plan-proposal">
                      {v}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {input.planNote && (
          <div className="rs-comment" data-testid="plan-note">
            {T.note}: {input.planNote}
          </div>
        )}
      </div>
    </SlideFrame>
  );
}
