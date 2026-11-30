import type { CompanyDetailResponse } from '../../../../shared/schema/company';
import { NO_LOGIN_DAYS, isNoLogin } from '../../../../shared/metrics/board';
import { addDays, fmtMonthJa, startOfWeek } from '../../../../shared/calendar/periods';
import { MAX_DAY_RANGE, type Grain } from '../../../../shared/calendar/buckets';
import { companyTypeLabel, contractPlanLabel, contractSourceLabel, contractStateLabel, industrySourceLabel, planSourceLabel } from '../../../../shared/i18n/labels';
import { trv } from '../../../../shared/i18n/values';
import { Badge } from '../../../components/ui/Badge';
import { Segmented } from '../../../components/ui/Segmented';
import { Link } from '../../../router';
import { fmtDaysLeft, fmtInt, fmtMdRange, fmtYmd } from '../../../lib/format';
import { tc } from '../../../i18n/common';
import { t as tCompany } from '../locale';
import { dateWindow, type PeriodSelection } from '../companyModel';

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
 * 企業ページのヘッダ: 名前・状態・種別・契約体系・業種・プラン・アカウント・ID、期間（粒度 月別 / 週別 / 日別 と 開始〜終了）とアカウント種別の切替、
 * その下にカード 3 枚（契約期間 / 契約残 / 最終ログイン）
 */
export function CompanyHeader({ d, sel, onPeriod, onAccount }: { d: CompanyDetailResponse; sel: PeriodSelection; onPeriod: (patch: PeriodPatch) => void; onAccount: (account: string) => void }) {
  const t = tCompany();
  const h = t.head;
  const c0 = tc();
  const c = d.company;
  const stateTone = c.state === 'active' ? 'good' : c.state === 'ending_30d' || c.state === 'ended_recent' ? 'warn' : c.state === 'ended' ? 'bad' : 'neutral';
  const noLogin = isNoLogin(c);
  const soon = c.contract.daysToEnd !== null && c.contract.daysToEnd >= 0 && c.contract.daysToEnd <= 60;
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
  return (
    <header className="co-head card">
      <div className="co-head-top">
        <div className="co-title">
          <div className="breadcrumb">
            <Link to={`/?month=${d.meta.month}`}>{t.breadcrumbBoard}</Link> / {t.breadcrumbCompany}
          </div>
          <h1>{c.name}</h1>
          <div className="co-chips">
            <Badge tone={stateTone}>{contractStateLabel(c.state)}</Badge>
            <Badge tone="navy">{companyTypeLabel(c.type)}</Badge>
            <span className="chip-text" data-testid="contract-plan" title={h.contractPlanTitle(contractSourceLabel(c.contractSrc), c.contractSrcDate, c.service)}>
              {contractPlanLabel(c.contractPlan)}
            </span>
            {multi ? (
              <span className="chip-text" data-testid="accounts-chip" title={d.accounts.map((a) => `${companyTypeLabel(a.type)}: ${a.profiles.map((p) => p.name ?? p.id).join(' / ')}`).join('\n')}>
                {h.accounts(d.accounts.length, d.accounts.map((a) => companyTypeLabel(a.type)).join('・'))}
              </span>
            ) : null}
            <span className="chip-text" title={h.industrySrc(industrySourceLabel(c.indSrc))}>
              {c.ind}
            </span>
            {c.plan ? (
              <span className="chip-text" title={h.planSrc(planSourceLabel(c.planSrc))}>
                {trv(c.plan)}
              </span>
            ) : null}
            <span className="chip-text muted">ID {c.id}</span>
          </div>
        </div>
        <div className="co-head-actions">
          <div className="field period" role="group" aria-label={h.period}>
            <span>{h.period}</span>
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
          </div>
          {multi ? (
            <div className="field" role="group" aria-label={h.account}>
              <span>{h.account}</span>
              <Segmented options={accountOptions} value={sel.account} onChange={onAccount} ariaLabel={h.accountAria} />
            </div>
          ) : null}
        </div>
      </div>
      <div className="co-cards" aria-label={h.cardsAria}>
        <div className="stat" data-stat="contractPeriod">
          <span className="t">{h.contractPeriod}</span>
          <span className="v num period">
            {fmtYmd(c.contract.from)} <span className="u">{c0.rangeSep}</span> {c.contract.to ? fmtYmd(c.contract.to) : h.noEnd}
          </span>
        </div>
        <div className={`stat${soon ? ' soon' : ''}`} data-stat="daysToEnd">
          <span className="t">{h.daysToEnd}</span>
          <span className="v num">{fmtDaysLeft(c.contract.daysToEnd)}</span>
        </div>
        <div className={`stat${noLogin ? ' zero' : ''}`} data-stat="lastLogin" title={h.loginTitle(d.meta.loginAvailableFrom, NO_LOGIN_DAYS, fmtInt(c.login.days30))}>
          <span className="t">{h.lastLogin}</span>
          <span className="v num">{c.login.last ? fmtYmd(c.login.last) : h.noRecord}</span>
        </div>
      </div>
    </header>
  );
}
