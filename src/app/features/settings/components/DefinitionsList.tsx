import { DERIVED_DEFINITIONS, derivedFormula, derivedLabel, metricFormula, metricGroupLabel, metricLabel, METRICS } from '../../../../shared/metrics/definitions';
import { targetMetricLabel } from '../../../../shared/schema/targets';
import { t as tSettings } from '../locale';

/** 指標レジストリ（src/shared/metrics/definitions.ts）から生成する定義一覧。docs/指標定義.md と同じ内容 */
export function DefinitionsList() {
  const t = tSettings().help;
  return (
    <>
      <section className="card" id="metrics">
        <div className="card-head">
          <h2>{t.boardMetrics}</h2>
          <span className="lead">{t.metricCount(METRICS.length)}</span>
        </div>
        <div className="table-wrap">
          <table className="data compact" aria-label={t.tableAria}>
            <thead>
              <tr>
                <th>{t.thMetric}</th>
                <th>{t.thGroup}</th>
                <th>{t.thFormula}</th>
                <th>{t.thSource}</th>
                <th>{t.thIndustry}</th>
                <th>{t.thTarget}</th>
              </tr>
            </thead>
            <tbody>
              {METRICS.map((m) => (
                <tr key={m.key} id={`metric-${m.key}`} className="def-row">
                  <td>
                    <b>{metricLabel(m.key)}</b>
                  </td>
                  <td className="small">{metricGroupLabel(m.group)}</td>
                  <td className="small">{metricFormula(m.key)}</td>
                  <td className="small">
                    <code>{m.source}</code>
                  </td>
                  <td className="small">{m.benchMetric ? t.yes : '–'}</td>
                  <td className="small">{m.targetKey ? t.yesWith(targetMetricLabel(m.targetKey)) : '–'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <section className="card" id="derived">
        <div className="card-head">
          <h2>{t.derived}</h2>
        </div>
        <dl className="defs">
          {DERIVED_DEFINITIONS.map((d) => (
            <div key={d.key} className="def-row" id={`derived-${d.key}`}>
              <dt>{derivedLabel(d.key)}</dt>
              <dd>{derivedFormula(d.key)}</dd>
            </div>
          ))}
        </dl>
      </section>
    </>
  );
}
