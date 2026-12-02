import { SlideFrame } from '../../_shared/SlideFrame';
import { SECTIONS, type SlideProps } from '../../types';
import { TEXT } from './text';

function Column({ title, tone, items }: { title: string; tone: 'good' | 'warn'; items: string[] }) {
  return (
    <div className="cd-col" data-col={tone}>
      <div className={`cd-col-head cd-col-head--${tone}`}>{title}</div>
      <div className="cd-col-items">
        {items.length ? (
          items.map((t, i) => (
            <div key={i} className={`card-soft rs-card rs-edge--${tone} cd-point`}>
              <span className="num cd-point-no">{String(i + 1).padStart(2, '0')}</span>
              <span className="cd-point-text">{t}</span>
            </div>
          ))
        ) : (
          <div className="cd-point-none">{TEXT.none}</div>
        )}
      </div>
    </div>
  );
}

/** 今月の振り返り（まとめ）: 良かった点と改善できる点を左右に並べる（候補は数値から出し、CS が直す） */
export function Slide({ data, input, page, total }: SlideProps) {
  const lead = input.good.length && input.improve.length ? TEXT.lead : input.good.length ? TEXT.leadGoodOnly : TEXT.leadImproveOnly;
  return (
    <SlideFrame page={page} total={total} sectionLabel={SECTIONS.review} kicker={TEXT.kicker} title={lead} sample={data.sample}>
      <div className="cd-cols rs-fill">
        <Column title={TEXT.good} tone="good" items={input.good} />
        <Column title={TEXT.improve} tone="warn" items={input.improve} />
      </div>
    </SlideFrame>
  );
}
