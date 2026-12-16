import { SlideFrame } from '../../_shared/SlideFrame';
import { SECTIONS, type SlideProps } from '../../types';
import { TEXT } from './text';

/** 注力求人へのサポートのご案内（定型）: 無料のサポート 4 つ */
export function Slide({ data, page, total }: SlideProps) {
  const L = data.lang;
  const T = TEXT[L];
  return (
    <SlideFrame page={page} total={total} sectionLabel={SECTIONS[L].guide} kicker={T.kicker} title={T.lead} sample={false}>
      <div className="rs-cards rs-fill" style={{ gridTemplateColumns: 'repeat(2, 1fr)' }}>
        {T.items.map(([title, body], i) => (
          <div key={title} className="card-soft rs-card rs-edge--neutral">
            <div className="rs-card-head">
              <div className="rs-card-title">
                <span className="num cd-point-no" style={{ marginRight: 10 }}>
                  {String(i + 1).padStart(2, '0')}
                </span>
                {title}
              </div>
              <span className="rs-tone rs-tone--good">{T.free}</span>
            </div>
            <div className="rs-card-body">{body}</div>
          </div>
        ))}
      </div>
    </SlideFrame>
  );
}
