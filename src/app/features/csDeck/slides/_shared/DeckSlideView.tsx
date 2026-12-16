import { forwardRef, memo, useLayoutEffect, useRef, useState } from 'react';
import type { CsDeckTemplateId } from '../../../../../shared/csDeck/schema';
import { TEMPLATES } from '../registry';
import { SlideLangContext } from './SlideFrame';
import type { SlideProps } from '../types';

type Props = SlideProps & { id: CsDeckTemplateId };

/**
 * 1 枚のスライド（1920×1080 の実寸）。複製元: slide_creator の src/app/slides/SlideCanvas.tsx。
 * memo: 入力が同じなら描き直さない（描くたびに SlideFrame の文字の自動調整が走り、何度もレイアウトを測るため）。
 */
export const DeckSlideView = memo(
  forwardRef<HTMLElement, Props>(function DeckSlideView({ id, ...p }, ref) {
    const Slide = TEMPLATES[id];
    return (
      <section ref={ref} className={`dj-slide${id === 'cover' ? ' slide--cover' : ''}`} lang={p.data.lang} data-template={id} data-testid="slide" style={{ width: 1920, height: 1080, position: 'relative' }}>
        <SlideLangContext.Provider value={p.data.lang}>
          <Slide {...p} />
        </SlideLangContext.Provider>
      </section>
    );
  }),
);

/** 置かれた幅に合わせて縮めて出す（16:9 の箱。中身は実寸のスライドを transform で縮める） */
export function ScaledSlide(p: Props & { className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.5);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => {
      const w = el.clientWidth;
      if (w > 0) setScale(w / 1920);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <div ref={box} className={`rs-stage ${p.className ?? ''}`}>
      <div className="rs-stage-inner" style={{ transform: `scale(${scale})` }}>
        <DeckSlideView id={p.id} data={p.data} input={p.input} page={p.page} total={p.total} shown={p.shown} />
      </div>
    </div>
  );
}
