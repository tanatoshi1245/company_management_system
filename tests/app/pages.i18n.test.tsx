import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import App from '../../src/app/App';
import { clearResourceCache } from '../../src/app/lib/useResource';
import { MockBqClient } from '../../src/worker/bq/mockClient';
import { loadBoardCore, mergeBoard } from '../../src/worker/services/boardService';
import { loadCompanyCore, mergeCompanyDetail } from '../../src/worker/services/companyService';
import { mockRefreshLog } from '../../src/worker/bq/fixtures';
import { addDays, fmtMonthJa, fmtMonthShort, monthOf, todayJst } from '../../src/shared/calendar/periods';
import { monthProgress } from '../../src/shared/calendar/businessDays';
import { CAVEATS, caveatText } from '../../src/shared/caveats';
import { DERIVED_DEFINITIONS, derivedFormula, derivedLabel, GROUP_LABEL, metricFormula, metricGroupLabel, metricLabel, METRICS, metricShort } from '../../src/shared/metrics/definitions';
import { PLAN_DEFAULT_LABEL, PLAN_DEFAULT_METRICS, planDefaultLabel, STAGE_TARGET_KEYS, STAGE_TARGET_LABEL, stageTargetLabel, TARGET_METRIC_LABEL, TARGET_METRICS, targetMetricLabel, type TargetRecord } from '../../src/shared/schema/targets';
import { isContracted } from '../../src/shared/metrics/board';
import { setLang } from '../../src/shared/i18n/lang';
import type { TargetRow } from '../../src/worker/d1/targetsRepo';

const VIEWER = 'cs@daijob.com';
/** 日本語の文字（ひらがな・カタカナ・漢字） */
const JA = /[ぁ-んァ-ヶ一-龠]/;

