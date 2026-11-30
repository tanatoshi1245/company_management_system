import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { setLang } from '../../src/shared/i18n/lang';
import { ATTRIBUTE_LABEL, ATTRIBUTE_TYPES, JOB_CONDITION_LABEL, JOB_CONDITION_TYPES, SCOUT_UNUSED_REASONS, SELECTION_CARD_KEYS, SELECTION_CARD_LABEL } from '../../src/shared/labels';
import type { JobRow, JobsResponse, ScoutUnusedRow } from '../../src/shared/schema/company';
import { COMPANY_TABS, type AttributeBreakdown } from '../../src/app/features/company/companyModel';
import { AttributePiePanel, PIE_MODE_LABEL, pieModeLabel, type PieMode } from '../../src/app/features/company/components/AttributePiePanel';
import { JobConditionsPanel } from '../../src/app/features/company/components/JobConditionsPanel';
import { SelectionPanel } from '../../src/app/features/company/components/SelectionPanel';
import { ScoutUnusedPanel } from '../../src/app/features/company/components/ScoutUnusedPanel';
import { SeriesTable } from '../../src/app/features/company/components/SeriesTable';
import { CompanyTabs } from '../../src/app/features/company/components/CompanyTabs';
import { tp } from '../../src/app/features/company/locale.panels';

/** 企業詳細のパネルを小さな props で直接描画し、表示言語ごとの文言を確かめる（App・fetch は使わない） */
afterEach(() => {
  cleanup();
  setLang('ja');
});

const JA = /[ぁ-んァ-ヶ一-龠]/;
const texts = (els: HTMLElement[]) => els.map((e) => e.textContent?.trim());

const selection: Record<string, number> = { st06_interview_adjusting: 3, st07_interview_1st: 2, st08_interview_2nd: 1, st09_interview_3rd: 0, st10_interview_final: 0, st11_hired: 4 };

const emptyBreakdown = (): Record<PieMode, Record<string, AttributeBreakdown[]>> => ({ sent: {}, replied: {}, viewed: {}, applied: {} });
const breakdown = (): Record<PieMode, Record<string, AttributeBreakdown[]>> => ({
  ...emptyBreakdown(),
  sent: {
    japanese_level: [
      { value: '6. ネイティヴ', count: 6 },
      { value: '5. 流暢', count: 4 },
    ],
  },
});

const job = (over: Partial<JobRow>): JobRow => ({ key: '101', title: 'Backend Engineer', account: '直接', direct: false, publishFrom: '2026-10-01', publishTo: null, updatedOn: null, live: true, views: 10, apps: 2, hiresApp: 0, st: {}, cond: { japanese: 'ビジネス会話', english: '流暢', occupation: 'IT・通信', location: '東京都', salary: '600〜800万円' }, hot: null, ...over });
const jobs = (rows: JobRow[]): JobsResponse => ({ from: '2026-10', to: '2026-11', account: null, job: null, rows, monthly: [] });

const REASON = SCOUT_UNUSED_REASONS.find((r) => r.startsWith('5.')) ?? '5. 応募で十分間に合うのでスカウト不要';
const unusedRows: ScoutUnusedRow[] = [
  { month: '2026-10', reason: REASON, remarks: '担当者が休職中', source: 'app' },
  { month: '2026-09', reason: null, remarks: null, source: 'sheet' },
];

describe('CompanyTabs', () => {
  it('英語: タブの表示名と読み上げ名', () => {
    setLang('en');
    render(<CompanyTabs value="jobs" onChange={() => {}} />);
    expect(screen.getByRole('tablist', { name: 'Company detail tabs' })).toBeTruthy();
    expect(texts(screen.getAllByRole('tab'))).toEqual(['Job performance', 'Scout performance', 'Selection status']);
    expect(screen.getByRole('tab', { name: 'Job performance' }).getAttribute('aria-selected')).toBe('true');
  });

  it('日本語: COMPANY_TABS の表示名のまま', () => {
    render(<CompanyTabs value="scout" onChange={() => {}} />);
    expect(screen.getByRole('tablist', { name: '企業詳細のタブ' })).toBeTruthy();
    expect(texts(screen.getAllByRole('tab'))).toEqual(COMPANY_TABS.map((t) => t.label));
    for (const t of COMPANY_TABS) expect(tp().tabs[t.key]).toBe(t.label);
  });
});

