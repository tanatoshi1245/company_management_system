import { dMonth, dNum, dPct, dYmd } from '../../../../../../shared/csDeck/format';
import { SlideFrame } from '../../_shared/SlideFrame';
import { MetricTrend } from '../../_shared/charts';
import { COMMON, SECTIONS, type SlideProps } from '../../types';
import { TEXT } from './text';

const rate1 = (num: number, den: number) => (den > 0 ? Math.round((num / den) * 1000) / 10 : 0);

/** 閲覧・応募の推移: 閲覧数・応募数・応募率・求人掲載数の、月ごとの動き（指標ごとに小さな折れ線） */
export function Slide({ data, page, total }: SlideProps) {
  const L = data.lang;
  const T = TEXT[L];
  const ms = data.months;
  const d = dYmd(L, data.dataDate);
  const source = data.partial ? `${COMMON[L].source(d)}${L === 'en' ? '. ' : '。'}${COMMON[L].partial(dMonth(L, data.month), d)}` : COMMON[L].source(d);
  const charts: { key: keyof typeof T.charts; points: { month: string; value: number }[] }[] = [
    { key: 'views', points: ms.map((r) => ({ month: r.month, value: r.views })) },
    { key: 'apps', points: ms.map((r) => ({ month: r.month, value: r.apps })) },
    { key: 'cvr', points: ms.map((r) => ({ month: r.month, value: rate1(r.apps, r.views) })) },
    { key: 'jobs', points: ms.map((r) => ({ month: r.month, value: r.jobs })) },
  ];
  return (
    <SlideFrame page={page} total={total} sectionLabel={SECTIONS[L].review} kicker={T.kicker(ms.length)} title={T.lead(dMonth(L, data.month), dNum(L, data.cur.views), dNum(L, data.cur.apps), dPct(data.cur.apps, data.cur.views))} source={source} sample={data.sample}>
      <div className="cd-trends rs-fill">
        {charts.map((c) => (
          <div key={c.key} className="chart-panel cd-trend" data-chart={c.key}>
            <div className="cd-trend-head">
              <span className="cd-trend-title">{T.charts[c.key][0]}</span>
              <span className="rs-legend-unit">{T.unit(T.charts[c.key][1])}</span>
            </div>
            <MetricTrend name={T.charts[c.key][0]} unit={T.charts[c.key][1]} points={c.points} lang={L} />
          </div>
        ))}
      </div>
    </SlideFrame>
  );
}
