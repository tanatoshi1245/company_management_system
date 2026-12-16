import { dNum, dPct, dYm } from '../../../../../../shared/csDeck/format';
import { JOBS_ROWS } from '../../../csDeckModel';
import { SlideFrame } from '../../_shared/SlideFrame';
import { SECTIONS, type SlideProps } from '../../types';
import { TEXT } from './text';

/** 求人別の実績: 求人ごとの閲覧数・応募数・応募率（閲覧の多い順）。成果報酬企業向け（求人の多い人材紹介会社）の資料の定番 */
export function Slide({ data, page, total }: SlideProps) {
  const L = data.lang;
  const T = TEXT[L];
  const all = (data.jobs ?? []).filter((j) => !j.direct);
  const rows = all.slice(0, JOBS_ROWS);
  const first = data.months[0]?.month ?? data.month;
  const source = `${T.range[data.scene](dYm(L, first), dYm(L, data.month))}${L === 'en' ? '. ' : '。'}${T.note}`;
  return (
    <SlideFrame page={page} total={total} sectionLabel={SECTIONS[L].review} kicker={T.kicker} title={all.length > rows.length ? T.lead(all.length, rows.length) : T.leadAll(all.length)} note={source} sample={data.sample}>
      <div className="table-wrap">
        <table className="consult-table cd-jobs" style={{ fontSize: 15 }} data-testid="jobs-slide-table">
          <thead>
            <tr>
              <th>{T.columns[0]}</th>
              <th>{T.columns[1]}</th>
              <th className="cd-num">{T.columns[2]}</th>
              <th className="cd-num">{T.columns[3]}</th>
              <th className="cd-num">{T.columns[4]}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key}>
                <td className="cd-num cd-jobs-id">{r.key}</td>
                <td className="rs-td-head cd-jobs-title" data-fit-free>
                  {r.title}
                  {r.hot ? <span className="cd-jobs-hot">{T.hot}</span> : null}
                </td>
                <td className="cd-num">{dNum(L, r.views)}</td>
                <td className="cd-num">{dNum(L, r.apps)}</td>
                <td className="cd-num">{dPct(r.apps, r.views)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </SlideFrame>
  );
}
