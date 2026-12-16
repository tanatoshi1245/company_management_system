import { SlideFrame } from '../../_shared/SlideFrame';
import { Steps } from '../../_shared/parts';
import { SECTIONS, type SlideProps } from '../../types';
import { TEXT } from './text';

/** 求人リフレッシュのご案内（定型）: 手順 2 つと注意点 2 つ。成果報酬企業向けの定例の資料の定番 */
export function Slide({ data, page, total }: SlideProps) {
  const L = data.lang;
  const T = TEXT[L];
  return (
    <SlideFrame page={page} total={total} sectionLabel={SECTIONS[L].guide} kicker={T.kicker} title={T.lead} sample={false}>
      <div className="cd-guide rs-fill">
        <Steps steps={T.steps} />
        <div className="cd-requests">
          <div className="cd-col-head cd-col-head--warn">{T.cautions}</div>
          <ul>
            {T.notes.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        </div>
      </div>
    </SlideFrame>
  );
}
