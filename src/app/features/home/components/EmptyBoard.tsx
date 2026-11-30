import { EmptyState } from '../../../components/ui/EmptyState';
import { t as tHome } from '../locale';

export function EmptyBoard({ onClear, hasFilters }: { onClear: () => void; hasFilters: boolean }) {
  const t = tHome().empty;
  return (
    <div className="card">
      <EmptyState
        title={t.title}
        body={hasFilters ? t.withFilters : t.noCompanies}
        action={
          hasFilters ? (
            <button type="button" className="btn" onClick={onClear}>
              {t.clear}
            </button>
          ) : null
        }
      />
    </div>
  );
}
