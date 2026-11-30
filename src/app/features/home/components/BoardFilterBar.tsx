import { useEffect, useRef, useState } from 'react';
import { isDefaultTypeFilter, NO_OWNER_KEY, type BoardFilters, type EndingFilter, type YesNo } from '../../../../shared/metrics/board';
import { endingLabel, ENDING_OPTIONS, yesNoLabel } from '../../../../shared/metrics/board';
import { COMPANY_TYPES, CONTRACT_PLANS, RARE_CONTRACT_PLANS } from '../../../../shared/labels';
import { companyTypeLabel, contractPlanLabel } from '../../../../shared/i18n/labels';
import { trv } from '../../../../shared/i18n/values';
import { tc } from '../../../i18n/common';
import { Chip } from '../../../components/ui/Chip';
import { useStickyHeight } from '../../../components/ui/FilterPanel';
import { Icon } from '../../../components/ui/Icon';
import { t as tHome } from '../locale';

interface Props {
  filters: BoardFilters;
  onChange: (patch: Partial<BoardFilters>) => void;
  owners: { key: string; label: string; name: string; count: number }[];
  types: { key: string; count: number }[];
  plans: { key: string; count: number }[];
  mineCount: number;
  activeCount: number;
  onClear: () => void;
}

/** 複数選択のプルダウン（チェックボックス付き）。外側のクリック・Esc で閉じる。スカウト未利用の登録ページでも使う */
export function MultiPick({ label, ariaLabel, options, value, onChange, isDefault = value.length === 0 }: { label: string; ariaLabel: string; options: { key: string; label: string; title?: string; count: number }[]; value: string[]; onChange: (v: string[]) => void; /** 既定の選択なら件数と強調を出さない（企業種別の既定 = DA と RPO 以外） */ isDefault?: boolean }) {
  const ref = useRef<HTMLDetailsElement>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: Event) => {
      const el = ref.current;
      if (el && !el.contains(e.target as Node)) el.open = false;
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && ref.current) ref.current.open = false;
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);
  return (
    <details className="industry-pick" ref={ref} onToggle={(e) => setOpen((e.currentTarget as HTMLDetailsElement).open)}>
      <summary>
        <span className={`chip ${isDefault ? '' : 'on'}`} aria-label={tc().filterBy(ariaLabel)}>
          {label}
          {isDefault ? '' : ` ${value.length}`}
          <Icon name="chevronDown" size={14} />
        </span>
      </summary>
      <div className="industry-pop" role="group" aria-label={ariaLabel}>
        {options.map((o) => (
          <label key={o.key} title={o.title}>
            <input type="checkbox" checked={value.includes(o.key)} onChange={(e) => onChange(e.target.checked ? [...value, o.key] : value.filter((x) => x !== o.key))} />
            <span>{o.label}</span>
            <span className="cnt">{o.count}</span>
          </label>
        ))}
      </div>
    </details>
  );
}

