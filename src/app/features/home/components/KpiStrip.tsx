import { kpiLabel, type KpiTile } from '../../../../shared/metrics/board';
import { contractKindLabel } from '../../../../shared/i18n/labels';
import { fmtInt, fmtRate } from '../../../lib/format';
import { t as tHome } from '../locale';

/** ポートフォリオの KPI タイル（4 枚）。見出しと数字、その下に契約体系（左 = 広告掲載 / 右 = 成功報酬）の内訳 */
export function KpiStrip({ tiles, onPick, active }: { tiles: KpiTile[]; onPick: (t: KpiTile) => void; active: string | null }) {
  const t = tHome().kpi;
  const fmt = (tile: KpiTile, v: number | null) => (v === null ? '–' : tile.unit === 'rate' ? fmtRate(v) : t.companies(v));
  return (
    <div className="kpi-strip" role="group" aria-label={t.groupLabel}>
      {tiles.map((tile) => (
        <button key={tile.key} type="button" className="kpi" onClick={() => onPick(tile)} aria-pressed={active === tile.key} disabled={!tile.filter} title={tile.split.unknown > 0 ? t.unknownPlan(tile.split.unknown) : undefined}>
          <span className="t">{kpiLabel(tile)}</span>
          <span className={`v ${tile.tone === 'bad' || tile.tone === 'warn' ? tile.tone : ''}`}>
            {tile.unit === 'rate' ? fmtRate(tile.value) : fmtInt(tile.value)}
            {tile.unit === 'count' && t.unit ? <span className="u">{t.unit}</span> : null}
            {tile.rate !== undefined ? <span className="u">{t.rate(fmtRate(tile.rate))}</span> : null}
          </span>
          <span className="split" aria-label={t.splitLabel}>
            <span className="cell ad">
              <span className="k">{contractKindLabel('ad')}</span>
              <span className="v2 num">{fmt(tile, tile.split.ad)}</span>
            </span>
            <span className="cell success">
              <span className="k">{contractKindLabel('success')}</span>
              <span className="v2 num">{fmt(tile, tile.split.success)}</span>
            </span>
          </span>
        </button>
      ))}
    </div>
  );
}
