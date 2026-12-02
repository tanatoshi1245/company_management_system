import { SlideFrame } from '../../_shared/SlideFrame';
import { ymdJa } from '../../../csDeckModel';
import { SECTIONS, type SlideProps } from '../../types';
import { ACTIVE_STAGES, OFFER_STAGES, TEXT } from './text';

/** 今月の振り返り（選考状況）: 先方へのヒアリングで聞いた、ポジションごとの選考の段階と人数（CS が入力する） */
export function Slide({ data, input, page, total }: SlideProps) {
  const sum = (stages: readonly string[]) => input.selection.filter((r) => stages.includes(r.stage)).reduce((a, r) => a + r.count, 0);
  const active = sum(ACTIVE_STAGES);
  const offer = sum(OFFER_STAGES);
  const lead = active + offer > 0 ? TEXT.lead(active, offer) : TEXT.leadNone;
  return (
    <SlideFrame page={page} total={total} sectionLabel={SECTIONS.review} kicker={TEXT.kicker} title={lead} source={TEXT.source(input.hearingDate ? ymdJa(input.hearingDate) : null)} sample={data.sample}>
      <div className="table-wrap">
        <table className="consult-table cd-selection" style={{ fontSize: 16 }}>
          <thead>
            <tr>
              {TEXT.columns.map((h) => (
                <th key={h}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {input.selection.map((r, i) => (
              <tr key={i}>
                <td className="rs-td-head">{r.position}</td>
                <td>{r.stage}</td>
                <td className="cd-num">{TEXT.people(r.count)}</td>
                <td>{r.note}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </SlideFrame>
  );
}
