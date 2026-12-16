import { dMonth, dNum, dPct, dYmd } from '../../../../../../shared/csDeck/format';
import { SlideFrame } from '../../_shared/SlideFrame';
import { COMMON, SECTIONS, type SlideProps } from '../../types';
import { CARDS, TEXT } from './text';

/** 前月比。向き（▲ / ▼）と数値を文字で出す（色だけで伝えない） */
export function delta(cur: number, prev: number): string {
  if (prev <= 0) return '';
  const r = Math.round(((cur - prev) / prev) * 100);
  if (r === 0) return '±0%';
  return `${r > 0 ? '▲ +' : '▼ −'}${Math.abs(r)}%`;
}

/** 今月の実績: 求人掲載数・閲覧数・応募数・スカウト送信数・興味あり返信数と、前月との比較 */
export function Slide({ data, page, total }: SlideProps) {
  const L = data.lang;
  const T = TEXT[L];
  const { cur, prev, partial } = data;
  const m = dMonth(L, data.month);
  const lead = partial ? T.leadPartial(m, dYmd(L, data.dataDate), dNum(L, cur.views), dNum(L, cur.apps)) : T.lead(m, dNum(L, cur.views), dNum(L, cur.apps));
  return (
    <SlideFrame page={page} total={total} sectionLabel={SECTIONS[L].review} kicker={T.kicker(m)} title={lead} source={COMMON[L].source(dYmd(L, data.dataDate))} sample={data.sample}>
      <div className="kpi-grid rs-fill" style={{ gridTemplateColumns: `repeat(${CARDS.length}, 1fr)`, marginBottom: 0 }}>
        {CARDS.map((k) => (
          <div key={k} className="kpi-card rs-kpi rs-edge--neutral" data-kpi={k}>
            <div className="rs-kpi-head">
              <div className="kpi-title">{T.label[k]}</div>
            </div>
            <div className="kpi-big" style={{ fontSize: 44 }}>
              {dNum(L, cur[k])}
              {T.unit[k] && (
                <span className="kpi-unit" style={{ fontSize: 17 }}>
                  {T.unit[k]}
                </span>
              )}
            </div>
            {prev && (
              <div className="kpi-note">
                {/* 途中の月は、1 か月分の前月と比べると小さく見えるので、前月比は出さない */}
                <span className="cd-kpi-prev">{partial ? T.prevPartial(dNum(L, prev[k]), T.unit[k]) : T.prev(dNum(L, prev[k]), T.unit[k])}</span>
                {!partial && delta(cur[k], prev[k]) && (
                  <span className="cd-kpi-delta" data-testid="kpi-delta">
                    {T.mom} {delta(cur[k], prev[k])}
                  </span>
                )}
              </div>
            )}
          </div>
        ))}
      </div>
      <div className="rs-comment" data-testid="kpi-rates">
        {T.rates(dPct(cur.apps, cur.views), dPct(cur.intReply, cur.sent))}
      </div>
    </SlideFrame>
  );
}
