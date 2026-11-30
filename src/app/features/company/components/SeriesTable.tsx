import { fmtMonthShort } from '../../../../shared/calendar/periods';
import { fmtInt } from '../../../lib/format';
import { tc } from '../../../i18n/common';

/**
 * 2 系列の折れ線の「表で見る」。
 * months = 行のキー（月 `YYYY-MM`。週別 / 日別では区切りの最初の日）。formatX = キーの表示（既定は月「11月」/ "Nov"）、xLabel = 先頭列の見出し（既定は「月」/ "Month"）
 */
export function SeriesTable({ months, cols, ariaLabel, formatX = fmtMonthShort, xLabel }: { months: string[]; cols: { label: string; values: number[] }[]; ariaLabel: string; formatX?: (key: string) => string; xLabel?: string }) {
  return (
    <div className="table-wrap">
      <table className="data compact" aria-label={ariaLabel}>
        <thead>
          <tr>
            <th>{xLabel ?? tc().month}</th>
            {cols.map((c) => (
              <th key={c.label} className="num">
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {months.map((m, i) => (
            <tr key={m}>
              <td className="nowrap">{formatX(m)}</td>
              {cols.map((c) => (
                <td key={c.label} className="num">
                  {fmtInt(c.values[i])}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
