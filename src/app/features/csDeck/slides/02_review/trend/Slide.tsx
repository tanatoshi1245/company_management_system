import { SlideFrame } from '../../_shared/SlideFrame';
import { fmtNum, MetricTrend } from '../../_shared/charts';
import { ymdJa } from '../../../csDeckModel';
import { SECTIONS, type SlideProps } from '../../types';
import { CHARTS, TEXT } from './text';

/** 今月の振り返り（推移）: 閲覧・応募・スカウト送信・興味あり返信の、月ごとの動き（指標ごとに小さな折れ線） */
export function Slide({ data, page, total }: SlideProps) {
  const m = Number(data.month.slice(5, 7));
  const d = ymdJa(data.dataDate);
  const source = data.partial ? `${TEXT.source(d)}。${TEXT.partial(m, d)}` : TEXT.source(d);
  return (
    <SlideFrame page={page} total={total} sectionLabel={SECTIONS.review} kicker={TEXT.kicker(data.trend.length)} title={TEXT.lead(m, fmtNum(data.cur.apps), fmtNum(data.cur.intReply))} source={source} sample={data.sample}>
      <div className="cd-trends rs-fill">
        {CHARTS.map((c) => (
          <div key={c.key} className="chart-panel cd-trend">
            <div className="cd-trend-head">
              <span className="cd-trend-title">{c.label}</span>
              <span className="rs-legend-unit">単位：{c.unit}</span>
            </div>
            <MetricTrend name={c.label} unit={c.unit} points={data.trend.map((r) => ({ month: r.month, value: r[c.key] }))} />
          </div>
        ))}
      </div>
    </SlideFrame>
  );
}