async function setup() {
  const today = todayJst();
  const log = mockRefreshLog()[0];
  const refresh = { dataVersion: String(log.run_date), dataDate: addDays(today, -1), refreshedAt: String(log.finished_at), refreshStatus: 'ok' as const, lastError: null };
  const month = monthOf(today);
  const client = new MockBqClient();
  const core = await loadBoardCore(client, month, refresh);
  const company = core.companies.find((c) => c.plan === 'DJ' && c.limits.scout)!;
  const target: TargetRecord = { companyId: company.id, month, values: { scout_sent: 100, interested: null, applications: 10, views: null, hires: null, stages: {} }, note: null, createdBy: VIEWER, createdAt: '2026-10-23T01:00:00.000Z', updatedBy: VIEWER, updatedAt: '2026-10-23T01:00:00.000Z' };
  const toRow = (r: TargetRecord): TargetRow => ({ company_id: Number(r.companyId), target_month: r.month, scout_sent_target: r.values.scout_sent, application_target: r.values.applications, interested_target: r.values.interested, view_target: r.values.views, hire_target: r.values.hires, stage_targets_json: JSON.stringify(r.values.stages ?? {}), note: r.note, created_by: r.createdBy, created_at: r.createdAt, updated_by: r.updatedBy, updated_at: r.updatedAt });
  const board = mergeBoard(core, new Map([[company.id, toRow(target)]]), new Map(), VIEWER, 5);
  const me = { email: VIEWER, name: 'テスト', verified: true, authMode: 'google', mock: true, ownerUserId: null, overrideCompanyIds: [], canEdit: true };
  // Worker は注記を日本語のまま返す（英語にするのは画面）
  const meta = { dataVersion: refresh.dataVersion, dataDate: refresh.dataDate, refreshedAt: refresh.refreshedAt, refreshStatus: 'ok', asOf: today, month, bizDays: monthProgress(month, refresh.dataDate), ownerSource: 'sales_staff', scoutLimitPeriodDefault: 'month', benchMinN: 5, login: { availableFrom: '2026-05-15' }, caveats: CAVEATS, holidaysVersion: '2026-10', dataSchemaVersion: 1, mock: true };
  const history = [{ id: 1, at: '2026-10-23T01:00:00.000Z', actor: VIEWER, action: 'create', entity: 'company_targets', entityId: `${company.id}/${month}`, companyId: company.id, before: null, after: { values: target.values, note: null, fromPlan: 'DJ' } }];
  globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? 'GET';
    if (url.startsWith('/api/meta')) return Response.json(meta);
    if (url.startsWith('/api/me')) return Response.json(me);
    if (url.startsWith('/api/board')) return Response.json(board);
    if (url.startsWith('/api/health')) return Response.json({ ok: true, asOf: today, mock: true, bqKeyConfigured: false, d1Configured: true, authMode: 'google', googleLoginConfigured: true, allowedDomains: ['daijob.com'], allowedEmailsCount: 0, dataVersion: 1 });
    if (url.startsWith('/api/settings/plan-defaults')) return Response.json({ plans: { DJ: { scout_sent: 100 } }, updatedAt: null });
    if (url.startsWith('/api/settings/overrides')) return Response.json({ rows: [{ companyId: board.companies[0].id, csOwnerEmail: VIEWER, csOwnerName: '佐藤', scoutLimitPeriod: 'contract', scoutLimitOverride: 300, jobLimitOverride: null, memo: '引き継ぎ', updatedBy: VIEWER, updatedAt: '2026-10-23T01:00:00.000Z' }] });
    if (url.startsWith('/api/admin/cache/bump') && method === 'POST') return Response.json({ cacheEpoch: '2' });
    if (/^\/api\/targets\?month=/.test(url)) return Response.json({ month, rows: [target] });
    if (/^\/api\/companies\/\d+\/targets\/history/.test(url)) return Response.json({ rows: history });
    let m = url.match(/^\/api\/companies\/(\d+)\/targets\?from=(\d{4}-\d{2})&to=(\d{4}-\d{2})$/);
    if (m) return Response.json({ companyId: m[1], from: m[2], to: m[3], rows: m[1] === company.id ? [target] : [] });
    m = url.match(/^\/api\/companies\/(\d+)\?month=(\d{4}-\d{2})/);
    if (m) {
      const c = await loadCompanyCore(client, m[1], m[2], refresh);
      if (c) return Response.json(mergeCompanyDetail(c, m[1] === company.id ? [toRow(target)] : [], null, VIEWER, 5));
    }
    return Response.json({ error: 'nf', code: 'notFound' }, { status: 404 });
  }) as typeof fetch;
  return { month, board, company };
}

/** 英語ページを開く（App は URL の先頭 `/en` で言語を決める） */
function renderEn(path: string) {
  setLang('en');
  window.history.replaceState(null, '', `/en${path}`);
  return render(<App />);
}

