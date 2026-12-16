import { SlideFrame } from '../../_shared/SlideFrame';
import { SECTIONS, type SlideProps } from '../../types';
import { TEXT } from './text';

/** 求人・スカウトの改善例: 「現在 / ご提案」を並べる（求人タイトル・冒頭の文・スカウトの件名など）。文は CS が書く */
export function Slide({ data, input, page, total }: SlideProps) {
  const L = data.lang;
  const T = TEXT[L];
  return (
    <SlideFrame page={page} total={total} sectionLabel={SECTIONS[L].plan} kicker={T.kicker} title={T.lead} sample={false}>
      <div className="cd-rewrites rs-fill">
        {input.rewrites.map((r, i) => (
          <div key={i} className="cd-rewrite">
            <div className="cd-rewrite-label">{r.label}</div>
            <div className="card-soft cd-rewrite-card">
              <span className="cd-rewrite-tag">{T.before}</span>
              <span className="cd-rewrite-text">{r.before}</span>
            </div>
            <div className="cd-contract-arrow" aria-hidden="true">
              ▶
            </div>
            <div className="card-soft cd-rewrite-card cd-rewrite-card--after">
              <span className="cd-rewrite-tag">{T.after}</span>
              <span className="cd-rewrite-text">{r.after}</span>
            </div>
          </div>
        ))}
      </div>
    </SlideFrame>
  );
}
