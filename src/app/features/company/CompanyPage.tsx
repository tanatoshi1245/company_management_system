import { useEffect, useMemo } from 'react';
import { z } from 'zod';
import type { PageProps } from '../../router';
import { useSession } from '../../lib/session';
import { useResource } from '../../lib/useResource';
import { useUrlState } from '../../lib/urlState';
import { setCompanyView } from '../../lib/companyView';
import { Link, navigate } from '../../router';
import { Skeleton } from '../../components/ui/Skeleton';
import { Notice } from '../../components/ui/Notice';
import { EmptyState } from '../../components/ui/EmptyState';
import { AttributesResponseSchema, CompanyDetailResponseSchema, JobsResponseSchema, SeriesResponseSchema } from '../../../shared/schema/company';
import { ApiError } from '../../lib/api';
import { fmtMonthShort } from '../../../shared/calendar/periods';
import { companyTypeLabel } from '../../../shared/i18n/labels';
import { buildBreakdown, cvRate, resolvePeriod, useCompanyModel, type CompanyTab } from './companyModel';
import { CompanyHeader } from './components/CompanyHeader';
import { CompanyFilterBar, type PeriodPatch } from './components/CompanyFilterBar';
import { CompanyTabs } from './components/CompanyTabs';
import { SummaryPanel } from './components/SummaryPanel';
import { ViewsAppsPanel } from './components/ViewsAppsPanel';
import { ScoutTrendPanel } from './components/ScoutTrendPanel';
import { AttributePiePanel } from './components/AttributePiePanel';
import { ScoutUnusedPanel } from './components/ScoutUnusedPanel';
import { CompanyLinks } from './components/CompanyLinks';
import { ScoutTextPanel } from './components/ScoutTextPanel';
import { JobsTablePanel, jobLabelOf } from './components/JobsTablePanel';
import { JobConditionsPanel } from './components/JobConditionsPanel';
import { SelectionPanel } from './components/SelectionPanel';
import { fmtInt, fmtYmd } from '../../lib/format';
import { tc } from '../../i18n/common';
import { t as tCompany } from './locale';

const Ym = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).or(z.literal('')).default('');
const Ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).or(z.literal('')).default('');
const UrlSchema = z.object({
  from: Ym,
  to: Ym,
  /** 期間の粒度: 空 = 月別 / week = 週別 / day = 日別（2026-11-30〜） */
  grain: z.enum(['', 'week', 'day']).default(''),
  /** 週別 / 日別の期間（日付）。空 = 既定（直近 12 週 / 直近 30 日） */
  dfrom: Ymd,
  dto: Ymd,
  account: z.string().default(''),
  attr: z.string().default(''),
  tab: z.enum(['jobs', 'scout', 'selection']).or(z.literal('')).default(''),
  job: z.string().regex(/^(\d{1,12}|direct)$/).or(z.literal('')).default(''),
  /** 求人の表: 1 = 掲載中の求人のみ */
  live: z.enum(['', '1']).default(''),
});
const URL_DEFAULTS: z.infer<typeof UrlSchema> = { from: '', to: '', grain: '', dfrom: '', dto: '', account: '', attr: '', tab: '', job: '', live: '' };

const stateOf = (r: { data: unknown; error: Error | null; refreshing: boolean }): 'loading' | 'error' | 'ready' => (r.error ? 'error' : !r.data || r.refreshing ? 'loading' : 'ready');

/**
 * 企業詳細: ヘッダ（契約期間・契約残・最終ログインのカード）→ 絞り込みパネル（期間の粒度 月別 / 週別 / 日別・期間・アカウント種別。位置は固定で、スクロールしても上に残る）→ タブ（求人の実績 / スカウトの実績 / 選考状況）。
 * 求人の実績タブ: 実績カード → 閲覧と応募の推移 → 誰が求人を見ているか（閲覧 / 応募）→ 求人ごとの表（求人フィルタ・掲載中のみ。選ぶと同じタブと選考状況がその求人の分に）。
 * スカウトの実績タブ: 実績カード → 送信と興味あり返信の推移 → 誰にスカウトを送っているか（送信 / 興味あり）→ スカウト未利用状況 → NotebookLM 用のスカウト文面データ（ScoutTextPanel。選んでいる期間・アカウントに送った文面だけ）。
 * 選考状況タブ: 面接調整中 → 採用 の 6 枚。
 * 月別: 詳細本体は period の終了月（to）で取得し、期間・アカウント・求人の切替は再取得せずにブラウザで計算する（属性の内訳と求人の表だけ別 API）。
 * 週別 / 日別（2026-11-30〜）: 期間は日付（dfrom〜dto）。カードと推移は /series（日次マート）、属性と求人の表は同じ API に日付を渡す。
 * 契約時の目標との比較（TargetVsActualPanel）は 2026-10-27 から非表示（ファイルは残す）
 */
