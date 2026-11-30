import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import App from '../../src/app/App';
import { clearResourceCache } from '../../src/app/lib/useResource';
import { MockBqClient } from '../../src/worker/bq/mockClient';
import { loadBoardCore, mergeBoard } from '../../src/worker/services/boardService';
import { loadAttributes, loadCompanyCore, loadJobs, loadSeries, mergeCompanyDetail } from '../../src/worker/services/companyService';
import { DEFAULT_DAYS, DEFAULT_WEEKS, periodPresets, resolveDateRange, resolvePeriod, shiftPeriod } from '../../src/app/features/company/companyModel';
import { filterJobRows } from '../../src/app/features/company/components/JobsTablePanel';
import { weekOptions } from '../../src/app/features/company/components/CompanyFilterBar';
import { mockRefreshLog } from '../../src/worker/bq/fixtures';
import { addDays, monthOf, startOfWeek, todayJst } from '../../src/shared/calendar/periods';
import { MAX_DAY_RANGE, eachBucket, rangeDays } from '../../src/shared/calendar/buckets';
import { monthProgress } from '../../src/shared/calendar/businessDays';
import { CONTRACT_PLAN_LABEL } from '../../src/shared/labels';
import { CAVEATS } from '../../src/shared/caveats';
import { fmtInt } from '../../src/app/lib/format';
import { setLang } from '../../src/shared/i18n/lang';

const VIEWER = 'preview@daijob.com';

async function fixtures() {
  const today = todayJst();
  const log = mockRefreshLog()[0];
  const refresh = { dataVersion: String(log.run_date), dataDate: addDays(today, -1), refreshedAt: String(log.finished_at), refreshStatus: 'ok' as const, lastError: null };
  const month = monthOf(today);
  const client = new MockBqClient();
  const board = mergeBoard(await loadBoardCore(client, month, refresh), new Map(), new Map(), VIEWER, 5);
  const detail = async (id: string) => {
    const c = await loadCompanyCore(client, id, month, refresh);
    return c ? mergeCompanyDetail(c, [], null, VIEWER, 5) : null;
  };
  const me = { email: VIEWER, name: 'テスト', verified: false, authMode: 'mock', mock: true, ownerUserId: null, overrideCompanyIds: [], canEdit: false };
  const meta = { dataVersion: refresh.dataVersion, dataDate: refresh.dataDate, refreshedAt: refresh.refreshedAt, refreshStatus: 'ok', asOf: today, month, bizDays: monthProgress(month, refresh.dataDate), ownerSource: 'sales_staff', scoutLimitPeriodDefault: 'month', benchMinN: 5, login: { availableFrom: '2026-05-15' }, caveats: CAVEATS, holidaysVersion: '2026-10', dataSchemaVersion: 1, mock: true };
  const co = board.companies.find((c) => (c.state === 'active' || c.state === 'ending_30d') && c.limits.job && c.limits.job > 0 && c.m.apps > 0 && c.m.sent > 0 && c.accountTypes.length === 1)!;
  return { board, me, meta, month, today, dataDate: refresh.dataDate, client, detail, co };
}
type F = Awaited<ReturnType<typeof fixtures>>;

function installFetch(f: F, calls: string[]) {
  globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    calls.push(url);
    if (url.startsWith('/api/meta')) return Response.json(f.meta);
    if (url.startsWith('/api/me')) return Response.json(f.me);
    if (url.startsWith('/api/board')) return Response.json(f.board);
    const sub = url.match(/^\/api\/companies\/(\d+)\/(attributes|jobs|series)\?(.*)$/);
    if (sub) {
      const q = new URLSearchParams(sub[3]);
      const from = q.get('from') ?? '';
      const to = q.get('to') ?? '';
      if (sub[2] === 'attributes') return Response.json(await loadAttributes(f.client, sub[1], from, to, q.get('account'), q.get('job')));
      if (sub[2] === 'jobs') return Response.json(await loadJobs(f.client, sub[1], from, to, q.get('account'), q.get('job')));
      return Response.json(await loadSeries(f.client, sub[1], from, to, q.get('grain') as 'day' | 'week', q.get('account'), q.get('job')));
    }
    const m = url.match(/^\/api\/companies\/(\d+)\?month=(\d{4}-\d{2})/);
    if (m) {
      const d = await f.detail(m[1]);
      if (d) return Response.json(d);
    }
    return Response.json({ error: 'nf', code: 'notFound' }, { status: 404 });
  }) as typeof fetch;
}

