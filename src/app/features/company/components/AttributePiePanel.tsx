import { useEffect, useState } from 'react';
import type { AttributeBreakdown } from '../companyModel';
import { ATTRIBUTE_TYPES, type AttributeType } from '../../../../shared/labels';
import { attributeLabel } from '../../../../shared/i18n/labels';
import { PieChart } from '../../../components/charts/PieChart';
import { Segmented } from '../../../components/ui/Segmented';
import { Help } from '../../../components/ui/Help';
import { Skeleton } from '../../../components/ui/Skeleton';
import { tc } from '../../../i18n/common';
import { tp } from '../locale.panels';

/** sent = スカウトを送った会員 / replied = 興味あり返信した会員 / viewed = 求人を閲覧した会員 / applied = 応募した会員 */
export type PieMode = 'sent' | 'replied' | 'viewed' | 'applied';
export const PIE_MODE_LABEL: Record<PieMode, string> = { sent: '送信', replied: '興味あり', viewed: '閲覧', applied: '応募' };
/** 対象の表示名（今の言語）。画面ではこちらを使う（PIE_MODE_LABEL は日本語の値のまま残す） */
export const pieModeLabel = (mode: PieMode): string => tp().pieMode[mode];

/**
 * 会員属性の内訳（同一サイズの円グラフ。属性タブで切替）。
 * modes が 2 つ以上なら 送信 / 興味あり、閲覧 / 応募 のように対象を切り替えられる。内訳は選択期間・選択アカウントで集約済み（属性 API）
 */
export function AttributePiePanel({ title, help, breakdown, range, modes, state = 'ready', initial, onChange, testId }: { title: string; help: string; breakdown: Record<PieMode, Record<string, AttributeBreakdown[]>>; range: string; modes: PieMode[]; state?: 'loading' | 'error' | 'ready'; initial?: string; onChange?: (t: AttributeType) => void; testId: string }) {
  const t0 = tp().attr;
  const c0 = tc();
  const [type, setTypeState] = useState<AttributeType>((ATTRIBUTE_TYPES as readonly string[]).includes(initial ?? '') ? (initial as AttributeType) : 'japanese_level');
  const [mode, setMode] = useState<PieMode>(modes[0]);
  // modes が変わって今の mode が無くなったら先頭に戻す（求人タブ → スカウトタブのように、同じインスタンスが別の対象で使われたとき）
  useEffect(() => {
    if (!modes.includes(mode)) setMode(modes[0]);
  }, [modes, mode]);
  const setType = (t: AttributeType) => {
    setTypeState(t);
    onChange?.(t);
  };
  const rows = modes.includes(mode) ? (breakdown[mode]?.[type] ?? []) : [];
  return (
    <section className="card" aria-label={title} data-testid={testId}>
      <div className="card-head">
        <h2>
          {title} <Help text={help} />
        </h2>
        <span className="lead">{c0.ofPeriod(range)}</span>
        {modes.length > 1 ? <Segmented options={modes.map((m) => ({ key: m, label: pieModeLabel(m) }))} value={mode} onChange={setMode} ariaLabel={t0.modeAria(title)} /> : null}
      </div>
      <div className="tabs" role="tablist" aria-label={t0.tabsAria(title)}>
        {ATTRIBUTE_TYPES.map((t) => (
          <button key={t} type="button" role="tab" aria-selected={type === t} className={type === t ? 'on' : ''} onClick={() => setType(t)}>
            {attributeLabel(t)}
          </button>
        ))}
      </div>
      {state === 'loading' && !rows.length ? (
        <Skeleton variant="tile" />
      ) : state === 'error' && !rows.length ? (
        <div className="empty">{t0.loadError}</div>
      ) : rows.length ? (
        <PieChart rows={rows.map((r) => ({ label: r.value, value: r.count }))} ariaLabel={t0.chartAria(attributeLabel(type), pieModeLabel(mode))} unit={c0.unit.count} />
      ) : (
        <div className="empty">{c0.noDataPeriod}</div>
      )}
    </section>
  );
}
