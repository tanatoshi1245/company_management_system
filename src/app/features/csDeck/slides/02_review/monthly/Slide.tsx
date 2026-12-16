import type { DeckMonth } from '../../../../../../shared/csDeck/insights';
import { dMonth, dNum, dPct, dYm, dYmd } from '../../../../../../shared/csDeck/format';
import { SlideFrame } from '../../_shared/SlideFrame';
import { COMMON, SECTIONS, type SlideProps } from '../../types';
import { TEXT } from './text';

/**
 * 月別の実績: 期間（契約の開始月〜対象月。長い契約は直近 12 か月）の月別の表 + 合計 + 月平均。横に契約の内容。
 * CS の実際の資料の中心になっている表（求人数・閲覧・応募・応募率・スカウト送信・返信・返信率・母集団形成数）。
 */
export function Slide({ data, page, total }: SlideProps) {
  const L = data.lang;
  const T = TEXT[L];
  const ms = data.months;
  const n = ms.length;
  const sum = (f: (r: DeckMonth) => number) => ms.reduce((a, r) => a + f(r), 0);
  const tot = { views: data.totals.views, apps: data.totals.apps, sent: data.totals.sent, replies: data.totals.intReply, hires: data.totals.hires };
  const avg = (v: number) => (n ? dNum(L, Math.round((v / n) * 10) / 10) : '–');
  // 行: 名前 / 月ごとの値 / 合計 / 月平均。率の「合計」は、合計どうしの割り算（月の率の平均ではない）
  const rows: { key: string; label: string; cells: string[]; total: string; average: string; strong?: boolean }[] = [
    { key: 'jobs', label: T.rows.jobs, cells: ms.map((r) => dNum(L, r.jobs)), total: '–', average: avg(sum((r) => r.jobs)) },
    { key: 'views', label: T.rows.views, cells: ms.map((r) => dNum(L, r.views)), total: dNum(L, tot.views), average: avg(tot.views) },
    { key: 'apps', label: T.rows.apps, cells: ms.map((r) => dNum(L, r.apps)), total: dNum(L, tot.apps), average: avg(tot.apps) },
    { key: 'cvr', label: T.rows.cvr, cells: ms.map((r) => dPct(r.apps, r.views)), total: dPct(tot.apps, tot.views), average: dPct(tot.apps, tot.views) },
    { key: 'sent', label: T.rows.sent, cells: ms.map((r) => dNum(L, r.sent)), total: dNum(L, tot.sent), average: avg(tot.sent) },
    { key: 'replies', label: T.rows.replies, cells: ms.map((r) => dNum(L, r.intReply)), total: dNum(L, tot.replies), average: avg(tot.replies) },
    { key: 'replyRate', label: T.rows.replyRate, cells: ms.map((r) => dPct(r.intReply, r.sent)), total: dPct(tot.replies, tot.sent), average: dPct(tot.replies, tot.sent) },
    { key: 'pool', label: T.rows.pool, cells: ms.map((r) => dNum(L, r.apps + r.intReply)), total: dNum(L, tot.apps + tot.replies), average: avg(tot.apps + tot.replies), strong: true },
    { key: 'hires', label: T.rows.hires, cells: ms.map((r) => dNum(L, r.hires)), total: dNum(L, tot.hires), average: avg(tot.hires) },
  ];
  const c = data.company;
  const contract = [
    `${T.period} ${dYmd(L, c.contract.from)} ${T.open} ${c.contract.to ? dYmd(L, c.contract.to) : ''}`.trim(),
    c.jobLimit === null ? '' : T.jobLimit(dNum(L, c.jobLimit)),
    c.scoutLimit === null ? '' : c.scoutLimitPeriod === 'month' ? T.scoutMonth(dNum(L, c.scoutLimit)) : T.scoutContract(dNum(L, c.scoutLimit)),
  ].filter(Boolean);
  const d = dYmd(L, data.dataDate);
  const notes = [COMMON[L].source(d), data.partial ? COMMON[L].partial(dMonth(L, data.month), d) : '', data.truncated && ms[0] ? COMMON[L].from(dYm(L, ms[0].month)) : ''].filter(Boolean).join(L === 'en' ? '. ' : '。');
  return (
    <SlideFrame page={page} total={total} sectionLabel={SECTIONS[L].review} kicker={T.kicker} title={T.lead(n, dNum(L, tot.apps + tot.replies), dNum(L, tot.apps), dNum(L, tot.replies))} source={notes} sample={data.sample}>
      <div className="cd-monthly-wrap rs-fill">
        <div className="cd-monthly-contract" data-testid="monthly-contract">
          <span className="cd-monthly-contract-label">{T.contract}</span>
          {contract.map((t) => (
            <span key={t} className="cd-monthly-contract-item">
              {t}
            </span>
          ))}
        </div>
        <div className="table-wrap">
          <table className="consult-table cd-monthly" data-testid="monthly-table">
            <thead>
              <tr>
                <th />
                {ms.map((r, i) => (
                  <th key={r.month} className="cd-num">
                    {i === 0 || r.month.endsWith('-01') ? dYm(L, r.month) : dMonth(L, r.month)}
                    {data.partial && r.month === data.month ? '*' : ''}
                  </th>
                ))}
                <th className="cd-num cd-monthly-sum">{T.total}</th>
                <th className="cd-num cd-monthly-sum">{T.average}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.key} data-row={r.key} className={r.strong ? 'cd-monthly-strong' : undefined}>
                  <td className="rs-td-head">{r.label}</td>
                  {r.cells.map((v, i) => (
                    <td key={i} className="cd-num">
                      {v}
                    </td>
                  ))}
                  <td className="cd-num cd-monthly-sum">{r.total}</td>
                  <td className="cd-num cd-monthly-sum">{r.average}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="cd-monthly-note">{T.poolNote}</div>
      </div>
    </SlideFrame>
  );
}
