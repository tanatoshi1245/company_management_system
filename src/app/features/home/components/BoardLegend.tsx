import type { BoardMeta } from '../../../../shared/schema/board';
import { NO_LOGIN_DAYS } from '../../../../shared/metrics/board';
import { t as tHome } from '../locale';

export function BoardLegend({ meta }: { meta: BoardMeta }) {
  const t = tHome().legend;
  return (
    <div className="board-foot">
      <div className="legend" aria-label={t.label}>
        <span>
          <span className="sw zero" />
          {t.zero(NO_LOGIN_DAYS)}
        </span>
        <span>
          <span className="sw ad" />
          {t.ad}
        </span>
      </div>
      <div>{t.note({ isCurrentMonth: meta.isCurrentMonth, elapsed: meta.bizDays.elapsed, total: meta.bizDays.total, dataDate: meta.dataDate })}</div>
    </div>
  );
}
