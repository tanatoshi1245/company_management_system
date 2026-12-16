import { dNum, dYmd } from '../../../../../../shared/csDeck/format';
import { SlideFrame } from '../../_shared/SlideFrame';
import { KeyRows } from '../../_shared/parts';
import { CONTRACT_TEXT } from '../_contract';
import { COMMON, SECTIONS, type SlideProps } from '../../types';
import { TEXT } from './text';

/** 採用成功とご更新料（成果報酬・更新）: 現在のご契約 → ご更新後 の帯と、期間内の採用成功の有無・次回の更新料 */
export function Slide({ data, input, page, total }: SlideProps) {
  const L = data.lang;
  const T = TEXT[L];
  const C = CONTRACT_TEXT[L];
  const c = data.company.contract;
  const plan = data.renewal.plan;
  const f = input.fee;
  const period = c.to ? C.range(dYmd(L, c.from), dYmd(L, c.to)) : C.open(dYmd(L, c.from));
  return (
    <SlideFrame page={page} total={total} sectionLabel={SECTIONS[L].contract} kicker={T.kicker} title={T.lead[f.hired]} note={`${T.basis}${f.nextFee ? `${L === 'en' ? '. ' : '。'}${COMMON[L].exTax}` : ''}`} sample={data.sample}>
      <div className="cd-contract rs-fill">
        <div className="cd-contract-cards cd-contract-cards--top">
          <div className="card-soft cd-contract-card" data-card="current">
            <div className="cd-contract-title">{T.current}</div>
            <KeyRows
              rows={[
                [C.rows.period, period],
                [T.hired, T.hiredValue[f.hired]],
              ]}
            />
            <div className="cd-contract-note">{T.system(dNum(L, data.totals.hires))}</div>
          </div>
          <div className="cd-contract-arrow" aria-hidden="true">
            ▶
          </div>
          <div className="card-soft cd-contract-card cd-contract-card--proposal" data-card="next">
            <div className="cd-contract-title">{T.next}</div>
            <KeyRows
              rows={[
                [C.rows.period, plan ? C.range(dYmd(L, plan.nextFrom), dYmd(L, plan.nextTo)) : ''],
                [T.fee, f.nextFee || T.feeUnset],
              ]}
            />
            {f.note && (
              <div className="cd-contract-note">
                {T.note}: {f.note}
              </div>
            )}
          </div>
        </div>
      </div>
    </SlideFrame>
  );
}
