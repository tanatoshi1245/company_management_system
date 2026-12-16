import { dYmd } from '../../../../../../shared/csDeck/format';
import { SlideFrame } from '../../_shared/SlideFrame';
import { KeyRows } from '../../_shared/parts';
import { CONTRACT_TEXT, currentContract } from '../_contract';
import { COMMON, SECTIONS, type SlideProps } from '../../types';
import { TEXT } from './text';

/** 現在のご契約条件（成果報酬・更新）: 左 = ご利用内容（プラン・期間・枠。マートの値）、右 = 料金の条件（料率・下限額・お支払い・更新時の料金。CS が入れる） */
export function Slide({ data, input, page, total }: SlideProps) {
  const L = data.lang;
  const T = TEXT[L];
  const C = CONTRACT_TEXT[L];
  const cur = currentContract(data);
  const to = data.company.contract.to;
  const t = input.terms;
  const fees: [string, string][] = [
    [T.rows.rate, t.rate],
    [T.rows.minFee, t.minFee],
    [T.rows.payment, t.payment],
    [T.rows.renewalFee, t.renewalFee],
  ];
  const hasFees = fees.some(([, v]) => v !== '');
  return (
    <SlideFrame page={page} total={total} sectionLabel={SECTIONS[L].contract} kicker={T.kicker} title={to ? T.lead(dYmd(L, to)) : T.leadOpen} note={hasFees ? COMMON[L].exTax : undefined} sample={data.sample}>
      <div className={`cd-terms rs-fill${hasFees ? ' two' : ''}`}>
        <div className="card-soft cd-contract-card" data-card="basics">
          <div className="cd-contract-title">{T.basics}</div>
          <KeyRows
            rows={[
              [C.rows.plan, cur.plan],
              [C.rows.period, cur.term ? `${cur.period}${C.paren(cur.term)}` : cur.period],
              [C.rows.jobs, cur.jobs],
              [C.rows.scouts, cur.scouts],
            ]}
          />
        </div>
        {hasFees && (
          <div className="card-soft cd-contract-card cd-contract-card--proposal" data-card="fees">
            <div className="cd-contract-title">{T.fees}</div>
            <KeyRows rows={fees} />
          </div>
        )}
      </div>
    </SlideFrame>
  );
}
