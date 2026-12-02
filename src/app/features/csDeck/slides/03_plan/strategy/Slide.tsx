import { addMonths } from '../../../../../../shared/calendar/periods';
import { SlideFrame } from '../../_shared/SlideFrame';
import { SECTIONS, type SlideProps } from '../../types';
import { TEXT } from './text';

const cols = (n: number) => (n === 4 ? 2 : n);

/** 来月に向けて: 取り組むこと（施策・具体的な動き・目安）。候補は改善できる点から出し、CS が直す */
export function Slide({ data, input, page, total }: SlideProps) {
  const next = Number(addMonths(data.month, 1).slice(5, 7));
  const n = input.strategy.length;
  return (
    <SlideFrame page={page} total={total} sectionLabel={SECTIONS.plan} kicker={TEXT.kicker(next)} title={TEXT.lead(next, n)} sample={false}>
      <div className="step-flow rs-cards rs-fill" style={{ gridAutoFlow: 'row', gridTemplateColumns: `repeat(${cols(n)}, 1fr)` }}>
        {input.strategy.map((a, i) => (
          <div key={i} className={`step-box rs-card${i === 0 ? ' gold' : ''}`} style={n <= 2 ? { alignSelf: 'start', minHeight: 300 } : undefined}>
            <div className="rs-card-head" style={{ justifyContent: 'flex-start', alignItems: 'baseline', gap: 12 }}>
              <span className="step-no">{String(i + 1).padStart(2, '0')}</span>
              <div className="rs-card-title">{a.title}</div>
            </div>
            <div className="rs-card-body">{a.action}</div>
            {a.goal && (
              <div className="rs-effect">
                <span className="rs-effect-label">{TEXT.goal}</span>
                <span className="rs-effect-text">{a.goal}</span>
              </div>
            )}
          </div>
        ))}
      </div>
    </SlideFrame>
  );
}
