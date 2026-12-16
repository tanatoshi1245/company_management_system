import { dYmd } from '../../../../../../shared/csDeck/format';
import { SlideFrame } from '../../_shared/SlideFrame';
import { SECTIONS, type SlideProps } from '../../types';
import { ACTIVE_STAGES, OFFER_STAGES, TEXT } from './text';

/**
 * 採用状況の確認: お伺い事項（打ち合わせで聞くこと）と、聞き取った選考の状況（ポジション × 段階 × 人数）・メモ。
 * CS の実際の資料では、聞き取りの枠・質問・表のどれかで出している。数値はマートのものではなく、CS が入れる。
 */
export function Slide({ data, input, page, total }: SlideProps) {
  const L = data.lang;
  const T = TEXT[L];
  const sum = (stages: readonly string[]) => input.selection.filter((r) => stages.includes(r.stage)).reduce((a, r) => a + r.count, 0);
  const active = sum(ACTIVE_STAGES);
  const offer = sum(OFFER_STAGES);
  const lead = input.selection.length ? T.lead(active, offer) : T.leadAsk;
  const heard = input.selection.length > 0 || input.hearingMemo !== '';
  return (
    <SlideFrame page={page} total={total} sectionLabel={SECTIONS[L].review} kicker={T.kicker} title={lead} source={heard ? T.source(input.hearingDate ? dYmd(L, input.hearingDate) : null) : undefined} sample={false}>
      <div className="cd-hearing rs-fill">
        {input.questions.length > 0 && (
          <div className="cd-hearing-block" data-block="questions">
            <div className="cd-col-head cd-col-head--neutral">{T.questions}</div>
            <ol className="cd-questions">
              {input.questions.map((q, i) => (
                <li key={i} className="card-soft cd-point">
                  <span className="num cd-point-no">Q{i + 1}</span>
                  <span className="cd-point-text">{q}</span>
                </li>
              ))}
            </ol>
          </div>
        )}
        {input.selection.length > 0 && (
          <div className="cd-hearing-block" data-block="status">
            <div className="table-wrap">
              <table className="consult-table cd-selection" style={{ fontSize: 16 }}>
                <thead>
                  <tr>
                    {T.columns.map((h) => (
                      <th key={h}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {input.selection.map((r, i) => (
                    <tr key={i}>
                      <td className="rs-td-head">{r.position}</td>
                      <td>{T.stage[r.stage]}</td>
                      <td className="cd-num">{T.people(r.count)}</td>
                      <td>{r.note}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
        {input.hearingMemo && (
          <div className="rs-comment" data-block="memo">
            {T.memo}: {input.hearingMemo}
          </div>
        )}
      </div>
    </SlideFrame>
  );
}
