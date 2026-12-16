import { SlideFrame } from '../../_shared/SlideFrame';
import { SECTIONS, type SlideProps } from '../../types';
import { TEXT } from './text';

/** 施策・オプションの効果: 実施した施策（名前・時期）と、その結果。Hot Job は入力欄で取り込める。結果の文は CS が書く */
export function Slide({ data, input, page, total }: SlideProps) {
  const L = data.lang;
  const T = TEXT[L];
  return (
    <SlideFrame page={page} total={total} sectionLabel={SECTIONS[L].review} kicker={T.kicker} title={T.lead(input.options.length)} sample={false}>
      <div className="table-wrap">
        <table className="consult-table cd-options" style={{ fontSize: 16 }}>
          <thead>
            <tr>
              {T.columns.map((h) => (
                <th key={h}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {input.options.map((r, i) => (
              <tr key={i}>
                <td className="rs-td-head">{r.name}</td>
                <td className="cd-nowrap">{r.when}</td>
                <td>{r.result}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </SlideFrame>
  );
}