const stat = (panel: HTMLElement, key: string) => panel.querySelector(`[data-stat="${key}"] .v`)?.textContent ?? '';

describe('企業詳細: 期間の粒度（月別 / 週別 / 日別）・求人の更新日・掲載中のみ・契約体系', () => {
  const calls: string[] = [];
  let f: F;
  beforeEach(async () => {
    clearResourceCache();
    setLang('ja');
    f = await fixtures();
    calls.length = 0;
    installFetch(f, calls);
  });
  afterEach(() => {
    cleanup();
    setLang('ja');
  });

  it('週別に切り替えると、既定は直近 12 週。カードの合計 = /series のバケツの合計、推移は週の目盛、URL に grain=week', async () => {
    window.history.replaceState(null, '', `/companies/${f.co.id}`);
    render(<App />);
    await waitFor(() => expect(screen.getByTestId('summary-jobs')).toBeTruthy(), { timeout: 8000 });
    const grain = screen.getByRole('group', { name: '期間の粒度' });
    expect(Array.from(grain.querySelectorAll('button')).map((b) => b.textContent)).toEqual(['月別', '週別', '日別']);
    expect(grain.querySelector('button[aria-pressed="true"]')?.textContent).toBe('月別');
    fireEvent.click(within(grain).getByRole('button', { name: '週別' }));
    await waitFor(() => expect(window.location.search).toContain('grain=week'));
    const d = (await f.detail(f.co.id))!;
    const r = resolveDateRange(d, 'week', '', '');
    expect(r.dto).toBe(f.dataDate);
    expect(r.dfrom).toBe(addDays(startOfWeek(f.dataDate), -7 * (DEFAULT_WEEKS - 1)));
    await waitFor(() => expect(calls.some((u) => u.includes(`/series?from=${r.dfrom}&to=${r.dto}&grain=week`))).toBe(true));
    const series = await loadSeries(f.client, f.co.id, r.dfrom, r.dto, 'week', null, null);
    expect(series.buckets).toHaveLength(DEFAULT_WEEKS);
    const total = (k: 'views' | 'apps' | 'sent' | 'intReply') => series.buckets.reduce((a, b) => a + b[k], 0);
    await waitFor(() => expect(stat(screen.getByTestId('summary-jobs'), 'views')).toContain(fmtInt(total('views'))));
    expect(stat(screen.getByTestId('summary-jobs'), 'apps')).toContain(fmtInt(total('apps')));
    // 開始週 / 終了週 のプルダウン（月のプルダウンは無い）
    expect((screen.getByLabelText('開始週') as HTMLSelectElement).value).toBe(r.dfrom);
    expect((screen.getByLabelText('終了週') as HTMLSelectElement).value).toBe(startOfWeek(r.dto));
    expect(screen.queryByLabelText('開始月')).toBeNull();
    // 推移は週次（aria）で、属性・求人の API も日付で呼ぶ
    expect(screen.getByRole('img', { name: '閲覧件数と応募件数の週次推移' })).toBeTruthy();
    expect(calls.some((u) => u.includes(`/jobs?from=${r.dfrom}&to=${r.dto}`))).toBe(true);
    expect(calls.some((u) => u.includes(`/attributes?from=${r.dfrom}&to=${r.dto}`))).toBe(true);
    // スカウトタブも同じ期間の合計
    fireEvent.click(screen.getByRole('tab', { name: 'スカウトの実績' }));
    await waitFor(() => expect(screen.getByTestId('summary-scout')).toBeTruthy());
    expect(stat(screen.getByTestId('summary-scout'), 'sent')).toContain(fmtInt(total('sent')));
    expect(stat(screen.getByTestId('summary-scout'), 'intReply')).toContain(fmtInt(total('intReply')));
    expect(screen.getByRole('img', { name: 'スカウト送信件数と興味あり返信件数の週次推移' })).toBeTruthy();
    // 月別に戻すと grain が URL から消える
    fireEvent.click(within(screen.getByRole('group', { name: '期間の粒度' })).getByRole('button', { name: '月別' }));
    await waitFor(() => expect(window.location.search).not.toContain('grain='));
    expect(screen.getByLabelText('開始月')).toBeTruthy();
  });

  it('絞り込みパネル: 粒度を切り替えても 上段のまとまりの順（粒度 → 期間）と 期間の枠の部品数は同じ。クイック選択は下段。クイック選択・前へ / 次へ・リセット', async () => {
    window.history.replaceState(null, '', `/companies/${f.co.id}`);
    render(<App />);
    await waitFor(() => expect(screen.getByTestId('summary-jobs')).toBeTruthy(), { timeout: 8000 });
    const panel = () => screen.getByTestId('company-filter');
    const labels = () => Array.from(panel().querySelectorAll('.fp-group > .fp-label')).map((e) => e.textContent);
    const periodKids = () => Array.from(panel().querySelector('.fp-period')!.children).map((e) => e.tagName);
    const monthLabels = labels();
    expect(monthLabels.slice(0, 2)).toEqual(['期間の粒度', '期間']);
    // クイック選択は下段（上段のまとまりには入れない。粒度でボタンの幅が変わっても上段が折り返さないように）
    expect(monthLabels).not.toContain('クイック選択');
    expect(within(panel().querySelector('.fp-foot') as HTMLElement).getByRole('group', { name: 'クイック選択' })).toBeTruthy();
    expect(periodKids()).toEqual(['BUTTON', 'SELECT', 'SPAN', 'SELECT', 'BUTTON']);
    // 既定（契約開始から）ではリセットは押せない
    expect((within(panel()).getByRole('button', { name: 'リセット' }) as HTMLButtonElement).disabled).toBe(true);
    expect(within(panel()).getByRole('button', { name: '契約開始から' }).getAttribute('aria-pressed')).toBe('true');
    // 月別のクイック選択: 直近 3 か月 → 前の期間へ（3 か月分だけ前へ）
    const d = (await f.detail(f.co.id))!;
    const ms = d.meta.months;
    fireEvent.click(within(panel()).getByRole('button', { name: '直近 3 か月' }));
    await waitFor(() => expect((screen.getByLabelText('開始月') as HTMLSelectElement).value).toBe(ms[ms.length - 3]));
    expect(panel().querySelector('.fp-summary')?.textContent).toContain('3 か月');
    expect((within(panel()).getByRole('button', { name: '次の期間へ' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(within(panel()).getByRole('button', { name: '前の期間へ' }));
    await waitFor(() => expect((screen.getByLabelText('終了月') as HTMLSelectElement).value).toBe(ms[ms.length - 4]));
    expect((screen.getByLabelText('開始月') as HTMLSelectElement).value).toBe(ms[ms.length - 6]);
    // 週別 / 日別にしても、まとまりの順と期間の枠の部品数は変わらない（位置が動かない）
    fireEvent.click(within(screen.getByRole('group', { name: '期間の粒度' })).getByRole('button', { name: '週別' }));
    await waitFor(() => expect(screen.getByLabelText('開始週')).toBeTruthy());
    expect(labels()).toEqual(monthLabels);
    expect(periodKids()).toEqual(['BUTTON', 'SELECT', 'SPAN', 'SELECT', 'BUTTON']);
    expect(within(panel()).getByRole('button', { name: `直近 ${DEFAULT_WEEKS} 週` }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(within(panel()).getByRole('button', { name: '直近 4 週' }));
    const w4 = addDays(startOfWeek(f.dataDate), -21);
    await waitFor(() => expect(window.location.search).toContain(`dfrom=${w4}`));
    expect(panel().querySelector('.fp-summary')?.textContent).toContain('4 週');
    fireEvent.click(within(screen.getByRole('group', { name: '期間の粒度' })).getByRole('button', { name: '日別' }));
    await waitFor(() => expect(screen.getByLabelText('開始日')).toBeTruthy());
    expect(labels()).toEqual(monthLabels);
    expect(periodKids()).toEqual(['BUTTON', 'INPUT', 'SPAN', 'INPUT', 'BUTTON']);
    expect(within(panel()).getByRole('button', { name: `直近 ${DEFAULT_DAYS} 日` }).getAttribute('aria-pressed')).toBe('true');
    // 日別: 前の期間へ = 同じ日数だけ前へ。次の期間へで戻る
    fireEvent.click(within(panel()).getByRole('button', { name: '直近 7 日' }));
    await waitFor(() => expect((screen.getByLabelText('開始日') as HTMLInputElement).value).toBe(addDays(f.dataDate, -6)));
    fireEvent.click(within(panel()).getByRole('button', { name: '前の期間へ' }));
    await waitFor(() => expect((screen.getByLabelText('終了日') as HTMLInputElement).value).toBe(addDays(f.dataDate, -7)));
    expect((screen.getByLabelText('開始日') as HTMLInputElement).value).toBe(addDays(f.dataDate, -13));
    // リセットで 月別・既定の期間に戻る
    fireEvent.click(within(panel()).getByRole('button', { name: 'リセット' }));
    await waitFor(() => expect(window.location.search).toBe(''));
    expect(screen.getByLabelText('開始月')).toBeTruthy();
    // モデル: ずらせないときは null、ずらしても長さは同じ
    const sel = resolvePeriod(d, { from: '', to: '', account: '', grain: 'day', dfrom: '', dto: '' });
    expect(shiftPeriod(d, sel, 1)).toBeNull();
    const back = shiftPeriod(d, sel, -1)!;
    expect(rangeDays(back.dfrom!, back.dto!)).toBe(DEFAULT_DAYS);
    expect(periodPresets(d, 'week').map((p) => p.n)).toEqual([4, 12, 26]);
  });

  it('日別: 既定は直近 30 日。開始日を変えると URL の dfrom と合計が変わる。93 日を超える指定は 93 日に丸める', async () => {
    window.history.replaceState(null, '', `/companies/${f.co.id}?grain=day`);
    render(<App />);
    await waitFor(() => expect(screen.getByTestId('summary-jobs')).toBeTruthy(), { timeout: 8000 });
    const to = f.dataDate;
    const from = addDays(to, -(DEFAULT_DAYS - 1));
    expect((screen.getByLabelText('開始日') as HTMLInputElement).value).toBe(from);
    expect((screen.getByLabelText('終了日') as HTMLInputElement).value).toBe(to);
    const s30 = await loadSeries(f.client, f.co.id, from, to, 'day', null, null);
    expect(s30.buckets).toHaveLength(DEFAULT_DAYS);
    await waitFor(() => expect(stat(screen.getByTestId('summary-jobs'), 'views')).toContain(fmtInt(s30.buckets.reduce((a, b) => a + b.views, 0))));
    expect(screen.getByRole('img', { name: '閲覧件数と応募件数の日次推移' })).toBeTruthy();
    const from7 = addDays(to, -6);
    fireEvent.change(screen.getByLabelText('開始日'), { target: { value: from7 } });
    await waitFor(() => expect(window.location.search).toContain(`dfrom=${from7}`));
    const s7 = await loadSeries(f.client, f.co.id, from7, to, 'day', null, null);
    await waitFor(() => expect(stat(screen.getByTestId('summary-jobs'), 'views')).toContain(fmtInt(s7.buckets.reduce((a, b) => a + b.views, 0))));
    // モデル: 範囲の丸め
    const d = (await f.detail(f.co.id))!;
    const long = resolveDateRange(d, 'day', addDays(to, -200), to);
    expect(rangeDays(long.dfrom, long.dto)).toBe(MAX_DAY_RANGE);
    const sel = resolvePeriod(d, { from: '', to: '', account: '', grain: 'day', dfrom: '1999-01-01', dto: '2999-01-01' });
    expect(sel.grain).toBe('day');
    expect(sel.dto).toBe(to);
    expect(rangeDays(sel.dfrom, sel.dto)).toBeLessThanOrEqual(MAX_DAY_RANGE);
    // 週の選択肢と週のバケツ
    const weeks = weekOptions(`${d.meta.months[0]}-01`, to);
    expect(weeks[0].end).toBe(to);
    expect(weeks[weeks.length - 1].start).toBe(`${d.meta.months[0]}-01`);
    expect(eachBucket(from7, to, 'day')).toHaveLength(7);
  });

  it('求人の表: 更新日の列が出て、「掲載中のみ」で今日掲載中の求人だけになる（URL の live=1）。ヘッダに契約体系', async () => {
    window.history.replaceState(null, '', `/companies/${f.co.id}`);
    render(<App />);
    await waitFor(() => expect(screen.getByRole('table', { name: '求人ごとの実績の表' })).toBeTruthy(), { timeout: 8000 });
    const table = () => screen.getByRole('table', { name: '求人ごとの実績の表' });
    const d = (await f.detail(f.co.id))!;
    const sel = resolvePeriod(d, { from: '', to: '', account: '' });
    const jobs = await loadJobs(f.client, f.co.id, sel.from, sel.to, null, null);
    const live = jobs.rows.filter((r) => r.live);
    expect(live.length).toBeGreaterThan(0);
    expect(live.length).toBeLessThan(jobs.rows.length);
    expect(table().querySelectorAll('tbody tr')).toHaveLength(jobs.rows.length);
    // 更新日: 求人は YYYY/M/D、直接応募は –
    const firstJob = jobs.rows.find((r) => !r.direct)!;
    const row = Array.from(table().querySelectorAll('tbody tr')).find((tr) => tr.querySelector('td.title')?.textContent === firstJob.title)!;
    expect(row.querySelector('td.updated')?.textContent).toMatch(/^\d{4}\/\d{1,2}\/\d{1,2}$/);
    // 掲載中のみ
    const chip = screen.getByRole('button', { name: /掲載中のみ/ });
    expect(chip.textContent).toContain(String(live.length));
    fireEvent.click(chip);
    await waitFor(() => expect(window.location.search).toContain('live=1'));
    await waitFor(() => expect(table().querySelectorAll('tbody tr')).toHaveLength(live.length));
    for (const tr of table().querySelectorAll('tbody tr')) expect(tr.getAttribute('data-live')).toBe('1');
    expect(screen.getByTestId('jobs-table').textContent).toContain(`${fmtInt(jobs.rows.length)} 件中 ${fmtInt(live.length)} 件`);
    fireEvent.click(screen.getByRole('button', { name: /掲載中のみ/ }));
    await waitFor(() => expect(window.location.search).not.toContain('live='));
    expect(filterJobRows(jobs.rows, '', true)).toEqual(live);
    expect(filterJobRows(jobs.rows, live[0].title, true).every((r) => r.live)).toBe(true);
    // ヘッダの契約体系（企業種別マスターの契約プラン）と出所
    const plan = screen.getByTestId('contract-plan');
    expect(plan.textContent).toBe(CONTRACT_PLAN_LABEL[f.co.contractPlan]);
    expect(plan.getAttribute('title')).toContain('働くDB');
  });

  it('英語ページ（/en/companies/:id）: 粒度・カード・表の見出しが英語になり、リンクは /en を保つ', async () => {
    window.history.replaceState(null, '', `/en/companies/${f.co.id}?grain=week`);
    render(<App />);
    await waitFor(() => expect(screen.getByTestId('summary-jobs')).toBeTruthy(), { timeout: 8000 });
    expect(document.documentElement.lang).toBe('en');
    const grain = screen.getByRole('group', { name: 'Period granularity' });
    expect(Array.from(grain.querySelectorAll('button')).map((b) => b.textContent)).toEqual(['Monthly', 'Weekly', 'Daily']);
    expect(screen.getByTestId('summary-jobs').textContent).toContain('Posted jobs');
    await waitFor(() => expect(screen.getByRole('table', { name: 'Table of results by job' })).toBeTruthy());
    expect(Array.from(screen.getByRole('table', { name: 'Table of results by job' }).querySelectorAll('thead th')).map((h) => h.textContent)).toEqual(['Job title', 'Posting period', 'Updated', 'Views', 'Applications', 'Hot Job period']);
    expect(screen.getByRole('button', { name: /Live only/ })).toBeTruthy();
    expect(document.querySelector('.breadcrumb a')?.textContent).toBe('Board');
    expect(document.querySelector('.breadcrumb a')?.getAttribute('href')).toMatch(/^\/en\?month=/);
    expect(document.querySelector('.rail-nav a')?.getAttribute('href')).toBe('/en');
    // 言語の切替: 同じページ・同じクエリのまま日本語へ
    fireEvent.click(screen.getByRole('link', { name: '日本語' }));
    await waitFor(() => expect(window.location.pathname).toBe(`/companies/${f.co.id}`));
    expect(window.location.search).toContain('grain=week');
    await waitFor(() => expect(screen.getByRole('group', { name: '期間の粒度' })).toBeTruthy());
    expect(document.documentElement.lang).toBe('ja');
  });
});
