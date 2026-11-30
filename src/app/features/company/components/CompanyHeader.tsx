import type { CompanyDetailResponse } from '../../../../shared/schema/company';
import { NO_LOGIN_DAYS, isNoLogin } from '../../../../shared/metrics/board';
import { companyTypeLabel, contractPlanLabel, contractSourceLabel, contractStateLabel, industrySourceLabel, planSourceLabel } from '../../../../shared/i18n/labels';
import { trv } from '../../../../shared/i18n/values';
import { Badge } from '../../../components/ui/Badge';
import { Link } from '../../../router';
import { fmtDaysLeft, fmtInt, fmtYmd } from '../../../lib/format';
import { tc } from '../../../i18n/common';
import { t as tCompany } from '../locale';

/**
 * 企業ページのヘッダ: 名前・状態・種別・契約体系・業種・プラン・アカウント・ID、その下にカード 3 枚（契約期間 / 契約残 / 最終ログイン）。
 * 期間（粒度・開始〜終了）とアカウント種別の切替は、すぐ下の絞り込みパネル（CompanyFilterBar）に置く（2026-11-30〜）
 */
export function CompanyHeader({ d }: { d: CompanyDetailResponse }) {
  const t = tCompany();
  const h = t.head;
  const c0 = tc();
  const c = d.company;
  const stateTone = c.state === 'active' ? 'good' : c.state === 'ending_30d' || c.state === 'ended_recent' ? 'warn' : c.state === 'ended' ? 'bad' : 'neutral';
  const noLogin = isNoLogin(c);
  const soon = c.contract.daysToEnd !== null && c.contract.daysToEnd >= 0 && c.contract.daysToEnd <= 60;
  const multi = d.accounts.length > 1;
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
