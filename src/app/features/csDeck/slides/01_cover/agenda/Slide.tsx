import { TEMPLATE_NAME } from '../../../../../../shared/csDeck/presets';
import { SlideFrame } from '../../_shared/SlideFrame';
import { SECTIONS, type SlideProps } from '../../types';
import { TEXT } from './text';

/** アジェンダ: 資料に入っているスライドの名前を、順に並べる（表紙とアジェンダ自身は除く） */
export function Slide({ data, page, total, shown = [] }: SlideProps) {
  const L = data.lang;
  const items = shown.filter((id) => id !== 'cover' && id !== 'agenda');
  return (
    <SlideFrame page={page} total={total} sectionLabel={SECTIONS[L].review} kicker={TEXT[L].kicker} title={TEXT[L].lead(items.length)} sample={false}>
      <ol className="cd-agenda rs-fill" style={{ gridTemplateRows: `repeat(${Math.ceil(items.length / 2)}, auto)` }}>
        {items.map((id, i) => (
          <li key={id} className="card-soft cd-agenda-item">
            <span className="num cd-point-no">{String(i + 1).padStart(2, '0')}</span>
            <span className="cd-agenda-name">{TEMPLATE_NAME[id][L]}</span>
          </li>
        ))}
      </ol>
    </SlideFrame>
  );
}
