import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import App from '../../src/app/App';
import { clearResourceCache } from '../../src/app/lib/useResource';
import { MockBqClient } from '../../src/worker/bq/mockClient';
import { loadBoardCore, mergeBoard } from '../../src/worker/services/boardService';
import { mockRefreshLog } from '../../src/worker/bq/fixtures';
import { addDays, monthOf, todayJst } from '../../src/shared/calendar/periods';
import { monthProgress } from '../../src/shared/calendar/businessDays';
import { CAVEATS } from '../../src/shared/caveats';
import { setLang } from '../../src/shared/i18n/lang';
import { BOARD_COLUMNS, boardColumnLabel, boardGroupLabel, ENDING_LABEL, endingLabel, kpiLabel, YES_NO_LABEL, yesNoLabel } from '../../src/shared/metrics/board';
import { PACE_LABEL, paceLabel } from '../../src/shared/metrics/pace';

/** ひらがな・カタカナ・漢字・全角記号（英語表示の画面の枠に残っていてはいけない文字） */
const JA = /[　-ヿ一-鿿＀-￯]/;

/** tests/app/home.test.tsx と同じ組み立て（Worker と同じ手順でフィクスチャの応答を作る） */
async function fixtures(viewer = 'preview@daijob.com') {
  const today = todayJst();
  const log = mockRefreshLog()[0];
  const refresh = { dataVersion: String(log.run_date), dataDate: addDays(today, -1), refreshedAt: String(log.finished_at), refreshStatus: 'ok' as const, lastError: null };
  const month = monthOf(today);
  const core = await loadBoardCore(new MockBqClient(), month, refresh);
  const board = mergeBoard(core, new Map(), new Map(), viewer, 5);
  const me = { email: viewer, name: 'テスト', verified: false, authMode: 'mock', mock: true, ownerUserId: null, overrideCompanyIds: [], canEdit: false };
  const meta = { dataVersion: refresh.dataVersion, dataDate: refresh.dataDate, refreshedAt: refresh.refreshedAt, refreshStatus: 'ok', asOf: today, month, bizDays: monthProgress(month, refresh.dataDate), ownerSource: 'sales_staff', scoutLimitPeriodDefault: 'month', benchMinN: 5, login: { availableFrom: '2026-05-15' }, caveats: CAVEATS, holidaysVersion: '2026-10', dataSchemaVersion: 1, mock: true };
  return { board, me, meta, month };
}

