import { COMPANY_TABS, type CompanyTab } from '../companyModel';
import { tp } from '../locale.panels';

/** 企業詳細のタブ（求人の実績 / スカウトの実績 / 選考状況）。ヘッダのカードの下に同じ幅で横並び。表示名は今の言語（locale.panels.ts の tabs。キーは COMPANY_TABS の key） */
export function CompanyTabs({ value, onChange }: { value: CompanyTab; onChange: (t: CompanyTab) => void }) {
  const t0 = tp();
  return (
    <nav className="co-tabs" role="tablist" aria-label={t0.tabsAria}>
      {COMPANY_TABS.map((t) => (
        <button key={t.key} type="button" role="tab" id={`co-tab-${t.key}`} aria-selected={value === t.key} aria-controls={`co-panel-${t.key}`} className={value === t.key ? 'on' : ''} onClick={() => onChange(t.key)}>
          {t0.tabs[t.key]}
        </button>
      ))}
    </nav>
  );
}
