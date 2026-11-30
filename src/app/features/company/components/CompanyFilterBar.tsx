import type { CompanyDetailResponse } from '../../../../shared/schema/company';
import { addDays, fmtMonthJa, startOfWeek } from '../../../../shared/calendar/periods';
import { MAX_DAY_RANGE, type Grain } from '../../../../shared/calendar/buckets';
import { companyTypeLabel } from '../../../../shared/i18n/labels';
import { FilterChip, FilterGroup, FilterPanel } from '../../../components/ui/FilterPanel';
import { Segmented } from '../../../components/ui/Segmented';
import { fmtMdRange, fmtYmd } from '../../../lib/format';
import { tc } from '../../../i18n/common';
import { t as tCompany } from '../locale';
import { dateWindow, isPresetActive, periodLength, periodPresets, shiftPeriod, type PeriodSelection } from '../companyModel';

/** 期間の変更（URL に書く差分）。grain を変えるときは dfrom / dto を空にして既定（直近 12 週 / 直近 30 日）に戻す */
export interface PeriodPatch {
  grain?: Grain;
  from?: string;
  to?: string;
  dfrom?: string;
  dto?: string;
}

/** 窓（min〜max）に掛かる週（月曜始まり）の一覧。新しい順。start / end は窓で切る */
export function weekOptions(min: string, max: string): { key: string; start: string; end: string }[] {
  const out: { key: string; start: string; end: string }[] = [];
  for (let s = startOfWeek(max); addDays(s, 6) >= min; s = addDays(s, -7)) {
    const e = addDays(s, 6);
    out.push({ key: s, start: s < min ? min : s, end: e > max ? max : e });
  }
  return out;
}

/**
 * 企業詳細の絞り込みパネル（ヘッダの下。スクロールしても画面の上に残る）。
 * 左から固定の順・固定の幅で: 期間の粒度（月別 / 週別 / 日別）→ 期間（前へ・開始・終了・次へ）→ アカウント（複数アカウントの企業だけ）→ クイック選択。
 * 粒度を切り替えても、粒度のボタン・期間の入力・アカウントの位置は動かない（期間の入力は同じ幅の枠に、月 / 週のプルダウンか日付の入力を入れ替える。2026-11-30 ユーザー指示）。
 * 下段に、表示中の期間の要約・選択中の条件（アカウント / 求人 / 掲載中のみ。✕ で外す）・リセット
 */
