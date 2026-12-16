import { SlideFrame } from '../../_shared/SlideFrame';
import { SECTIONS, type SlideProps } from '../../types';
import { TEXT } from './text';

const cols = (n: number) => (n === 4 ? 2 : Math.max(1, n));

/** 今後の取り組み: 施策（すること・時期・目安）と、顧客へのお願い事項。候補は課題から出し、CS が直す */
export function Slide({ data, input, page, total }: SlideProps) {
  const L = data.lang;
  const T = TEXT[L];
  const n = input.strategy.length;
  return (
    <SlideFrame page={page} total={total} sectionLabel={SECTIONS[L].plan} kicker={T.kicker[data.scene]} title={n ? T.lead(n) : T.leadRequests} sample={false}>
      <div className="cd-strategy rs-fill">
        {n > 0 && (
          <div className="step-flow rs-cards rs-fill" style={{ gridAutoFlow: 'row', gridTemplateColumns: `repeat(${cols(n)}, 1fr)` }}>
            {input.strategy.map((a, i) => (
              <div key={i} className={`step-box rs-card${i === 0 ? ' gold' : ''}`} style={n <= 2 ? { alignSelf: 'start', minHeight: 260 } : undefined}>
                <div className="rs-card-head" style={{ justifyContent: 'flex-start', alignItems: 'baseline', gap: 12 }}>
                  <span className="step-no">{String(i + 1).padStart(2, '0')}</span>
                  <div className="rs-card-title">{a.title}</div>
                </div>
                <div className="rs-card-body">{a.action}</div>
                {(a.when || a.goal) && (
                  <div className="rs-effect cd-strategy-meta">
                    {a.when && (
                      <span>
                        <span className="rs-effect-label">{T.when}</span>
                        <span className="rs-effect-text">{a.when}</span>
                      </span>
                    )}
                    {a.goal && (
                      <span>
                        <span className="rs-effect-label">{T.goal}</span>
                        <span className="rs-effect-text">{a.goal}</span>
                      </span>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
        {input.requests.length > 0 && (
          <div className="cd-requests" data-testid="requests">
            <div className="cd-col-head cd-col-head--neutral">{T.requests}</div>
            <ul>
              {input.requests.map((r, i) => (
                <li key={i}>{r}</li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </SlideFrame>
  );
}