describe('ホーム（ボード）の英語表示（/en）', () => {
  beforeEach(async () => {
    clearResourceCache();
    // 表示言語は URL（/en）で決まる（App が setLang する）。描画の前の言語も英語にしておく
    setLang('en');
    window.history.replaceState(null, '', '/en/');
    const f = await fixtures();
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith('/api/meta')) return Response.json(f.meta);
      if (url.startsWith('/api/me')) return Response.json(f.me);
      if (url.startsWith('/api/board')) return Response.json(f.board);
      return Response.json({ error: 'nf', code: 'notFound' }, { status: 404 });
    }) as typeof fetch;
  });
  afterEach(() => {
    cleanup();
    setLang('ja');
    window.history.replaceState(null, '', '/');
  });

  it('見出し・KPI タイル・フィルタ・表の見出し・凡例・フッターが英語になり、画面の枠に日本語が残らない', async () => {
    render(<App />);
    await waitFor(() => expect(screen.getByRole('table', { name: 'Results by contracted company' })).toBeTruthy());
    const table = screen.getByRole('table', { name: 'Results by contracted company' });

    // 見出しと、その下の一行（月・営業日・データの最終日）
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Contracted company board');
    const head = document.querySelector('.page-head')!;
    expect(head.querySelector('.context')?.textContent).toMatch(/^[A-Z][a-z]{2} \d{4} \(contracted companies · \d+\/\d+ business days elapsed · \d+%\) · data through \d{4}-\d{2}-\d{2}$/);
    expect(screen.getByRole('button', { name: 'Refresh' }).getAttribute('title')).toBe('Discard the cache and reload');
    expect(head.textContent).not.toMatch(JA);

    // KPI タイル: 見出し・内訳のラベル。英語では数字に「社」を付けない
    const strip = screen.getByRole('group', { name: 'Overall metrics' });
    expect(Array.from(strip.querySelectorAll('.kpi .t')).map((e) => e.textContent)).toEqual(['Contracted companies', 'Active companies (last login within 30 days)', 'Companies using scouts (usage rate)', 'Scout quota utilization']);
    for (const kpi of strip.querySelectorAll('.kpi')) {
      const cells = kpi.querySelectorAll('.split .cell');
      expect(cells[0].querySelector('.k')?.textContent).toBe('Ad posting');
      expect(cells[1].querySelector('.k')?.textContent).toBe('Success fee');
      expect(kpi.querySelector('.split')?.getAttribute('aria-label')).toBe('Breakdown by contract plan');
    }
    expect(strip.querySelectorAll('.kpi')[0].querySelector('.v')?.textContent).toMatch(/^[\d,]+$/);
    expect(strip.querySelectorAll('.kpi')[2].querySelector('.v')?.textContent).toMatch(/^[\d,]+\(\d+%\)$/);
    expect(strip.querySelectorAll('.kpi')[0].querySelector('.split .cell.ad .v2')?.textContent).toMatch(/^[\d,]+$/);
    expect(strip.querySelectorAll('.kpi')[3].querySelector('.split .cell.ad .v2')?.textContent).toMatch(/^(\d+%|–)$/);
    expect(strip.textContent).not.toMatch(JA);

    // フィルタ行: チップ・プルダウン・選択肢
    const bar = screen.getByRole('search', { name: 'Filters' });
    expect(within(bar).getByRole('button', { name: /My accounts/ })).toBeTruthy();
    for (const label of ['CS owner', 'Company type', 'Contract plan']) {
      expect(screen.getByLabelText(`Filter by ${label}`).textContent).toBe(label);
      expect(screen.getByRole('group', { name: label })).toBeTruthy();
    }
    const optionTexts = (label: string) => Array.from((screen.getByLabelText(label) as HTMLSelectElement).options).map((o) => o.textContent);
    expect(optionTexts('Contract end')).toEqual(['All', 'Within 30 days', 'Within 60 days', '90+ days away']);
    expect(optionTexts('Job postings')).toEqual(['All', 'Yes', 'No']);
    expect(optionTexts('Scouts sent')).toEqual(['All', 'Yes', 'No']);
    expect(screen.getByLabelText('Search by company name').getAttribute('placeholder')).toBe('Search by company name');
    // 企業種別・契約体系の選択肢は表示名だけ英語（値は日本語のまま → URL で確かめる）
    const typeGroup = screen.getByRole('group', { name: 'Company type' });
    expect(Array.from(typeGroup.querySelectorAll('label > span:not(.cnt)')).map((e) => e.textContent)).toEqual(expect.arrayContaining(['DA', 'RPO', 'Direct', 'Agency', 'Staffing']));
    expect(typeGroup.textContent).not.toMatch(JA);
    const planGroup = screen.getByRole('group', { name: 'Contract plan' });
    expect(Array.from(planGroup.querySelectorAll('label > span:not(.cnt)')).map((e) => e.textContent)).toEqual(expect.arrayContaining(['Ad posting', 'Success fee (with setup fee)', 'Success fee (no setup fee)']));
    expect(planGroup.textContent).not.toMatch(JA);
    // CS 担当の選択肢は人名（訳さない）。未設定だけ表示名が英語になる
    const ownerLabels = Array.from(screen.getByRole('group', { name: 'CS owner' }).querySelectorAll('label > span:not(.cnt)')).map((e) => e.textContent);
    expect(ownerLabels).not.toContain('(未設定)');
    // 人名（CS 担当の選択肢）を除いたフィルタ行に日本語が無い
    const barClone = bar.cloneNode(true) as HTMLElement;
    barClone.querySelector('[role=group][aria-label="CS owner"]')?.remove();
    expect(barClone.textContent).not.toMatch(JA);
    for (const el of barClone.querySelectorAll('[title], [aria-label], [placeholder]')) for (const a of ['title', 'aria-label', 'placeholder']) expect(el.getAttribute(a) ?? '').not.toMatch(JA);

    // 表の見出し（グループ行・列行）とツールチップ
    const metricHeaders = Array.from(table.querySelectorAll('thead tr.metrics th')).map((h) => h.textContent?.replace(/[▲▼]/g, '').trim());
    expect(metricHeaders).toEqual(['Type', 'CS owner', 'Company', 'Jobs / quota', 'Views', 'Apps', 'Sent / quota', 'Interested', 'In selection', 'Hires']);
    const groupHeaders = Array.from(table.querySelectorAll('thead tr.groups th')).map((h) => h.textContent?.replace(/[▲▼]/g, '').trim());
    expect(groupHeaders[0]).toMatch(/^Companies \([\d,]+\)$/);
    expect(groupHeaders.slice(1)).toEqual(['Applications', 'Scouts', 'Selection', 'Last login', 'Days left']);
    const login = screen.getByRole('columnheader', { name: /Last login/ });
    expect(login.getAttribute('rowspan')).toBe('2');
    expect(login.getAttribute('title')).toContain('2026-05-15');
    expect(login.getAttribute('title')).toContain('"No record"');
    // 指標（参考）の名前と式は src/shared/metrics/definitions.ts の英語版
    expect(screen.getByRole('columnheader', { name: 'Sent / quota' }).getAttribute('title')).toMatch(/^Sent \/ quota\nReference: Scout quota utilization \(Scouts sent this month ÷ scout quota/);
    for (const th of table.querySelectorAll('thead th')) {
      expect(th.textContent ?? '').not.toMatch(JA);
      expect(th.getAttribute('title') ?? '').not.toMatch(JA);
    }

    // 表の本体: 種別のバッジ・実績のセル（値とツールチップ）は英語。企業名・担当の名前はそのまま
    const rows = Array.from(table.querySelectorAll('tbody tr'));
    expect(rows.length).toBeGreaterThan(15);
    for (const tr of rows) {
      expect(tr.getAttribute('aria-label')).toMatch(/^Open details for ./);
      const type = tr.querySelector('td.col-type')!;
      expect(type.textContent ?? '').not.toMatch(JA);
      expect(type.getAttribute('title')).toMatch(/^Company type: (Direct|Agency|Staffing|Unknown|NW)(\. \d+ accounts \([A-Za-z, ]+\))?$/);
      expect(tr.querySelector('td.col-owner')!.getAttribute('title')).toMatch(/^(Owner: .+|No owner set)$/);
      expect(tr.querySelector('td.company .nm')!.getAttribute('title')).toMatch(/ \((Ad posting|Success fee \((with setup fee|no setup fee|setup fee unknown)\)|Internal|Unknown)\)$/);
      for (const td of tr.querySelectorAll('td.info')) {
        expect(td.textContent ?? '').not.toMatch(JA);
        expect(td.getAttribute('title') ?? '').not.toMatch(JA);
      }
      expect(tr.querySelector('td[data-col=login]')!.textContent).toMatch(/^(No record|\d{1,2}\/\d{1,2})$/);
      expect(tr.querySelector('td[data-col=daysToEnd]')!.textContent).toMatch(/^(No end|[\d,]+ days?|Ending soon|Active)$/);
    }
    const sentTitle = rows[0].querySelector('td[data-col=sent]')!.getAttribute('title')!;
    expect(sentTitle.split('\n')[0]).toMatch(/^Sent \/ quota: [\d,]+ \/ ([\d,]+|–)$/);
    expect(sentTitle.split('\n')[1]).toMatch(/^Utilization (\d+%|–)( · expected [\d,]+)? · pace: (No quota|Too early to judge|Behind|Caution|On track|Ahead)$/);

    // 凡例とフッター
    const foot = document.querySelector('.board-foot')!;
    expect(foot.querySelector('.legend')?.getAttribute('aria-label')).toBe('Color legend');
    expect(foot.textContent).toContain('no login for 30+ days');
    expect(foot.textContent).toContain('Ad-posting companies (contract plan');
    expect(foot.textContent).toContain('Contracted companies only · ');
    expect(foot.textContent).not.toMatch(JA);
    expect(document.querySelector('p.footer')?.textContent).toBe(`Showing ${rows.length} companies (contracted companies only). Click a row to open the company details (contract, trends, scout targets, selection status).`);

    // 値は日本語のまま: 「Direct」だけ外すと URL の type に日本語の値（紹介・派遣）が入り、行が減る
    const box = Array.from(typeGroup.querySelectorAll('label')).find((l) => l.querySelector('span')?.textContent === 'Direct')!.querySelector('input') as HTMLInputElement;
    expect(box.checked).toBe(true);
    fireEvent.click(box);
    await waitFor(() => expect(decodeURIComponent(window.location.search)).toMatch(/type=[^&]*紹介/));
    expect(decodeURIComponent(window.location.search)).not.toMatch(/Agency|Direct/);
    // URL の言語（/en）は保たれる
    expect(window.location.pathname).toMatch(/^\/en\/?$/);
    await waitFor(() => expect(table.querySelectorAll('tbody tr').length).toBeLessThan(rows.length));
    expect(screen.getByLabelText('Filter by Company type').classList.contains('on')).toBe(true);
    expect(screen.getByRole('button', { name: /Clear \(1\)/ })).toBeTruthy();
  });

  it('該当なしの表示も英語（絞り込みのクリアで戻る）', async () => {
    window.history.replaceState(null, '', '/en/?q=zzzzzzzz');
    render(<App />);
    await waitFor(() => expect(screen.getByText('No matching companies')).toBeTruthy());
    expect(screen.getByText('Change the filters or clear them')).toBeTruthy();
    expect(document.querySelector('p.footer')?.textContent).toMatch(/^Showing 0 companies /);
    expect(document.querySelector('.main')?.textContent).not.toMatch(JA);
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    await waitFor(() => expect(screen.getByRole('table', { name: 'Results by contracted company' })).toBeTruthy());
    expect(window.location.search).not.toContain('q=');
  });
});