/** 固定のフィルタ行（契約中の企業が対象）。担当=自分・CS 担当・企業種別・契約体系・契約終了・検索。状態は URL に保持される */
export function BoardFilterBar(p: Props) {
  // 絞り込み行の高さを書き出し、表の見出しをそのすぐ下に固定する（表はページ全体のスクロールで見る）
  const barRef = useStickyHeight<HTMLDivElement>('--board-sticky-top');
  const [q, setQ] = useState(p.filters.q);
  useEffect(() => setQ(p.filters.q), [p.filters.q]);
  useEffect(() => {
    const timer = setTimeout(() => {
      if (q !== p.filters.q) p.onChange({ q });
    }, 150);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);
  const c = tc();
  const t = tHome().filter;
  const typeCount = new Map(p.types.map((x) => [x.key, x.count]));
  const typeIsDefault = isDefaultTypeFilter(p.filters.type);
  // 不明・NW は稀なので 0 件なら選択肢に出さない（既定の選択に含まれるので、選択中でも 0 件なら出さない。RPO を足して既定以外になっても同じ）。件数は他のフィルタを通った企業で数える（連動）
  const typeOptions = COMPANY_TYPES.filter((k) => (k !== '不明' && k !== 'NW') || typeCount.get(k)).map((k) => ({ key: k, label: companyTypeLabel(k), count: typeCount.get(k) ?? 0 }));
  // 契約体系（企業種別マスターの契約プラン）。導入金不明・社内・不明は 0 件なら出さない（選択中なら残す）
  const planCount = new Map(p.plans.map((x) => [x.key, x.count]));
  const planOptions = CONTRACT_PLANS.filter((k) => !RARE_CONTRACT_PLANS.has(k) || planCount.get(k) || p.filters.plan.includes(k)).map((k) => ({ key: k as string, label: contractPlanLabel(k), count: planCount.get(k) ?? 0 }));
  // 担当が未設定の選択肢（キーは (未設定) のまま、表示名だけ言語に従う）
  const ownerOptions = p.owners.map((o) => (o.key === NO_OWNER_KEY ? { key: o.key, label: trv(o.label), title: trv(o.name), count: o.count } : { key: o.key, label: o.label, title: o.name, count: o.count }));
  return (
    <div className="sticky-bar" role="search" aria-label={c.filter} ref={barRef}>
      <Chip label={c.mineOnly} on={p.filters.mine} onClick={() => p.onChange({ mine: !p.filters.mine })} count={p.mineCount} disabled={p.mineCount === 0 && !p.filters.mine} title={p.mineCount === 0 ? t.mineNone : t.mineTitle} icon={<Icon name="filter" size={14} />} />
      <MultiPick label={c.csOwner} ariaLabel={c.csOwner} options={ownerOptions} value={p.filters.owner} onChange={(owner) => p.onChange({ owner })} />
      <MultiPick label={c.companyType} ariaLabel={c.companyType} options={typeOptions} value={p.filters.type} onChange={(type) => p.onChange({ type })} isDefault={typeIsDefault} />
      <MultiPick label={c.contractPlan} ariaLabel={c.contractPlan} options={planOptions} value={p.filters.plan} onChange={(plan) => p.onChange({ plan })} />
      <div className="field">
        <label htmlFor="f-ending">{t.ending}</label>
        <select id="f-ending" className="ctl" value={p.filters.ending ?? ''} onChange={(e) => p.onChange({ ending: (e.target.value || null) as EndingFilter | null })}>
          <option value="">{c.all}</option>
          {ENDING_OPTIONS.map((k) => (
            <option key={k} value={k}>
              {endingLabel(k)}
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <label htmlFor="f-jobs">{t.jobs}</label>
        <select id="f-jobs" className="ctl" value={p.filters.jobs ?? ''} onChange={(e) => p.onChange({ jobs: (e.target.value || null) as YesNo | null })}>
          <option value="">{c.all}</option>
          <option value="yes">{yesNoLabel('yes')}</option>
          <option value="no">{yesNoLabel('no')}</option>
        </select>
      </div>
      <div className="field">
        <label htmlFor="f-sent">{t.sent}</label>
        <select id="f-sent" className="ctl" value={p.filters.sent ?? ''} onChange={(e) => p.onChange({ sent: (e.target.value || null) as YesNo | null })}>
          <option value="">{c.all}</option>
          <option value="yes">{yesNoLabel('yes')}</option>
          <option value="no">{yesNoLabel('no')}</option>
        </select>
      </div>
      <input id="f-q" type="search" className="ctl" placeholder={t.searchName} aria-label={t.searchName} value={q} onChange={(e) => setQ(e.target.value)} />
      <span className="spacer" />
      {p.activeCount > 0 ? (
        <button type="button" className="btn ghost sm" onClick={p.onClear}>
          <Icon name="close" size={14} /> {c.clearN(p.activeCount)}
        </button>
      ) : null}
    </div>
  );
}
