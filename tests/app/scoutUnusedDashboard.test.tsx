import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import App from '../../src/app/App';
import { clearResourceCache } from '../../src/app/lib/useResource';
import { MockBqClient } from '../../src/worker/bq/mockClient';
import { loadBoardCore, mergeBoard } from '../../src/worker/services/boardService';
import { loadScoutUnusedStats } from '../../src/worker/services/scoutUnusedService';
import { mockRefreshLog } from '../../src/worker/bq/fixtures';
import { addDays, addMonths, fmtMonthJa, monthOf, todayJst } from '../../src/shared/calendar/periods';
import { monthProgress } from '../../src/shared/calendar/businessDays';
import { CAVEATS } from '../../src/shared/caveats';
import { PIE_COLORS, PIE_OTHER_COLOR } from '../../src/shared/labels';
import { setLang } from '../../src/shared/i18n/lang';
import { OTHER_KEY, TOP_REASONS, buildDashboard, filterStats, reasonColor, repKey } from '../../src/app/features/scoutUnused/dashboardModel';
import { DEFAULT_DASH_MONTHS } from '../../src/app/features/scoutUnused/components/DashboardTab';
import type { ScoutUnusedStatRow, ScoutUnusedStatsResponse } from '../../src/shared/schema/scoutUnused';
import { fmtInt } from '../../src/app/lib/format';

async function setup() {
  const today = todayJst();
  const log = mockRefreshLog()[0];
  const refresh = { dataVersion: String(log.run_date), dataDate: addDays(today, -1), refreshedAt: String(log.finished_at), refreshStatus: 'ok' as const, lastError: null };
  const cur = monthOf(today);
  const client = new MockBqClient();
  const stats: ScoutUnusedStatsResponse = await loadScoutUnusedStats(client, null);
  const me = { email: 'cs@daijob.com', name: 'テスト', verified: true, authMode: 'google', mock: true, ownerUserId: null, overrideCompanyIds: [], canEdit: true };
  const meta = { dataVersion: refresh.dataVersion, dataDate: refresh.dataDate, refreshedAt: refresh.refreshedAt, refreshStatus: 'ok', asOf: today, month: cur, bizDays: monthProgress(cur, refresh.dataDate), ownerSource: 'sales_staff', scoutLimitPeriodDefault: 'month', benchMinN: 5, login: { availableFrom: '2026-05-15' }, caveats: CAVEATS, holidaysVersion: '2026-10', dataSchemaVersion: 1, mock: true };
  const calls: string[] = [];
  globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    calls.push(url);
    if (url.startsWith('/api/meta')) return Response.json(meta);
    if (url.startsWith('/api/me')) return Response.json(me);
    if (url === '/api/scout-unused/stats') return Response.json(stats);
    const m = url.match(/^\/api\/board\?month=(\d{4}-\d{2})/);
    if (m) return Response.json(mergeBoard(await loadBoardCore(client, m[1], refresh), new Map(), new Map(), me.email, 5));
    if (url.startsWith('/api/scout-unused?month=')) return Response.json({ month: addMonths(cur, -1), entries: [], sheet: [] });
    return Response.json({ error: 'nf', code: 'notFound' }, { status: 404 });
  }) as typeof fetch;
  return { stats, calls };
}

const row = (month: string, reason: string | null, rep: string | null, n: number, plan: string | null = '広告掲載型'): ScoutUnusedStatRow => ({ month, reason, rep, type: '直接', plan, source: 'sheet', n });

