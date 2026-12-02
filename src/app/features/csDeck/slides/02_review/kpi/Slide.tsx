import { SlideFrame } from '../../_shared/SlideFrame';
import { fmtNum } from '../../_shared/charts';
import { ymdJa } from '../../../csDeckModel';
import { SECTIONS, type SlideProps } from '../../types';
import { CARDS, TEXT } from './text';

const pct1 = (num: number, den: number) => (den > 0 ? `${((num / den) * 100).toFixed(1)}%` : '–');

/** 前月比。向き（▲ / ▼）と数値を文字で出す（色だけで伝えない） */
export function delta(cur: number, prev: number): string {
  if (prev <= 0) return '';
  const r = Math.round(((cur - prev) / prev) * 100);
  if (r === 0) return '±0%';
  return `${r > 0 ? '▲ +' : '▼ −'}${Math.abs(r)}%`;
}

/** 今月の振り返り（数値）: 求人掲載数・閲覧件数・応募件数・スカウト送信数・興味あり返信数と、前月との比較 */
export function Slide({ data, page, total }: SlideProps) {
  const { cur, prev, partial } = data;
  const m = Number(data.month.slice(5, 7));
  const lead = partial ? TEXT.leadPartial(m, Number(data.dataDate.slice(8, 10)), fmtNum(cur.views), fmtNum(cur.apps)) : TEXT.lead(m, fmtNum(cur.views), fmtNum(cur.apps));
  return (
    <SlideFrame page={page} total={total} sectionLabel={SECTIONS.review} kicker={TEXT.kicker(m)} title={lead} source={TEXT.source(ymdJa(data.dataDate))} sample={data.sample}>
      <div className="kpi-grid rs-fill" style={{ gridTemplateColumns: `repeat(${CARDS.length}, 1fr)`, marginBottom: 0 }}>
        {CARDS.map((k) => (
          <div key={k.key} className="kpi-card rs-kpi rs-edge--neutral" data-kpi={k.key}>
            <div className="rs-kpi-head">
              <div className="kpi-title">{k.label}</div>
            </div>
            <div className="kpi-big" style={{ fontSize: 44 }}>
              {fmtNum(cur[k.key])}
              <span className="kpi-unit" style={{ fontSize: 17 }}>
                {k.unit}
              </span>
            </div>
            {prev && (
              <div className="kpi-note">
                {/* 途中の月は、1 か月分の前月と比べると小さく見えるので、前月比は出さない */}
                <span className="cd-kpi-prev">{partial ? TEXT.prevPartial(fmtNum(prev[k.key]), k.unit) : TEXT.prev(fmtNum(prev[k.key]), k.unit)}</span>
                {!partial && delta(cur[k.key], prev[k.key]) && (
                  <span className="cd-kpi-delta" data-testid="kpi-delta">
                    {TEXT.mom} {delta(cur[k.key], prev[k.key])}
                  </span>
                )}
              </div>
            )}
          </div>
        ))}
      </div>
      <div className="rs-comment" data-testid="kpi-rates">
        {TEXT.rates(pct1(cur.apps, cur.views), pct1(cur.intReply, cur.sent))}
      </div>
    </SlideFrame>
  );
}
