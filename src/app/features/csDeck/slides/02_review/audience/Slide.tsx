import { dValue, dYm } from '../../../../../../shared/csDeck/format';
import type { CsDeckLang } from '../../../../../../shared/csDeck/schema';
import { audienceLabel, type AudienceBlock } from '../../../csDeckModel';
import { SlideFrame } from '../../_shared/SlideFrame';
import { SECTIONS, type SlideProps } from '../../types';
import { TEXT } from './text';

/** 1 つの切り口（上位 3 つ）。割合は、棒の長さと数値の両方で出す */
function Block({ b, lang }: { b: AudienceBlock; lang: CsDeckLang }) {
  return (
    <div className="cd-aud-block" data-attr={b.type}>
      <div className="cd-aud-label">{audienceLabel(lang, b.type)}</div>
      {b.rows.map((r) => (
        <div key={r.value} className="cd-aud-row">
          <span className="cd-aud-value" data-fit-free>
            {dValue(lang, r.value)}
          </span>
          <span className="cd-aud-bar" aria-hidden="true">
            <span style={{ width: `${Math.max(2, Math.round(r.share * 100))}%` }} />
          </span>
          <span className="cd-aud-share num">{Math.round(r.share * 100)}%</span>
        </div>
      ))}
    </div>
  );
}

function Group({ title, blocks, lang, wide }: { title: string; blocks: AudienceBlock[]; lang: CsDeckLang; wide: boolean }) {
  return (
    <div className="chart-panel cd-aud-group" data-group={title}>
      <div className="cd-trend-title">{title}</div>
      <div className={`cd-aud-grid${wide ? ' wide' : ''}`}>
        {blocks.map((b) => (
          <Block key={b.type} b={b} lang={lang} />
        ))}
      </div>
    </div>
  );
}

/**
 * 閲覧者・応募者の属性: 前金 = 閲覧者と応募者を左右に並べる（狙った人に届いているかを見る）、成果報酬 = 応募者だけ。
 * 切り口は、マートにあるもの（日本語・英語レベル・現住所・年代・現年収・経験職種）。注目点は CS が書く。
 */
export function Slide({ data, input, page, total }: SlideProps) {
  const L = data.lang;
  const T = TEXT[L];
  const a = data.audience;
  const both = data.kind === 'prepaid' && Boolean(a?.viewers.length);
  const first = data.months[0]?.month ?? data.month;
  const source = `${T.range[data.scene](dYm(L, first), dYm(L, data.month))}${L === 'en' ? '. ' : '。'}${T.note}`;
  return (
    <SlideFrame page={page} total={total} sectionLabel={SECTIONS[L].review} kicker={T.kicker[both ? 'prepaid' : 'success']} title={T.lead[both ? 'prepaid' : 'success']} note={source} sample={data.sample}>
      <div className="cd-aud rs-fill">
        <div className={`cd-aud-groups${both ? ' two' : ''}`}>
          {both && a ? <Group title={T.viewers} blocks={a.viewers} lang={L} wide={false} /> : null}
          {a ? <Group title={T.applicants} blocks={a.applicants} lang={L} wide={!both} /> : null}
        </div>
        {input.audienceNotes.length > 0 && (
          <div className="rs-comment" data-testid="audience-notes">
            {T.notes}: {input.audienceNotes.join(L === 'en' ? ' / ' : '　／　')}
          </div>
        )}
      </div>
    </SlideFrame>
  );
}