describe('スカウト未利用のダッシュボード', () => {
  beforeEach(() => {
    clearResourceCache();
    setLang('ja');
  });
  afterEach(() => {
    cleanup();
    setLang('ja');
  });

  it('buildDashboard: 上位 5 つの理由 + その他、月別の登録数、CS 担当別（多い順・担当なしは末尾）。理由の無い行は登録数に入れず blank に数える', () => {
    const months = ['2026-08', '2026-09', '2026-10'];
    const reasons = ['1. 企業担当者の作業時間取れず未利用', '2. そもそもスカウト対象が1人もいなく、1通も送れない', '3. 前月以前スカウト利用中で、今月送れる対象がいない', '5. 応募で十分間に合うのでスカウト不要', '6. 既に採用でき、案件クローズ', '7. その他の理由', '8. どうしても連絡つかず不明'];
    const rows: ScoutUnusedStatRow[] = [
      ...reasons.map((r, i) => row('2026-08', r, '田辺', 10 - i)),
      row('2026-09', reasons[0], '八木', 4),
      row('2026-09', reasons[6], null, 3),
      row('2026-10', reasons[1], '八木', 2, '成果報酬（導入金なし）'),
      row('2026-10', null, '田辺', 5),
      row('2025-01', reasons[0], '田辺', 99),
    ];
    const d = buildDashboard(rows, months);
    expect(d.total).toBe(10 + 9 + 8 + 7 + 6 + 5 + 4 + 4 + 3 + 2);
    expect(d.blank).toBe(5);
    expect(d.reasons[0]).toMatchObject({ reason: reasons[0], n: 14 });
    expect(d.reasons.reduce((a, r) => a + r.share, 0)).toBeCloseTo(1);
    expect(d.series).toHaveLength(TOP_REASONS + 1);
    expect(d.series.map((s) => s.key).slice(0, 2)).toEqual([reasons[0], reasons[1]]);
    const other = d.series[d.series.length - 1];
    expect(other.key).toBe(OTHER_KEY);
    expect(other.color).toBe(PIE_OTHER_COLOR);
    expect(d.series.reduce((a, s) => a + s.total, 0)).toBe(d.total);
    expect(d.series[0].values).toEqual([10, 4, 0]);
    expect(d.byMonth).toEqual([{ month: '2026-08', n: 49 }, { month: '2026-09', n: 7 }, { month: '2026-10', n: 2 }]);
    expect(d.byRep.map((r) => r.rep)).toEqual(['田辺', '八木', null]);
    expect(d.byRep[0].n).toBe(49);
    // 色は理由の番号で固定（順位が変わっても同じ理由は同じ色）
    expect(reasonColor(reasons[0])).toBe(PIE_COLORS[0]);
    expect(reasonColor(reasons[6])).toBe(PIE_COLORS[7]);
    expect(reasonColor('番号なしの理由')).toBe(PIE_OTHER_COLOR);
    // 絞り込み: 期間・CS 担当・契約体系
    const f = { from: '2026-08', to: '2026-10', reps: ['八木'], plans: [] };
    expect(filterStats(rows, f).reduce((a, r) => a + r.n, 0)).toBe(6);
    expect(filterStats(rows, { ...f, plans: ['success_nofee'] }).reduce((a, r) => a + r.n, 0)).toBe(2);
    expect(filterStats(rows, { ...f, plans: ['success_nofee'] }, 'plans').reduce((a, r) => a + r.n, 0)).toBe(6);
    expect(repKey(row('2026-08', null, null, 1))).toBe('(未設定)');
  });

  it('タブを切り替えるとダッシュボード（集計タイル・折れ線・円・棒）が出る。既定は直近 12 か月。期間と CS 担当で絞ると合計が変わり、棒は 月別 ⇄ CS 担当別', async () => {
    const f = await setup();
    window.history.replaceState(null, '', '/scout-unused');
    render(<App />);
    await waitFor(() => expect(screen.getByRole('tab', { name: 'ダッシュボード' })).toBeTruthy(), { timeout: 8000 });
    expect(screen.getByRole('tab', { name: '理由の登録' }).getAttribute('aria-selected')).toBe('true');
    fireEvent.click(screen.getByRole('tab', { name: 'ダッシュボード' }));
    await waitFor(() => expect(window.location.search).toContain('tab=dashboard'));
    await waitFor(() => expect(screen.getByTestId('su-kpi')).toBeTruthy(), { timeout: 8000 });
    expect(f.calls).toContain('/api/scout-unused/stats');
    const all = f.stats.months;
    const to = all[all.length - 1];
    const from = all[Math.max(0, all.length - DEFAULT_DASH_MONTHS)];
    const months = all.filter((m) => m >= from && m <= to);
    const base = { from, to, reps: [] as string[], plans: [] as string[] };
    const d = buildDashboard(filterStats(f.stats.rows, base), months);
    const kpi = (k: string) => screen.getByTestId('su-kpi').querySelector(`[data-stat="${k}"] .v`)?.textContent ?? '';
    expect(kpi('total')).toBe(fmtInt(d.total));
    expect(kpi('blank')).toBe(fmtInt(d.blank));
    expect((screen.getByLabelText('開始月') as HTMLSelectElement).value).toBe(from);
    expect((screen.getByLabelText('終了月') as HTMLSelectElement).value).toBe(to);
    // 折れ線（上位 5 + その他）・円・棒（月別）
    const trend = screen.getByTestId('su-trend');
    expect(within(trend).getByRole('img', { name: 'スカウト未利用の理由の月別推移' })).toBeTruthy();
    expect(trend.querySelectorAll('g[data-series]')).toHaveLength(d.series.length);
    expect(trend.querySelector('.legend')?.textContent).toContain('その他');
    expect(screen.getByTestId('su-share').querySelectorAll('.pie-legend li')).toHaveLength(d.series.filter((s) => s.total > 0).length);
    expect(screen.getByTestId('su-count').querySelectorAll('g[data-bar]')).toHaveLength(months.length);
    // 表で見る
    fireEvent.click(within(trend).getByRole('button', { name: '表で見る' }));
    const table = within(trend).getByRole('table', { name: 'スカウト未利用の理由の月別推移の表' });
    expect(table.querySelectorAll('tbody tr')).toHaveLength(months.length);
    expect(table.querySelector('tbody tr td')?.textContent).toBe(fmtMonthJa(months[0]));
    // 棒: CS 担当別
    fireEvent.click(within(screen.getByTestId('su-count')).getByRole('button', { name: 'CS 担当別' }));
    await waitFor(() => expect(window.location.search).toContain('dby=rep'));
    expect(screen.getByTestId('su-count').querySelectorAll('li[data-bar]')).toHaveLength(Math.min(15, d.byRep.length));
    // 期間を直近 3 か月に
    const from3 = all[all.length - 3];
    fireEvent.change(screen.getByLabelText('開始月'), { target: { value: from3 } });
    await waitFor(() => expect(window.location.search).toContain(`dfrom=${from3}`));
    const d3 = buildDashboard(filterStats(f.stats.rows, { ...base, from: from3 }), all.filter((m) => m >= from3));
    await waitFor(() => expect(kpi('total')).toBe(fmtInt(d3.total)));
    // CS 担当で絞る（先頭の担当）
    const repGroup = screen.getByRole('group', { name: 'CS 担当' });
    fireEvent.click(repGroup.querySelector('input[type=checkbox]')!);
    await waitFor(() => expect(window.location.search).toContain('drep='));
    const rep = new URLSearchParams(window.location.search).get('drep')!;
    const dRep = buildDashboard(filterStats(f.stats.rows, { ...base, from: from3, reps: [rep] }), all.filter((m) => m >= from3));
    await waitFor(() => expect(kpi('total')).toBe(fmtInt(dRep.total)));
    // 選択中の条件はチップで出て、✕ で外せる
    const panel = screen.getByTestId('su-filter');
    expect(panel.querySelectorAll('.fp-chip')).toHaveLength(1);
    fireEvent.click(panel.querySelector('.fp-chip button')!);
    await waitFor(() => expect(window.location.search).not.toContain('drep='));
    await waitFor(() => expect(kpi('total')).toBe(fmtInt(d3.total)));
    // クイック選択: 直近 6 か月 → 前の期間へ（同じ 6 か月分だけ前へ）→ 次の期間へで戻る
    fireEvent.click(within(panel).getByRole('button', { name: '直近 6 か月' }));
    const from6 = all[all.length - 6];
    await waitFor(() => expect((screen.getByLabelText('開始月') as HTMLSelectElement).value).toBe(from6));
    expect(within(panel).getByRole('button', { name: '直近 6 か月' }).getAttribute('aria-pressed')).toBe('true');
    expect((within(panel).getByRole('button', { name: '次の期間へ' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(within(panel).getByRole('button', { name: '前の期間へ' }));
    await waitFor(() => expect((screen.getByLabelText('終了月') as HTMLSelectElement).value).toBe(all[all.length - 7]));
    expect((screen.getByLabelText('開始月') as HTMLSelectElement).value).toBe(all[all.length - 12]);
    fireEvent.click(within(panel).getByRole('button', { name: '次の期間へ' }));
    await waitFor(() => expect((screen.getByLabelText('開始月') as HTMLSelectElement).value).toBe(from6));
    // 企業種別で絞る（先頭の種別）
    fireEvent.click(screen.getByRole('group', { name: '企業種別' }).querySelector('input[type=checkbox]')!);
    await waitFor(() => expect(window.location.search).toContain('dtype='));
    const type = new URLSearchParams(window.location.search).get('dtype')!;
    const dType = buildDashboard(filterStats(f.stats.rows, { ...base, from: from6, types: [type] }), all.filter((m) => m >= from6));
    await waitFor(() => expect(kpi('total')).toBe(fmtInt(dType.total)));
    expect(panel.querySelector('.fp-summary')?.textContent).toContain('6 か月');
    // リセットで既定（直近 12 か月・すべて）に戻る（タブと棒の切り口は残る）
    fireEvent.click(within(panel).getByRole('button', { name: 'リセット' }));
    await waitFor(() => expect(kpi('total')).toBe(fmtInt(d.total)));
    expect(window.location.search).not.toContain('dfrom=');
    expect(window.location.search).toContain('tab=dashboard');
    expect((within(panel).getByRole('button', { name: 'リセット' }) as HTMLButtonElement).disabled).toBe(true);
    // 登録タブへ戻れる
    fireEvent.click(screen.getByRole('tab', { name: '理由の登録' }));
    await waitFor(() => expect(window.location.search).not.toContain('tab='));
    await waitFor(() => expect(screen.getByRole('search', { name: '絞り込み' })).toBeTruthy());
  });

  it('英語ページ（/en/scout-unused?tab=dashboard）: タブ・見出し・凡例が英語になる', async () => {
    await setup();
    window.history.replaceState(null, '', '/en/scout-unused?tab=dashboard');
    render(<App />);
    await waitFor(() => expect(screen.getByTestId('su-kpi')).toBeTruthy(), { timeout: 8000 });
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Reasons for not using scouts');
    expect(screen.getByRole('tab', { name: 'Dashboard' }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByRole('tab', { name: 'Register reasons' })).toBeTruthy();
    expect(screen.getByTestId('su-kpi').textContent).toContain('Entries (period total)');
    expect(screen.getByTestId('su-trend').textContent).toContain('Reasons by month');
    expect(screen.getByTestId('su-trend').querySelector('.legend')?.textContent).not.toMatch(/[ぁ-んァ-ヶ]/);
    expect(screen.getByTestId('su-share').querySelector('.pie-legend')?.textContent).not.toMatch(/[ぁ-んァ-ヶ]/);
    expect(within(screen.getByTestId('su-count')).getByRole('button', { name: 'By CS owner' })).toBeTruthy();
  });
});
