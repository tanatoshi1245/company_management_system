import { useState } from 'react';
import type { CompanyModel } from '../companyModel';
import { DualLineChart } from '../../../components/charts/DualLineChart';
import { SeriesTable } from './SeriesTable';
import { Help } from '../../../components/ui/Help';
import { fmtInt } from '../../../lib/format';
import { tc } from '../../../i18n/common';
import { t as tCompany } from '../locale';
import { trendAxis, trendRange } from './trendAxis';

/** スカウト送信件数と興味あり返信件数（返信日基準）の推移（月別 / 週別 / 日別）。選択期間（マートの窓内。契約期間で切らない）・選択アカウント */
export function ScoutTrendPanel({ m }: { m: CompanyModel }) {
  const [table, setTable] = useState(false);
  const tr = tCompany().trend;
  const c0 = tc();
  const s = m.scoutTrend;
  const axis = trendAxis(m);
  const unit = tr.unitWord[m.grain];
  const lead = m.seriesPending ? tr.loading : s.months.length ? `${trendRange(m, s.months, c0.rangeSep)}${s.truncated ? tr.window : ''}` : tr.noContract;
  return (
    <section className="card" aria-label={tr.scoutTitle}>
      <div className="card-head">
        <h2>
          {tr.scoutTitle} <Help text={tr.scoutHelp(unit)} />
        </h2>
        <span className="lead">{lead}</span>
        <button type="button" className="btn ghost sm" onClick={() => setTable((x) => !x)}>
          {table ? c0.showChart : c0.showTable}
        </button>
      </div>
      {table ? (
        <SeriesTable months={s.months} cols={[{ label: tr.sentShort, values: s.sent }, { label: tr.intReplyShort, values: s.intReply }]} ariaLabel={tr.scoutTableAria} formatX={axis.tip} xLabel={tr.xLabel[m.grain]} />
      ) : (
        <DualLineChart months={s.months} series={[{ key: 'sent', label: tr.sent, values: s.sent, color: '--cat-1' }, { key: 'intReply', label: tr.intReply, values: s.intReply, color: '--cat-2' }]} format={fmtInt} ariaLabel={tr.scoutAria(unit)} partialLast={s.partialLast} formatX={axis.tick} formatTip={axis.tip} />
      )}
    </section>
  );
}