export function CompanyFilterBar({ d, sel, onPeriod, onAccount, jobLabel, onClearJob, liveOnly, onClearLive, onReset, isDefault }: { d: CompanyDetailResponse; sel: PeriodSelection; onPeriod: (patch: PeriodPatch) => void; onAccount: (account: string) => void; jobLabel: string | null; onClearJob: () => void; liveOnly: boolean; onClearLive: () => void; onReset: () => void; isDefault: boolean }) {
  const t = tCompany();
  const f = t.filter;
  const h = t.head;
  const c0 = tc();
  const months = [...d.meta.months].reverse();
  const multi = d.accounts.length > 1;
  const accountOptions = [{ key: '', label: h.accountAll }, ...d.accounts.map((a) => ({ key: a.type, label: companyTypeLabel(a.type), title: a.profiles.map((p) => `${p.name ?? p.id}${p.lang ? `（${p.lang}）` : ''}`).join(' / ') }))];
  const win = dateWindow(d);
  const weeks = sel.grain === 'week' ? weekOptions(win.min, win.max) : [];
  const fromWeek = startOfWeek(sel.dfrom);
  const toWeek = startOfWeek(sel.dto);
  const weekEnd = (key: string) => {
    const e = addDays(key, 6);
    return e > win.max ? win.max : e;
  };
  const prev = shiftPeriod(d, sel, -1);
  const next = shiftPeriod(d, sel, 1);
  const presets = periodPresets(d, sel.grain);
  const presetLabel = (key: string, n: number) => (key === 'contract' ? f.preset.contract : sel.grain === 'month' ? f.preset.month(n) : sel.grain === 'week' ? f.preset.week(n) : f.preset.day(n));
  const range = sel.grain === 'month' ? (sel.from === sel.to ? fmtMonthJa(sel.from) : `${fmtMonthJa(sel.from)}${c0.rangeSep}${fmtMonthJa(sel.to)}`) : `${fmtYmd(sel.dfrom)}${c0.rangeSep}${fmtYmd(sel.dto)}`;
  const accountLabel = sel.account ? companyTypeLabel(sel.account) : '';
  return (
    <FilterPanel
      ariaLabel={f.aria}
      sticky
      testId="company-filter"
      summary={f.summary(range, periodLength(d, sel), f.lenUnit[sel.grain])}
      chips={
        <>
          {sel.account ? <FilterChip label={`${f.account}: ${accountLabel}`} onRemove={() => onAccount('')} removeLabel={f.removeAccount} /> : null}
          {jobLabel ? <FilterChip label={f.job(jobLabel)} onRemove={onClearJob} removeLabel={f.removeJob} /> : null}
          {liveOnly ? <FilterChip label={f.liveOnly} onRemove={onClearLive} removeLabel={f.removeLive} /> : null}
        </>
      }
      actions={
        <button type="button" className="btn ghost sm" onClick={onReset} disabled={isDefault} title={f.resetTitle}>
          {f.reset}
        </button>
      }
    >
      <FilterGroup label={f.grain}>
        <Segmented
          options={[
            { key: 'month', label: h.grain.month },
            { key: 'week', label: h.grain.week },
            { key: 'day', label: h.grain.day, title: h.dayLimit(MAX_DAY_RANGE) },
          ]}
          value={sel.grain}
          onChange={(g) => onPeriod({ grain: g, dfrom: '', dto: '' })}
          ariaLabel={h.grain.aria}
        />
      </FilterGroup>
      <FilterGroup label={f.period}>
        <div className="fp-period" data-grain={sel.grain}>
          <button type="button" className="step" aria-label={f.prev} title={f.prev} disabled={!prev} onClick={() => (prev ? onPeriod(prev) : undefined)}>
            ‹
          </button>
          {sel.grain === 'month' ? (
            <>
              <select className="ctl" value={sel.from} onChange={(e) => onPeriod({ from: e.target.value, to: e.target.value > sel.to ? e.target.value : sel.to })} aria-label={h.fromMonth}>
                {months.map((m) => (
                  <option key={m} value={m}>
                    {fmtMonthJa(m)}
                  </option>
                ))}
              </select>
              <span className="sep">{c0.rangeSep}</span>
              <select className="ctl" value={sel.to} onChange={(e) => onPeriod({ from: e.target.value < sel.from ? e.target.value : sel.from, to: e.target.value })} aria-label={h.toMonth}>
                {months.map((m) => (
                  <option key={m} value={m}>
                    {fmtMonthJa(m)}
                  </option>
                ))}
              </select>
            </>
          ) : sel.grain === 'week' ? (
            <>
              <select className="ctl" value={fromWeek} onChange={(e) => onPeriod({ dfrom: e.target.value, dto: e.target.value > toWeek ? weekEnd(e.target.value) : sel.dto })} aria-label={h.fromWeek}>
                {weeks.map((w) => (
                  <option key={w.key} value={w.key}>
                    {`${w.start.slice(0, 4)}/${fmtMdRange(w.start, w.end)}`}
                  </option>
                ))}
              </select>
              <span className="sep">{c0.rangeSep}</span>
              <select className="ctl" value={toWeek} onChange={(e) => onPeriod({ dto: weekEnd(e.target.value), dfrom: e.target.value < fromWeek ? e.target.value : sel.dfrom })} aria-label={h.toWeek}>
                {weeks.map((w) => (
                  <option key={w.key} value={w.key}>
                    {`${w.start.slice(0, 4)}/${fmtMdRange(w.start, w.end)}`}
                  </option>
                ))}
              </select>
            </>
          ) : (
            <>
              <input type="date" className="ctl" value={sel.dfrom} min={win.min} max={win.max} aria-label={h.fromDay} title={h.dayLimit(MAX_DAY_RANGE)} onChange={(e) => (e.target.value ? onPeriod({ dfrom: e.target.value, dto: e.target.value > sel.dto ? e.target.value : sel.dto }) : undefined)} />
              <span className="sep">{c0.rangeSep}</span>
              <input type="date" className="ctl" value={sel.dto} min={win.min} max={win.max} aria-label={h.toDay} title={h.dayLimit(MAX_DAY_RANGE)} onChange={(e) => (e.target.value ? onPeriod({ dto: e.target.value, dfrom: e.target.value < sel.dfrom ? e.target.value : sel.dfrom }) : undefined)} />
            </>
          )}
          <button type="button" className="step" aria-label={f.next} title={f.next} disabled={!next} onClick={() => (next ? onPeriod(next) : undefined)}>
            ›
          </button>
        </div>
      </FilterGroup>
      {multi ? (
        <FilterGroup label={f.account}>
          <Segmented options={accountOptions} value={sel.account} onChange={onAccount} ariaLabel={h.accountAria} />
        </FilterGroup>
      ) : null}
      <FilterGroup label={f.quick} grow>
        <div className="fp-presets">
          {presets.map((p) => (
            <button key={p.key} type="button" className={`chip${isPresetActive(sel, p) ? ' on' : ''}`} aria-pressed={isPresetActive(sel, p)} onClick={() => onPeriod(sel.grain === 'month' ? { from: p.from, to: p.to } : { dfrom: p.dfrom, dto: p.dto })}>
              {presetLabel(p.key, p.n)}
            </button>
          ))}
        </div>
      </FilterGroup>
    </FilterPanel>
  );
}