describe('SelectionPanel', () => {
  it('英語: 見出し・カードの表示名・単位・求人選択時のリード', () => {
    setLang('en');
    const { container } = render(<SelectionPanel selection={selection} lead="Oct–Nov total" jobLabel="Backend Engineer" />);
    const card = screen.getByTestId('summary-selection');
    expect(card.getAttribute('aria-label')).toBe('Selection status');
    expect(texts(Array.from(card.querySelectorAll<HTMLElement>('.stat .t')))).toEqual(['Scheduling interview', '1st interview', '2nd interview', '3rd interview', 'Final interview', 'Hired']);
    expect(card.querySelector('[data-stat="st11_hired"] .v')?.textContent).toBe('4people');
    expect(card.querySelector('.lead')?.textContent).toBe('Oct–Nov total · Job: Backend Engineer (applications only)');
    expect(card.querySelector('[role="tooltip"]')?.textContent).toMatch(/current selection status.*A job is selected, so applications only$/);
    expect(container.textContent).not.toMatch(JA);
  });

  it('英語: 求人未選択ならリードは受け取ったまま、説明は応募とスカウトの両方', () => {
    setLang('en');
    render(<SelectionPanel selection={selection} lead="Oct–Nov total" />);
    const card = screen.getByTestId('summary-selection');
    expect(card.querySelector('.lead')?.textContent).toBe('Oct–Nov total');
    expect(card.querySelector('[role="tooltip"]')?.textContent).toMatch(/Both applications and scouts$/);
  });

  it('日本語: 変わらない', () => {
    render(<SelectionPanel selection={selection} lead="10月〜11月 の累積" jobLabel="Backend Engineer" />);
    const card = screen.getByTestId('summary-selection');
    expect(card.getAttribute('aria-label')).toBe('選考状況');
    expect(texts(Array.from(card.querySelectorAll<HTMLElement>('.stat .t')))).toEqual(SELECTION_CARD_KEYS.map((k) => SELECTION_CARD_LABEL[k]));
    expect(card.querySelector('[data-stat="st06_interview_adjusting"] .v')?.textContent).toBe('3人');
    expect(card.querySelector('.lead')?.textContent).toBe('10月〜11月 の累積・求人: Backend Engineer（応募経由のみ）');
    expect(card.querySelector('[role="tooltip"]')?.textContent).toBe('選択期間に応募した人と「興味あり」返信した人のうち、今の選考ステータスが各段階にある人数（現在値のみ。ステータスの履歴は無いので「通過した人数」ではない）。辞退・見送り・不採用・連絡前は出さない。求人を選んでいるので応募経由だけ');
  });
});

