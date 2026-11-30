import { useState } from 'react';
import type { CompanyModel } from '../companyModel';
import { DualLineChart } from '../../../components/charts/DualLineChart';
import { SeriesTable } from './SeriesTable';
import { Help } from '../../../components/ui/Help';
import { fmtInt } from '../../../lib/format';
import { tc } from '../../../i18n/common';
import { t as tCompany } from '../locale';
import { trendAxis, trendRange } from './trendAxis';

/** 閲覧件数と応募件数の推移（月別 / 週別 / 日別の実績。累積ではない）。選択期間（マートの窓内。契約期間で切らない）・選択アカウント。求人選択時はその求人 */
export function ViewsAppsPanel({ m, jobLabel }: { m: CompanyModel; jobLabel?: string | null }) {
  const [table, setTable] = useState(false);
  const t = tCompany();
  const tr = t.trend;
  const c0 = tc();
  const v = m.viewsApps;
  const axis = trendAxis(m);
  const unit = tr.unitWord[m.grain];
  const lead = m.seriesPending ? tr.loading : v.months.length ? `${trendRange(m, v.months, c0.rangeSep)}${v.truncated ? tr.window : ''}${jobLabel ? t.leadJob(jobLabel) : ''}` : tr.noContract;
  return (
    <section className="card" aria-label={tr.viewsTitle}>
      <div className="card-head">
        <h2>
          {tr.viewsTitle} <Help text={tr.viewsHelp(unit)} />
        </h2>
        <span className="lead">{lead}</span>
        <button type="button" className="btn ghost sm" onClick={() => setTable((x) => !x)}>
          {table ? c0.showChart : c0.showTable}
        </button>
      </div>
      {table ? (
        <SeriesTable months={v.months} cols={[{ label: tr.viewsShort, values: v.views }, { label: tr.appsShort, values: v.apps }]} ariaLabel={tr.viewsTableAria} formatX={axis.tip} xLabel={tr.xLabel[m.grain]} />
      ) : (
        <DualLineChart months={v.months} series={[{ key: 'views', label: tr.views, values: v.views, color: '--cat-1' }, { key: 'apps', label: tr.apps, values: v.apps, color: '--cat-2' }]} format={fmtInt} ariaLabel={tr.viewsAria(unit)} partialLast={v.partialLast} formatX={axis.tick} formatTip={axis.tip} />
      )}
    </section>
  );
}
