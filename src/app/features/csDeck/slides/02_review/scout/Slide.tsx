import { dMonth, dNum, dPct, dYmd } from '../../../../../../shared/csDeck/format';
import { SlideFrame } from '../../_shared/SlideFrame';
import { MetricTrend } from '../../_shared/charts';
import { COMMON, SECTIONS, type SlideProps } from '../../types';
import { TEXT } from './text';

const rate1 = (num: number, den: number) => (den > 0 ? Math.round((num / den) * 1000) / 10 : 0);

/** スカウトの実績: 送信数・興味あり返信数・返信率の月ごとの動きと、期間の返信率・同じ業種と種別の中央値・枠の利用 */
export function Slide({ data, page, total }: SlideProps) {
  const L = data.lang;
  const T = TEXT[L];
  const ms = data.months;
  const { sent, intReply } = data.totals;
  const d = dYmd(L, data.dataDate);
  const source = data.partial ? `${COMMON[L].source(d)}${L === 'en' ? '. ' : '。'}${COMMON[L].partial(dMonth(L, data.month), d)}` : COMMON[L].source(d);
  const limit = data.company.scoutLimitMonthly;
  const charts: { key: keyof typeof T.charts; points: { month: string; value: number }[] }[] = [
    { key: 'sent', points: ms.map((r) => ({ month: r.month, value: r.sent })) },
    { key: 'replies', points: ms.map((r) => ({ month: r.month, value: r.intReply })) },
    { key: 'rate', points: ms.map((r) => ({ month: r.month, value: rate1(r.intReply, r.sent) })) },
  ];
  return (
    <SlideFrame page={page} total={total} sectionLabel={SECTIONS[L].review} kicker={T.kicker(ms.length)} title={sent > 0 ? T.lead(dNum(L, sent), dNum(L, intReply), dPct(intReply, sent)) : T.leadNone} source={source} sample={data.sample}>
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
        <div className="cd-scout-cards" data-testid="scout-cards">
          {(
            [
              [T.cards.rate, dPct(intReply, sent), ''],
              [T.cards.bench, data.benchReplyRate === null ? T.cards.none : `${(data.benchReplyRate * 100).toFixed(1)}%`, T.cards.benchNote],
              [T.cards.usage, limit && limit > 0 ? dPct(data.cur.sent, limit, 0) : T.cards.none, limit && limit > 0 ? T.cards.usageNote(dNum(L, data.cur.sent), dNum(L, limit)) : ''],
            ] as [string, string, string][]
          ).map(([label, value, note]) => (
            <div key={label} className="card-soft cd-scout-card">
              <div className="cd-scout-text">
                <span className="cd-scout-label">{label}</span>
                {note && <span className="cd-scout-note">{note}</span>}
              </div>
              <span className="num cd-scout-value">{value}</span>
            </div>
          ))}
        </div>
      </div>
    </SlideFrame>
  );
}