describe('AttributePiePanel', () => {
  it('英語: 属性タブ・対象の切替・空の状態', () => {
    setLang('en');
    render(<AttributePiePanel title="Who we scout" help="help" breakdown={emptyBreakdown()} range="Oct–Nov" modes={['sent', 'replied']} testId="pie-scout" />);
    const card = screen.getByTestId('pie-scout');
    expect(texts(within(card).getAllByRole('tab'))).toEqual(['Japanese level', 'English level', 'Residence', 'Experience', 'Desired job', 'Current income', 'Desired income', 'Age']);
    expect(within(card).getByRole('tablist', { name: 'Who we scout: attributes' })).toBeTruthy();
    const toggle = within(card).getByRole('group', { name: 'Who we scout: members to show' });
    expect(texts(within(toggle).getAllByRole('button'))).toEqual(['Sent', 'Interested']);
    expect(card.querySelector('.lead')?.textContent).toBe('Oct–Nov');
    expect(card.querySelector('.empty')?.textContent).toBe('No data for this period');
  });

  it('英語: 円グラフの読み上げ名と値の表示名（値そのものは日本語のまま渡す）、取得失敗の文言', () => {
    setLang('en');
    const { unmount } = render(<AttributePiePanel title="Who we scout" help="help" breakdown={breakdown()} range="Oct–Nov" modes={['sent', 'replied']} testId="pie-scout" />);
    const card = screen.getByTestId('pie-scout');
    expect(within(card).getByRole('group', { name: 'Japanese level breakdown (Sent)' })).toBeTruthy();
    expect(texts(Array.from(card.querySelectorAll<HTMLElement>('.pie-legend .lbl')))).toEqual(['6. Native', '5. Fluent']);
    // 興味あり に切り替えるとデータが無い
    fireEvent.click(within(card).getByRole('button', { name: 'Interested' }));
    expect(card.querySelector('.empty')?.textContent).toBe('No data for this period');
    unmount();
    render(<AttributePiePanel title="Who views the jobs" help="help" breakdown={emptyBreakdown()} range="Oct–Nov" modes={['viewed', 'applied']} state="error" testId="pie-views" />);
    expect(texts(within(screen.getByRole('group', { name: 'Who views the jobs: members to show' })).getAllByRole('button'))).toEqual(['Viewed', 'Applied']);
    expect(screen.getByTestId('pie-views').querySelector('.empty')?.textContent).toBe('Could not load the attribute breakdown');
  });

  it('日本語: 変わらない（PIE_MODE_LABEL・ATTRIBUTE_LABEL と同じ）', () => {
    for (const m of Object.keys(PIE_MODE_LABEL) as PieMode[]) expect(pieModeLabel(m)).toBe(PIE_MODE_LABEL[m]);
    render(<AttributePiePanel title="誰にスカウトを送っているか" help="help" breakdown={breakdown()} range="10月〜11月" modes={['sent', 'replied']} testId="pie-scout" />);
    const card = screen.getByTestId('pie-scout');
    expect(texts(within(card).getAllByRole('tab'))).toEqual(ATTRIBUTE_TYPES.map((t) => ATTRIBUTE_LABEL[t]));
    expect(within(card).getByRole('tablist', { name: '誰にスカウトを送っているかの属性' })).toBeTruthy();
    expect(texts(within(within(card).getByRole('group', { name: '誰にスカウトを送っているかの対象' })).getAllByRole('button'))).toEqual(['送信', '興味あり']);
    expect(card.querySelector('.lead')?.textContent).toBe('10月〜11月 の分');
    expect(within(card).getByRole('group', { name: '日本語レベル の内訳（送信）' })).toBeTruthy();
    expect(texts(Array.from(card.querySelectorAll<HTMLElement>('.pie-legend .lbl')))).toEqual(['6. ネイティヴ', '5. 流暢']);
    fireEvent.click(within(card).getByRole('button', { name: '興味あり' }));
    expect(card.querySelector('.empty')?.textContent).toBe('この期間のデータがありません');
  });
});