describe('英語表示（/en/...）: 目標・設定・ヘルプ', () => {
  beforeEach(() => clearResourceCache());
  afterEach(() => {
    cleanup();
    setLang('ja');
    window.history.replaceState(null, '', '/');
  });

  it('目標一覧: 見出し・表・絞り込み・達成率バーが英語になる（データの値・企業名はそのまま）', async () => {
    const { month, board, company } = await setup();
    renderEn(`/targets?month=${month}`);
    await waitFor(() => expect(screen.getByRole('table', { name: 'Targets by company' })).toBeTruthy());
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Targets agreed at contract');
    const table = screen.getByRole('table', { name: 'Targets by company' });
    const head = Array.from(table.querySelectorAll('thead th')).map((th) => th.textContent);
    expect(head).toEqual(['Company', 'Plan', 'Owner', 'Scouts sent', '"Interested" replies', 'Applications', 'Job views', 'Hires', 'Scouts sent: attainment', 'Applications: attainment', 'Last updated']);
    const current = board.companies.filter((c) => isContracted(c, board.meta)).length;
    expect(table.querySelectorAll('tbody tr').length).toBe(current);
    // 月の表記・件数の文
    expect(document.querySelector('.page-head .context')?.textContent).toContain(`${fmtMonthJa(month)} · 1 of ${current} companies have targets`);
    expect(fmtMonthJa(month)).not.toMatch(JA);
    // 操作
    expect(screen.getByRole('button', { name: 'Fill unset months with plan defaults' })).toBeTruthy();
    expect(screen.getByRole('button', { name: /No targets set/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /My accounts/ })).toBeTruthy();
    expect(screen.getByPlaceholderText('Search by company or plan')).toBeTruthy();
    expect(screen.getByRole('combobox', { name: 'Month to show' })).toBeTruthy();
    expect(within(screen.getByRole('combobox', { name: 'Sort' })).getByRole('option', { name: 'Lowest attainment first' })).toBeTruthy();
    // 達成率バー: 目標のある企業は英語の説明、無い企業は "No target"
    const row = within(table).getByText(company.name).closest('tr')!;
    const bars = row.querySelectorAll('.tpb');
    expect(bars.length).toBe(2);
    expect(bars[0].getAttribute('title')).toMatch(/^Scouts sent: actual [\d,]+ \/ target 100 \(expected [\d,]+\), attainment /);
    expect(bars[1].getAttribute('title')).toMatch(/^Applications: actual [\d,]+ \/ target 10 /);
    expect(within(table).getAllByText('No target').length).toBe((current - 1) * 2);
    // 企業内リンクは /en を保つ
    expect(within(table).getByText(company.name).getAttribute('href')).toBe(`/en/targets/${company.id}?from=${month}`);
    // 一括ダイアログ
    fireEvent.click(screen.getByRole('button', { name: 'Fill unset months with plan defaults' }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog.textContent).toContain('Months that already have targets are not changed.');
    expect(dialog.textContent).toContain('(registered: DJ)');
    expect(within(dialog).getByText('Months to fill')).toBeTruthy();
    expect(within(dialog).getByRole('button', { name: 'Run' })).toBeTruthy();
    expect(dialog.textContent).not.toMatch(JA);
  });

  it('目標フォーム: グリッド・企業の設定・変更履歴が英語になる', async () => {
    const { month, company } = await setup();
    renderEn(`/targets/${company.id}?from=${month}`);
    await waitFor(() => expect(screen.getByRole('table', { name: 'Monthly targets' })).toBeTruthy());
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(`Targets for ${company.name}`);
    expect(screen.getByText('No changes')).toBeTruthy();
    const m1 = fmtMonthShort(month);
    expect(m1).not.toMatch(JA);
    const grid = screen.getByRole('table', { name: 'Monthly targets' });
    const rowHeads = Array.from(grid.querySelectorAll('tbody th')).map((th) => th.textContent);
    expect(rowHeads).toEqual(['Scouts sent Results', '"Interested" replies', 'Applications', 'Job views', 'Hires', 'Document screening Selection stages', 'Interviews', 'Offers', 'Notes']);
    const cell = screen.getByLabelText(`${m1} Scouts sent`) as HTMLInputElement;
    expect(cell.value).toBe('100');
    fireEvent.change(cell, { target: { value: '120' } });
    fireEvent.blur(cell, { target: { value: '120' } });
    await waitFor(() => expect(screen.getByText(`Unsaved changes in 1 month (${m1})`)).toBeTruthy());
    fireEvent.change(cell, { target: { value: 'abc' } });
    fireEvent.blur(cell, { target: { value: 'abc' } });
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('Enter whole numbers of 0 or more'));
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(screen.getAllByRole('status').some((s) => s.textContent === 'Fix the cells outlined in red before saving')).toBe(true));
    expect(screen.getByRole('button', { name: 'Apply plan defaults' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Revert' })).toBeTruthy();
    // 企業の設定
    expect(screen.getByRole('heading', { name: /Company settings/ })).toBeTruthy();
    expect(screen.getByLabelText('CS owner email').getAttribute('placeholder')).toMatch(/^If empty: .+ \(Owner in the company admin tool \(active_companies\)\)$/);
    expect(within(screen.getByRole('combobox', { name: 'Scout quota period' })).getByRole('option', { name: 'Monthly quota (resets every month)' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Save settings' })).toBeTruthy();
    // 変更履歴
    const history = await screen.findByRole('table', { name: 'Change history' });
    expect(Array.from(history.querySelectorAll('thead th')).map((th) => th.textContent)).toEqual(['Date / time', 'Who', 'What', 'Details']);
    const cells = Array.from(history.querySelectorAll('tbody tr:first-child td')).map((td) => td.textContent);
    expect(cells[2]).toBe(`Created targets for ${month}`);
    expect(cells[3]).toBe('Scouts sent – → 100, Applications – → 10, (defaults for plan DJ)');
  });

  it('設定: 鮮度・Worker の設定・プラン既定値・担当上書き・キャッシュが英語になる', async () => {
    const { board } = await setup();
    renderEn('/settings');
    await waitFor(() => expect(screen.getByRole('table', { name: 'Default targets by plan' })).toBeTruthy());
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Settings');
    for (const term of ['Marts refreshed (version)', 'Last day of event data', 'Business days this month', 'Source of the CS owner', 'Scout quota period', 'Response schema version']) expect(screen.getByText(term)).toBeTruthy();
    expect(screen.getByText('Succeeded')).toBeTruthy();
    expect(screen.getByText(/of \d+ business days elapsed \(\d+%\)\. Holiday data version 2026-10/)).toBeTruthy();
    await waitFor(() => expect(screen.getByText('Google sign-in: Configured')).toBeTruthy());
    expect(screen.getByText('BigQuery key: Not set')).toBeTruthy();
    expect(screen.getByText(/Auth mode: google \/ Allowed domains: daijob.com \/ Individually allowed emails: 0 \/ Running on sample data/)).toBeTruthy();
    // プラン既定値
    const plans = screen.getByRole('table', { name: 'Default targets by plan' });
    expect(Array.from(plans.querySelectorAll('thead th')).map((th) => th.textContent)).toEqual(['Plan', 'Companies', ...PLAN_DEFAULT_METRICS.map((k) => planDefaultLabel(k)), '']);
    const input = screen.getByLabelText('DJ Scouts sent') as HTMLInputElement;
    await waitFor(() => expect(input.value).toBe('100'));
    fireEvent.change(input, { target: { value: 'x' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save DJ' }));
    await waitFor(() => expect(screen.getByText('DJ: enter Scouts sent as a whole number of 0 or more')).toBeTruthy());
    // 担当上書き（値の表示名だけ英語。企業名・担当名・メモはそのまま）
    const ov = screen.getByRole('table', { name: 'Owner and quota overrides list' });
    expect(Array.from(ov.querySelectorAll('thead th')).map((th) => th.textContent)).toEqual(['Company', 'Owner (override)', 'Salesforce owner', 'Scout quota', 'Job quota', 'Period', 'Memo', 'Updated']);
    expect(ov.textContent).toContain(board.companies[0].name);
    expect(ov.textContent).toContain('佐藤');
    expect(ov.textContent).toContain('引き継ぎ');
    expect(ov.textContent).toContain('Contract period');
    expect(document.querySelector('#overrides .lead')?.textContent).toBe('1 company');
    // キャッシュ
    fireEvent.click(screen.getByRole('button', { name: 'Clear the Worker cache' }));
    await waitFor(() => expect(screen.getByText('Cache cleared (version 2). Data will be fetched again on the next view')).toBeTruthy());
  });

  it('ヘルプ: 指標の定義・派生の式・注記が英語になる（件数はレジストリと同じ）', async () => {
    await setup();
    renderEn('/help');
    await waitFor(() => expect(screen.getByRole('table', { name: 'Metric definitions' })).toBeTruthy());
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Metric definitions and notes');
    const table = screen.getByRole('table', { name: 'Metric definitions' });
    expect(Array.from(table.querySelectorAll('thead th')).map((th) => th.textContent)).toEqual(['Metric', 'Group', 'Formula', 'Source columns', 'Vs industry', 'Vs target']);
    expect(table.querySelectorAll('tbody tr').length).toBe(METRICS.length);
    expect(document.querySelector('#metrics .lead')?.textContent).toBe(`${METRICS.length} metrics`);
    const scout = document.querySelector('#metric-scout_utilization')!;
    expect(Array.from(scout.querySelectorAll('td')).map((td) => td.textContent)).toEqual(['Scout quota utilization', 'Usage', 'Scouts sent this month ÷ scout quota (monthly quota). Pace = utilization ÷ business days elapsed (%)', 'cms_company_monthly.scout_sent / cms_company_master.scout_limit', 'Yes', 'Yes (Scouts sent)']);
    expect(table.querySelector('tbody')!.textContent).not.toMatch(JA);
    expect(document.querySelectorAll('#derived .def-row').length).toBe(DERIVED_DEFINITIONS.length);
    expect(document.querySelector('#derived-pace dt')?.textContent).toBe('Pace');
    expect(document.querySelector('#derived')!.textContent).not.toMatch(JA);
    // 注記: API は日本語で返すが、id で英語にする。根拠の文書のパスはそのまま
    const items = Array.from(document.querySelectorAll('.caveat-list li'));
    expect(items.length).toBe(CAVEATS.length);
    expect(document.querySelector('#caveat-set_id_dedup')?.textContent).toBe('Job posting counts are deduplicated by set_id (Japanese / English pairs) (CLAUDE.md §4)');
    for (const li of items) {
      const text = li.cloneNode(true) as HTMLElement;
      text.querySelector('.muted')?.remove();
      expect(text.textContent).not.toMatch(JA);
    }
  });

  it('共有の表示名: 既定（日本語）は定数と同じ値、英語はすべての key に訳がある', () => {
    // 日本語（既定）: 定数の値がそのまま返る
    for (const m of METRICS) {
      expect(metricLabel(m.key)).toBe(m.label);
      expect(metricShort(m.key)).toBe(m.short);
      expect(metricFormula(m.key)).toBe(m.formula);
      expect(metricGroupLabel(m.group)).toBe(GROUP_LABEL[m.group]);
    }
    for (const d of DERIVED_DEFINITIONS) {
      expect(derivedLabel(d.key)).toBe(d.label);
      expect(derivedFormula(d.key)).toBe(d.formula);
    }
    for (const c of CAVEATS) {
      expect(caveatText(c.id, c.text)).toBe(c.text);
      expect(caveatText(c.id)).toBe(c.text);
    }
    for (const k of TARGET_METRICS) expect(targetMetricLabel(k)).toBe(TARGET_METRIC_LABEL[k]);
    for (const k of STAGE_TARGET_KEYS) expect(stageTargetLabel(k)).toBe(STAGE_TARGET_LABEL[k]);
    for (const k of PLAN_DEFAULT_METRICS) expect(planDefaultLabel(k)).toBe(PLAN_DEFAULT_LABEL[k]);
    expect(metricLabel('unknown_key')).toBe('unknown_key');

    // 英語: 日本語の文字が残らない（訳の漏れを検出する）
    setLang('en');
    for (const m of METRICS) for (const s of [metricLabel(m.key), metricShort(m.key), metricFormula(m.key), metricGroupLabel(m.group)]) expect(s, m.key).toMatch(/^[^ぁ-んァ-ヶ一-龠]+$/);
    for (const d of DERIVED_DEFINITIONS) for (const s of [derivedLabel(d.key), derivedFormula(d.key)]) expect(s, d.key).toMatch(/^[^ぁ-んァ-ヶ一-龠]+$/);
    for (const c of CAVEATS) expect(caveatText(c.id, c.text), c.id).toMatch(/^[^ぁ-んァ-ヶ一-龠]+$/);
    for (const k of TARGET_METRICS) expect(targetMetricLabel(k)).not.toMatch(JA);
    for (const k of STAGE_TARGET_KEYS) expect(stageTargetLabel(k)).not.toMatch(JA);
    for (const k of PLAN_DEFAULT_METRICS) expect(planDefaultLabel(k)).not.toMatch(JA);
    expect(metricLabel('hires')).toBe('Hires');
    expect(targetMetricLabel('interested')).toBe('"Interested" replies');
    // 英語版の無い id は、API が返した文のまま
    expect(caveatText('new_caveat', '新しい注記')).toBe('新しい注記');
  });
});