describe('ボードのラベル関数（表示言語に従う。日本語の定数は変えない）', () => {
  afterEach(() => setLang('ja'));

  it('日本語では定数と同じ値、英語では英語の表示名を返す', () => {
    const tile = { key: 'scoutUtil', label: 'スカウト消化率' };
    expect(endingLabel('over90')).toBe(ENDING_LABEL.over90);
    expect(yesNoLabel('yes')).toBe(YES_NO_LABEL.yes);
    for (const c of BOARD_COLUMNS) expect(boardColumnLabel(c.key)).toBe(c.label);
    expect(boardGroupLabel('スカウト')).toBe('スカウト');
    expect(kpiLabel(tile)).toBe('スカウト消化率');
    expect(paceLabel('behind')).toBe(PACE_LABEL.behind);

    setLang('en');
    expect(endingLabel('over90')).toBe('90+ days away');
    expect(yesNoLabel('no')).toBe('No');
    for (const c of BOARD_COLUMNS) expect(boardColumnLabel(c.key)).not.toMatch(JA);
    for (const g of new Set(BOARD_COLUMNS.map((c) => c.group))) expect(boardGroupLabel(g)).not.toMatch(JA);
    expect(boardGroupLabel('')).toBe('');
    expect(kpiLabel(tile)).toBe('Scout quota utilization');
    // 辞書に無いキーは日本語の見出しをそのまま返す
    expect(kpiLabel({ key: 'other', label: 'その他' })).toBe('その他');
    expect(boardColumnLabel('unknown')).toBe('unknown');
    expect(paceLabel('on')).toBe('On track');
    // 定数（キーと値）は日本語のまま
    expect(ENDING_LABEL.over90).toBe('90 日以上先');
    expect(BOARD_COLUMNS[0].label).toBe('掲載 / 枠');
  });
});