describe('JobConditionsPanel', () => {
  it('英語: 見出し・項目タブ・リード・円グラフ', () => {
    setLang('en');
    render(<JobConditionsPanel jobs={jobs([job({}), job({ key: '102', title: 'QA', cond: { japanese: 'ネイティヴ', english: '', occupation: 'IT・通信', location: '大阪府', salary: '応相談' } })])} state="ready" errorCode={null} range="Oct–Nov" selected="" />);
    const card = screen.getByTestId('job-conditions');
    expect(card.getAttribute('aria-label')).toBe('Conditions of posted jobs');
    expect(card.querySelector('h2')?.textContent).toMatch(/^Conditions of posted jobs /);
    expect(texts(within(card).getAllByRole('tab'))).toEqual(['Japanese level', 'English level', 'Location', 'Job category', 'Salary band']);
    expect(within(card).getByRole('tablist', { name: 'Conditions of posted jobs: items' })).toBeTruthy();
    expect(card.querySelector('.lead')?.textContent).toBe('Oct–Nov · 2 job postings');
    expect(within(card).getByRole('group', { name: 'Japanese level breakdown (posted jobs)' })).toBeTruthy();
    expect(texts(Array.from(card.querySelectorAll<HTMLElement>('.pie-legend .lbl')))).toEqual(['Native', 'Business conversation']);
    expect(card.querySelector('[role="tooltip"]')?.textContent).not.toMatch(JA);
  });

  it('英語: 空の状態と取得失敗', () => {
    setLang('en');
    const { unmount } = render(<JobConditionsPanel jobs={jobs([])} state="ready" errorCode={null} range="Oct–Nov" selected="" />);
    expect(screen.getByTestId('job-conditions').querySelector('.empty')?.textContent).toBe('No job postings had views or applications in this period');
    expect(screen.getByTestId('job-conditions').querySelector('.lead')?.textContent).toBe('Oct–Nov');
    unmount();
    const bq = render(<JobConditionsPanel jobs={null} state="error" errorCode="bq" range="Oct–Nov" selected="" />);
    expect(screen.getByTestId('job-conditions').textContent).toContain('Per-job data is waiting for BigQuery access to be granted (task 8 in the README)');
    bq.unmount();
    render(<JobConditionsPanel jobs={null} state="error" errorCode="error" range="Oct–Nov" selected="" />);
    expect(screen.getByTestId('job-conditions').querySelector('.empty')?.textContent).toBe('Could not load the job conditions');
  });

  it('英語: 求人を選ぶと条件の一覧。値は表示名に直し、職種などの自由な値と求人タイトルはそのまま', () => {
    setLang('en');
    const direct = job({ key: 'direct', title: '企業への直接応募', direct: true, cond: null });
    const data = jobs([job({ cond: { japanese: 'ビジネス会話', english: '', occupation: 'IT・通信', location: '東京都', salary: '600〜800万円' } }), direct]);
    const one = render(<JobConditionsPanel jobs={data} state="ready" errorCode={null} range="Oct–Nov" selected="101" />);
    const list = screen.getByTestId('job-cond-one');
    expect(list.getAttribute('aria-label')).toBe('Conditions of Backend Engineer');
    expect(texts(Array.from(list.querySelectorAll<HTMLElement>('dt')))).toEqual(['Japanese level', 'English level', 'Location', 'Job category', 'Salary band']);
    expect(texts(Array.from(list.querySelectorAll<HTMLElement>('dd')))).toEqual(['Business conversation', 'Not set', 'Tokyo', 'IT・通信', '¥6M–8M']);
    expect(screen.getByTestId('job-conditions').querySelector('.lead')?.textContent).toBe('Oct–Nov · Job: Backend Engineer');
    expect(screen.queryByRole('tablist')).toBeNull();
    one.unmount();
    const dir = render(<JobConditionsPanel jobs={data} state="ready" errorCode={null} range="Oct–Nov" selected="direct" />);
    expect(screen.getByTestId('job-conditions').querySelector('.empty')?.textContent).toBe('Direct applications to the company have no job conditions');
    dir.unmount();
    // 期間内にデータの無い求人（一覧に無いキー）
    const gone = render(<JobConditionsPanel jobs={data} state="ready" errorCode={null} range="Oct–Nov" selected="999" />);
    expect(screen.getByTestId('job-conditions').querySelector('.empty')?.textContent).toBe('This job has no data in this period');
    expect(screen.getByTestId('job-conditions').querySelector('.lead')?.textContent).toBe('Oct–Nov · Job: Job 999');
    gone.unmount();
    render(<JobConditionsPanel jobs={jobs([job({})])} state="ready" errorCode={null} range="Oct–Nov" selected="direct" />);
    expect(screen.getByTestId('job-conditions').querySelector('.lead')?.textContent).toBe('Oct–Nov · Job: Direct application to the company');
  });

  it('日本語: 変わらない', () => {
    const data = jobs([job({ cond: { japanese: 'ビジネス会話', english: '', occupation: 'IT・通信', location: '東京都', salary: '600〜800万円' } })]);
    const pie = render(<JobConditionsPanel jobs={data} state="ready" errorCode={null} range="10月〜11月" selected="" />);
    const card = screen.getByTestId('job-conditions');
    expect(card.getAttribute('aria-label')).toBe('掲載した求人の条件');
    expect(texts(within(card).getAllByRole('tab'))).toEqual(JOB_CONDITION_TYPES.map((t) => JOB_CONDITION_LABEL[t]));
    expect(within(card).getByRole('tablist', { name: '掲載した求人の条件の項目' })).toBeTruthy();
    expect(card.querySelector('.lead')?.textContent).toBe('10月〜11月 の分・1 件');
    expect(within(card).getByRole('group', { name: '日本語レベル の内訳（掲載した求人）' })).toBeTruthy();
    expect(card.querySelector('[role="tooltip"]')?.textContent).toMatch(/^選択期間に閲覧か応募があった求人（日英のセットは 1 件）の条件の内訳。.*求人を選ぶとその求人の条件を一覧で表示$/);
    pie.unmount();
    const one = render(<JobConditionsPanel jobs={data} state="ready" errorCode={null} range="10月〜11月" selected="101" />);
    const list = screen.getByTestId('job-cond-one');
    expect(list.getAttribute('aria-label')).toBe('Backend Engineer の条件');
    expect(texts(Array.from(list.querySelectorAll<HTMLElement>('dd')))).toEqual(['ビジネス会話', '未設定', '東京都', 'IT・通信', '600〜800万円']);
    expect(screen.getByTestId('job-conditions').querySelector('.lead')?.textContent).toBe('10月〜11月 の分・求人: Backend Engineer');
    one.unmount();
    const gone = render(<JobConditionsPanel jobs={data} state="ready" errorCode={null} range="10月〜11月" selected="999" />);
    expect(screen.getByTestId('job-conditions').querySelector('.lead')?.textContent).toBe('10月〜11月 の分・求人: 求人 999');
    expect(screen.getByTestId('job-conditions').querySelector('.empty')?.textContent).toBe('この期間にデータが無い求人です');
    gone.unmount();
    render(<JobConditionsPanel jobs={jobs([])} state="ready" errorCode={null} range="10月〜11月" selected="direct" />);
    expect(screen.getByTestId('job-conditions').querySelector('.lead')?.textContent).toBe('10月〜11月 の分・求人: 企業への直接応募');
  });
});