export default function CompanyPage({ params }: PageProps) {
  const { me, meta } = useSession();
  const t = tCompany();
  const c0 = tc();
  const [url, setUrl] = useUrlState(UrlSchema, URL_DEFAULTS);
  const id = params.id ?? '';
  // 週別 / 日別では月の指定（to）は使わず、詳細本体は当月で取る
  const to = (url.grain === '' ? url.to : '') || meta?.month || null;
  const tab = (url.tab || 'jobs') as CompanyTab;
  const res = useResource(to && /^\d{1,12}$/.test(id) ? `/api/companies/${id}?month=${to}` : null, CompanyDetailResponseSchema, { ttlMs: 5 * 60_000 });
  const sel = useMemo(() => (res.data ? resolvePeriod(res.data, url) : null), [res.data, url]);
  // 表示中の期間・アカウント種別を、左のレールの AI メニューへ引き継ぐ（離れたら消す）
  useEffect(() => {
    setCompanyView(sel ? { companyId: id, from: sel.from, to: sel.to, account: sel.account } : null);
    return () => setCompanyView(null);
  }, [id, sel]);
  const dated = sel !== null && sel.grain !== 'month';
  const acct = sel?.account ? `&account=${encodeURIComponent(sel.account)}` : '';
  // 属性・求人の API は 月（YYYY-MM）か 日付（YYYY-MM-DD）のどちらでも受ける
  const base = sel ? `from=${dated ? sel.dfrom : sel.from}&to=${dated ? sel.dto : sel.to}${acct}` : null;
  const jobs = useResource(base ? `/api/companies/${id}/jobs?${base}${sel?.job ? `&job=${sel.job}` : ''}` : null, JobsResponseSchema, { ttlMs: 5 * 60_000 });
  const series = useResource(sel && dated ? `/api/companies/${id}/series?from=${sel.dfrom}&to=${sel.dto}&grain=${sel.grain}${acct}${sel.job ? `&job=${sel.job}` : ''}` : null, SeriesResponseSchema, { ttlMs: 5 * 60_000 });
  const model = useCompanyModel(res.data, sel, jobs.data, series.data);
  // 属性: 求人タブ（閲覧 / 応募）は求人フィルタ付き、スカウトタブは求人なし。求人未選択なら同じ URL（取得は 1 回）
  const attrsJobs = useResource(base ? `/api/companies/${id}/attributes?${base}${sel?.job ? `&job=${sel.job}` : ''}` : null, AttributesResponseSchema, { ttlMs: 5 * 60_000 });
  const attrsAll = useResource(base ? `/api/companies/${id}/attributes?${base}` : null, AttributesResponseSchema, { ttlMs: 5 * 60_000 });
  const breakdownJobs = useMemo(() => buildBreakdown(attrsJobs.data), [attrsJobs.data]);
  const breakdownAll = useMemo(() => buildBreakdown(attrsAll.data), [attrsAll.data]);
  useEffect(() => {
    if (res.data) document.title = t.docTitle(res.data.company.name);
    return () => {
      document.title = c0.docTitle;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [res.data]);
  const notFound = useMemo(() => res.error instanceof ApiError && res.error.status === 404, [res.error]);
  if (!/^\d{1,12}$/.test(id) || notFound) {
    return <EmptyState title={t.notFoundTitle} body={t.notFoundBody} action={<button type="button" className="btn" onClick={() => navigate('/')}>{t.backToBoard}</button>} />;
  }
  if (res.error) return <Notice tone="error">{res.error.message}</Notice>;
  if (!res.data || !model || !sel) {
    return (
      <>
        <Skeleton variant="tile" />
        <Skeleton variant="row" rows={6} />
      </>
    );
  }
  const d = res.data;
  const tt = model.totals;
  // CV 率（応募件数 ÷ 閲覧件数）。週別 / 日別の読み込み中と、閲覧 0 件のときは出さない
  const cvr = model.seriesPending ? null : cvRate(tt.apps, tt.views);
  const jobLabel = sel.job ? jobLabelOf(model.jobRow, sel.job) : null;
  const accountLabel = sel.account ? companyTypeLabel(sel.account) : '';
  const accountNote = sel.account ? t.accountNote(accountLabel) : '';
  const range = dated ? `${fmtYmd(sel.dfrom)}${c0.rangeSep}${fmtYmd(sel.dto)}${t.grainNote[sel.grain]}` : `${fmtMonthShort(sel.from)}${c0.rangeSep}${fmtMonthShort(sel.to)}`;
  const leadBase = tt.months.length || model.seriesPending ? t.leadCum(range, accountNote, tt.truncated) : t.leadEmpty(range, accountNote);
  const attrHelp = (what: string) => t.attrHelp(range, what, accountLabel, jobLabel);
  const setJob = (job: string) => setUrl({ job });
  /** 期間の変更。月別: 既定（開始 = 契約開始月、終了 = 当月）と同じ値は URL から外す。粒度を変えたら日付の指定は消す */
  const onPeriod = (p: PeriodPatch) => {
    const patch: Partial<typeof url> = {};
    const grain = p.grain ?? sel.grain;
    if (p.grain !== undefined) {
      patch.grain = p.grain === 'month' ? '' : p.grain;
      patch.dfrom = '';
      patch.dto = '';
    }
    if (grain === 'month') {
      const to2 = p.to ?? sel.to;
      const from2 = p.from ?? sel.from;
      if (p.from !== undefined || p.to !== undefined) {
        patch.from = from2 === resolvePeriod(d, { from: '', to: to2, account: '' }).from ? '' : from2;
        patch.to = to2 === (meta?.month ?? '') ? '' : to2;
      }
    } else {
      if (p.dfrom !== undefined) patch.dfrom = p.dfrom;
      if (p.dto !== undefined) patch.dto = p.dto;
    }
    setUrl(patch);
  };
  return (
    <div className={res.refreshing ? 'visually-dim' : ''}>
      <CompanyHeader d={d} />
      <CompanyLinks companyId={id} deck={Boolean(meta?.csDeck)} />
      <CompanyFilterBar
        d={d}
        sel={sel}
        onPeriod={onPeriod}
        onAccount={(a) => setUrl({ account: a })}
        jobLabel={jobLabel}
        onClearJob={() => setJob('')}
        liveOnly={url.live === '1'}
        onClearLive={() => setUrl({ live: '' })}
        onReset={() => setUrl({ from: '', to: '', grain: '', dfrom: '', dto: '', account: '', job: '', live: '' })}
        isDefault={!(url.from || url.to || url.grain || url.dfrom || url.dto || url.account || url.job || url.live)}
      />
      <CompanyTabs value={tab} onChange={(t2) => setUrl({ tab: t2 === 'jobs' ? '' : t2 })} />
      {series.error && dated ? <Notice tone="warn">{series.error.message}</Notice> : null}
      {/* タブごとに key を付けて別インスタンスにする（同じ構成の AttributePiePanel が使い回され、求人タブの 閲覧 / 応募 の選択がスカウトタブに残るのを防ぐ） */}
      {tab === 'jobs' ? (
        <div key="jobs" className="stack" role="tabpanel" id="co-panel-jobs" aria-labelledby="co-tab-jobs">
          <SummaryPanel
            title={t.jobs.title}
            help={t.jobs.help(sel.grain)}
            lead={`${leadBase}${jobLabel ? t.leadJob(jobLabel) : ''}`}
            testId="summary-jobs"
            cols="five"
            stats={[
              { key: 'jobs', label: t.jobs.stat.jobs, value: tt.jobsDistinct, unit: t.unit.count, zero: tt.jobsDistinct === 0 },
              { key: 'views', label: t.jobs.stat.views, value: tt.views, unit: t.unit.count, zero: tt.views === 0 && !model.seriesPending },
              { key: 'apps', label: t.jobs.stat.apps, value: tt.apps, unit: t.unit.count, zero: tt.apps === 0 && !model.seriesPending },
              { key: 'cvr', label: t.jobs.stat.cvr, value: cvr, display: cvr === null ? undefined : (cvr * 100).toFixed(1), unit: '%', note: t.jobs.cvrNote(fmtInt(tt.apps), fmtInt(tt.views)) },
              { key: 'hiresApp', label: t.jobs.stat.hiresApp, value: tt.hiresApp, unit: t.unit.people },
            ]}
          />
          <ViewsAppsPanel m={model} jobLabel={jobLabel} />
          <div className="grid-2">
            <AttributePiePanel title={t.pieViewsTitle} help={attrHelp(t.attrWhatJobs)} breakdown={breakdownJobs} range={range} modes={['viewed', 'applied']} state={stateOf(attrsJobs)} testId="pie-views" />
            <JobConditionsPanel jobs={jobs.data} state={stateOf(jobs)} errorCode={jobs.error instanceof ApiError ? jobs.error.code : jobs.error ? 'error' : null} range={range} selected={sel.job} />
          </div>
          <JobsTablePanel jobs={jobs.data} state={stateOf(jobs)} errorCode={jobs.error instanceof ApiError ? jobs.error.code : jobs.error ? 'error' : null} selected={sel.job} onSelect={setJob} range={range} dataDate={d.meta.dataDate} liveOnly={url.live === '1'} onLiveOnly={(v) => setUrl({ live: v ? '1' : '' })} />
        </div>
      ) : tab === 'scout' ? (
        <div key="scout" className="stack" role="tabpanel" id="co-panel-scout" aria-labelledby="co-tab-scout">
          <SummaryPanel
            title={t.scout.title}
            help={t.scout.help(sel.grain, d.company.limits.scout === null ? t.scout.limitNotSet : t.scout.limitN(fmtInt(d.company.limits.scout)))}
            lead={`${leadBase}${jobLabel ? t.leadJobNoScout : ''}`}
            testId="summary-scout"
            stats={[
              { key: 'sent', label: t.scout.stat.sent, value: tt.sent, unit: t.unit.count, zero: tt.sent === 0 && !model.seriesPending },
              { key: 'intReply', label: t.scout.stat.intReply, value: tt.intReply, unit: t.unit.count },
              { key: 'inSel', label: t.scout.stat.inSel, value: tt.inSel, unit: t.unit.people },
              { key: 'hiresScout', label: t.scout.stat.hiresScout, value: tt.hiresScout, unit: t.unit.people },
            ]}
          />
          <div className="grid-2">
            <ScoutTrendPanel m={model} />
            <AttributePiePanel title={t.pieScoutTitle} help={attrHelp(t.attrWhatScout)} breakdown={breakdownAll} range={range} modes={['sent', 'replied']} state={stateOf(attrsAll)} initial={url.attr} onChange={(a) => setUrl({ attr: a === 'japanese_level' ? '' : a })} testId="pie-scout" />
          </div>
          <ScoutUnusedPanel rows={d.scoutUnused} />
          {/* NotebookLM の連携（文面データ +「NotebookLM で開く」）は、見られる人にだけ（/api/me の notebook = Worker の変数 NOTEBOOK_ALLOWED_EMAILS）。ほかの人には API も 404 */}
          {/* 一覧に出す文面は、上で選んでいる期間（月別 = 開始月の 1 日〜終了月の末日、週別 / 日別 = その日付）とアカウントに送ったものだけ（2026-12-25 ユーザー指示） */}
          {me?.notebook ? <ScoutTextPanel companyId={id} canEdit={Boolean(me.canEdit)} from={sel.dfrom} to={sel.dto} account={sel.account} range={range} accountNote={accountNote} /> : null}
        </div>
      ) : (
        <div key="selection" className="stack" role="tabpanel" id="co-panel-selection" aria-labelledby="co-tab-selection">
          <SelectionPanel selection={model.selection} lead={leadBase} jobLabel={jobLabel} />
        </div>
      )}
    </div>
  );
}