describe('ScoutUnusedPanel', () => {
  it('英語: 見出し・表の見出し・理由の表示名・出所。補足はそのまま', () => {
    setLang('en');
    render(<ScoutUnusedPanel rows={unusedRows} />);
    const card = screen.getByRole('region', { name: 'Scout non-use records' });
    expect(card.querySelector('.lead')?.textContent).toBe('2 records (within the contract period)');
    expect(within(card).getByRole('link', { name: 'Register a reason' }).getAttribute('href')).toMatch(/\/scout-unused$/);
    const table = within(card).getByRole('table', { name: 'Table of scout non-use records' });
    expect(texts(within(table).getAllByRole('columnheader'))).toEqual(['Target month', 'Reason', 'Note', 'Source']);
    const [first, second] = within(table).getAllByRole('row').slice(1);
    expect(texts(within(first).getAllByRole('cell'))).toEqual(['Oct 2026', '5. Applications are enough; no need for scouts', '担当者が休職中', 'App']);
    expect(texts(within(second).getAllByRole('cell'))).toEqual(['Sep 2026', '–', '–', 'Sheet']);
    expect(card.querySelector('[role="tooltip"]')?.textContent).not.toMatch(JA);
  });

  it('英語: 記録なし・1 件', () => {
    setLang('en');
    const none = render(<ScoutUnusedPanel rows={[]} />);
    expect(none.container.querySelector('.empty')?.textContent).toBe('No non-use records');
    expect(none.container.querySelector('.lead')?.textContent).toBe('');
    none.unmount();
    const one = render(<ScoutUnusedPanel rows={unusedRows.slice(0, 1)} />);
    expect(one.container.querySelector('.lead')?.textContent).toBe('1 record (within the contract period)');
  });

  it('日本語: 変わらない', () => {
    const full = render(<ScoutUnusedPanel rows={unusedRows} />);
    const card = screen.getByRole('region', { name: 'スカウト未利用状況' });
    expect(card.querySelector('.lead')?.textContent).toBe('2 件（契約期間中）');
    expect(within(card).getByRole('link', { name: '理由を登録する' })).toBeTruthy();
    const table = within(card).getByRole('table', { name: 'スカウト未利用の記録' });
    expect(texts(within(table).getAllByRole('columnheader'))).toEqual(['対象月', '理由', '補足', '出所']);
    const [first, second] = within(table).getAllByRole('row').slice(1);
    expect(texts(within(first).getAllByRole('cell'))).toEqual(['2026年10月', REASON, '担当者が休職中', 'アプリ']);
    expect(texts(within(second).getAllByRole('cell'))).toEqual(['2026年9月', '–', '–', 'シート']);
    full.unmount();
    const none = render(<ScoutUnusedPanel rows={[]} />);
    expect(none.container.querySelector('.empty')?.textContent).toBe('未利用の記録はありません');
  });
});

describe('SeriesTable', () => {
  const cols = [
    { label: 'Views', values: [10, 20] },
    { label: 'Applications', values: [1, 2] },
  ];

  it('英語: 月の見出しと月の表記', () => {
    setLang('en');
    render(<SeriesTable months={['2026-10', '2026-11']} cols={cols} ariaLabel="Views and applications" />);
    const table = screen.getByRole('table', { name: 'Views and applications' });
    expect(texts(within(table).getAllByRole('columnheader'))).toEqual(['Month', 'Views', 'Applications']);
    expect(texts(within(table).getAllByRole('row').slice(1).map((r) => within(r).getAllByRole('cell')[0]))).toEqual(['Oct', 'Nov']);
  });

  it('先頭列の見出し（xLabel）とキーの表示（formatX）は呼び出し側で差し替えられる（週別 / 日別）', () => {
    setLang('en');
    render(<SeriesTable months={['2026-11-23', '2026-11-24']} cols={cols} ariaLabel="Daily" xLabel="Date" formatX={(k) => `d:${k.slice(8)}`} />);
    const table = screen.getByRole('table', { name: 'Daily' });
    expect(texts(within(table).getAllByRole('columnheader'))).toEqual(['Date', 'Views', 'Applications']);
    expect(texts(within(table).getAllByRole('row').slice(1).map((r) => within(r).getAllByRole('cell')[0]))).toEqual(['d:23', 'd:24']);
  });

  it('日本語: 変わらない', () => {
    render(<SeriesTable months={['2026-10', '2026-11']} cols={cols} ariaLabel="閲覧と応募" />);
    const table = screen.getByRole('table', { name: '閲覧と応募' });
    expect(texts(within(table).getAllByRole('columnheader'))).toEqual(['月', 'Views', 'Applications']);
    expect(texts(within(table).getAllByRole('row').slice(1).map((r) => within(r).getAllByRole('cell')[0]))).toEqual(['10月', '11月']);
  });
});
