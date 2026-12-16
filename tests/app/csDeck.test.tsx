import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import App from '../../src/app/App';
import { clearResourceCache } from '../../src/app/lib/useResource';
import { MockBqClient } from '../../src/worker/bq/mockClient';
import { loadBoardCore, mergeBoard } from '../../src/worker/services/boardService';
import { loadAttributes, loadCompanyCore, loadJobs, mergeCompanyDetail } from '../../src/worker/services/companyService';
import { mockRefreshLog } from '../../src/worker/bq/fixtures';
import { addDays, addMonths, monthOf, todayJst } from '../../src/shared/calendar/periods';
import { monthProgress } from '../../src/shared/calendar/businessDays';
import { fmtInt } from '../../src/app/lib/format';
import { setLang } from '../../src/shared/i18n/lang';
import {
  buildDeckData,
  cleanInput,
  deckInsights,
  defaultDeckMonth,
  detailRange,
  fillSuggestions,
  moveSlide,
  orderedPreset,
  pdfFilename,
  periodStart,
  planSlides,
  proposedPlans,
  QUESTION_TEMPLATES,
  shownSlides,
  toEditable,
  validateInput,
  PERIOD_MONTHS_MAX,
} from '../../src/app/features/csDeck/csDeckModel';
import { CS_DECK_KINDS, CS_DECK_LANGS, CS_DECK_LIMITS, CS_DECK_SCENES, CS_DECK_TEMPLATES, emptyCsDeckInput, type CsDeckInput, type CsDeckKind, type CsDeckScene } from '../../src/shared/csDeck/schema';
import { DECK_PRESETS, TEMPLATE_NAME } from '../../src/shared/csDeck/presets';
import { TEMPLATES } from '../../src/app/features/csDeck/slides/registry';
import { DeckSlideView } from '../../src/app/features/csDeck/slides/_shared/DeckSlideView';

const VIEWER = 'cs@daijob.com';
const JA = /[ぁ-んァ-ヶ一-龠]/;

/** Worker と同じ組み立てで、ボードと企業詳細の応答を作る（サンプルデータ） */
async function fixtures(csDeck = true) {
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
  const me = { email: VIEWER, name: 'テスト', verified: true, authMode: 'google', mock: true, ownerUserId: null, overrideCompanyIds: [], canEdit: true };
  const meta = { dataVersion: refresh.dataVersion, dataDate: refresh.dataDate, refreshedAt: refresh.refreshedAt, refreshStatus: 'ok', asOf: today, month, bizDays: monthProgress(month, refresh.dataDate), ownerSource: 'sales_staff', scoutLimitPeriodDefault: 'month', benchMinN: 5, login: { availableFrom: '2026-05-15' }, caveats: [], holidaysVersion: 'x', dataSchemaVersion: 1, mock: true, appEnv: csDeck ? 'staging' : 'production', martEnv: 'prod', csDeck };
  // 契約が前月より前に始まっていて、前月に閲覧のある企業（前金 = 広告掲載型と、成果報酬を 1 社ずつ）
  const prev = addMonths(month, -1);
  const details = new Map<string, NonNullable<Awaited<ReturnType<typeof detail>>>>();
  for (const c of board.companies) {
    const d = await detail(c.id);
    if (d) details.set(c.id, d);
  }
  const usable = (kind: 'success' | 'other') =>
    board.companies.find((c) => {
      const d = details.get(c.id);
      return d && (kind === 'success' ? d.company.contractKind === 'success' : d.company.contractKind !== 'success') && monthOf(d.company.contract.from) < prev && (d.monthly.find((m) => m.month === prev)?.views ?? 0) > 0;
    });
  const company = usable('other') ?? board.companies[0];
  const successCompany = usable('success') ?? null;
  return { board, me, meta, month, prev, client, detail: async (id: string) => details.get(id) ?? null, company, successCompany };
}
type F = Awaited<ReturnType<typeof fixtures>>;
type Store = { saved: Map<string, { input: CsDeckInput; updatedAt: string }>; puts: { url: string; body: unknown }[]; calls: string[] };

function installFetch(f: F, store: Store) {
  globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? 'GET';
    store.calls.push(url);
    if (url.startsWith('/api/meta')) return Response.json(f.meta);
    if (url.startsWith('/api/me')) return Response.json(f.me);
    if (url.startsWith('/api/board')) return Response.json(f.board);
    let m = url.match(/^\/api\/companies\/(\d+)\/cs-deck\/(\d{4}-\d{2})\/(regular|renewal)$/);
    if (m) {
      const key = `${m[1]}|${m[2]}|${m[3]}`;
      if (method === 'PUT') {
        const body = JSON.parse(String(init?.body)) as CsDeckInput;
        store.puts.push({ url, body });
        store.saved.set(key, { input: body, updatedAt: `2026-11-30T03:00:0${store.puts.length}.000Z` });
        return Response.json({ companyId: m[1], month: m[2], scene: m[3], input: body, updatedBy: VIEWER, updatedAt: store.saved.get(key)!.updatedAt }, { status: 201 });
      }
      const s = store.saved.get(key);
      return Response.json({ companyId: m[1], month: m[2], scene: m[3], input: s?.input ?? null, updatedBy: s ? VIEWER : null, updatedAt: s?.updatedAt ?? null });
    }
    m = url.match(/^\/api\/companies\/(\d+)\/(attributes|jobs)\?from=(\d{4}-\d{2})&to=(\d{4}-\d{2})$/);
    if (m) return Response.json(m[2] === 'attributes' ? await loadAttributes(f.client, m[1], m[3], m[4], null, null) : await loadJobs(f.client, m[1], m[3], m[4], null, null));
    m = url.match(/^\/api\/companies\/(\d+)\?month=(\d{4}-\d{2})/);
    if (m) {
      const d = await f.detail(m[1]);
      if (d) return Response.json(d);
    }
    return Response.json({ error: 'nf', code: 'notFound' }, { status: 404 });
  }) as typeof fetch;
}

/** スライドに渡すデータ（属性・求人つき） */
async function deckData(f: F, id: string, month: string, scene: CsDeckScene, input: Pick<CsDeckInput, 'lang' | 'kind'>) {
  const detail = (await f.detail(id))!;
  const r = detailRange(detail, month, scene);
  return buildDeckData({ detail, month, scene, input, sample: true, attributes: await loadAttributes(f.client, id, r.from, r.to, null, null), jobs: await loadJobs(f.client, id, r.from, r.to, null, null) });
}

/** どの部品にも中身が入る入力 */
const fullInput = (lang: 'ja' | 'en', kind: CsDeckInput['kind'] = 'auto'): CsDeckInput => ({
  ...emptyCsDeckInput(lang),
  kind,
  hearingDate: '2026-11-28',
  questions: [lang === 'en' ? 'Are any candidates in your selection process now?' : '現在、選考中の候補者はいらっしゃいますか'],
  selection: [{ position: lang === 'en' ? 'Sales' : '営業', stage: '一次面接', count: 3, note: lang === 'en' ? 'Second interview next week' : '来週に二次面接' }],
  hearingMemo: lang === 'en' ? 'Offer planned in December' : '12 月に内定を出す予定',
  facts: [lang === 'en' ? 'Applications rose' : '応募が増えました'],
  issues: [lang === 'en' ? 'No scouts were sent' : 'スカウトの送信がありませんでした'],
  strategy: [{ title: lang === 'en' ? 'Send scouts steadily' : 'スカウト送信の強化', action: lang === 'en' ? 'Send about 13 every week' : '毎週 13 通を目安に送信します', when: lang === 'en' ? 'Weekly' : '毎週', goal: lang === 'en' ? '50 scouts sent' : 'スカウト送信 50 通' }],
  requests: [lang === 'en' ? 'Share your priority positions' : '注力したいポジションの共有'],
  rewrites: [{ label: lang === 'en' ? 'Job title' : '求人タイトル', before: lang === 'en' ? 'Sales' : '営業', after: lang === 'en' ? 'Bilingual sales (remote OK)' : 'バイリンガル営業（リモート可）' }],
  audienceNotes: [lang === 'en' ? 'Most applicants live in Tokyo' : '応募者は東京在住の方が中心です'],
  options: [{ name: 'Hot Job', when: '11/1–11/14', result: lang === 'en' ? 'Views doubled during the period' : '期間中の閲覧が 2 倍になりました' }],
  currentPrice: lang === 'en' ? '¥600,000' : '600,000 円',
  plans: [
    { name: lang === 'en' ? 'Proposal A' : 'ご提案 A', term: lang === 'en' ? '12 months' : '12 か月', jobs: '', scouts: lang === 'en' ? '150 / month' : '150 通 / 月', extras: 'Hot Job × 2', price: lang === 'en' ? '¥1,200,000' : '1,200,000 円' },
    { name: lang === 'en' ? 'Proposal B' : 'ご提案 B', term: lang === 'en' ? '6 months' : '6 か月', jobs: '', scouts: '', extras: '', price: lang === 'en' ? '¥660,000' : '660,000 円' },
  ],
  planNote: lang === 'en' ? 'Proposal A includes two Hot Job slots' : 'ご提案 A は Hot Job 2 枠つきです',
  schedule: { feedbackBy: '2027-02-03', applyBy: '2027-02-17', note: lang === 'en' ? 'We will send the application form' : '申込書をお送りします' },
  terms: { rate: lang === 'en' ? '25% of annual salary' : '理論年収の 25%', minFee: lang === 'en' ? '¥800,000' : '800,000 円', payment: lang === 'en' ? 'Due end of next month' : '翌月末払い', renewalFee: lang === 'en' ? 'Free with a hire' : 'ご成約があれば無料' },
  fee: { hired: 'yes', nextFee: lang === 'en' ? 'Free' : '無料', note: lang === 'en' ? 'One hire in October' : '10 月に 1 名ご成約' },
  simulation: { salary: 6_000_000, plans: [{ name: lang === 'en' ? 'Success fee' : '成果報酬', term: lang === 'en' ? '12 months' : '12 か月', fixed: 0, ratePct: 25 }, { name: lang === 'en' ? 'Fixed + fee' : '固定 + 成果報酬', term: lang === 'en' ? '12 months' : '12 か月', fixed: 600_000, ratePct: 15 }] },
});

describe('月次レポート（/cs-deck）', () => {
  let f: F;
  const store: Store = { saved: new Map(), puts: [], calls: [] };
  beforeEach(() => {
    clearResourceCache();
    store.saved.clear();
    store.puts.length = 0;
    store.calls.length = 0;
    setLang('ja');
  });
  afterEach(() => {
    cleanup();
    setLang('ja');
  });

  const list = () => screen.getByTestId('cd-list');
  const ids = () => Array.from(list().querySelectorAll('li')).map((li) => li.getAttribute('data-slide'));
  const state = (id: string) => list().querySelector(`[data-slide="${id}"]`)?.getAttribute('data-state');
  const open = (id: string) => fireEvent.click(list().querySelector(`[data-slide="${id}"] .cd-item-main`)!);
  const values = (group: HTMLElement) => Array.from(group.querySelectorAll<HTMLInputElement>('input[type=text]')).map((i) => i.value);
  const pick = (groupName: string, label: string) => fireEvent.click(within(screen.getByRole('group', { name: groupName })).getByRole('button', { name: label }));

  it('出していない環境: 左のメニューに出ず、URL を直に開いても使えない', async () => {
    f = await fixtures(false);
    installFetch(f, store);
    window.history.replaceState(null, '', '/cs-deck');
    render(<App />);
    await waitFor(() => expect(screen.getByText('このページは、いまは使えません')).toBeTruthy());
    expect(screen.queryByRole('link', { name: '月次レポート' })).toBeNull();
    expect(store.calls.some((u) => u.includes('cs-deck'))).toBe(false);
  });

  it('前金・定例: 数値の入ったスライドと候補の下書きができる。入力・外す・足す・並べ替えがスライドに出て、保存できる', async () => {
    f = await fixtures();
    installFetch(f, store);
    const c = f.company;
    window.history.replaceState(null, '', `/cs-deck?company=${c.id}&month=${f.prev}`);
    render(<App />);
    await waitFor(() => expect(screen.getByTestId('cd-list')).toBeTruthy(), { timeout: 8000 });
    expect(screen.getByRole('link', { name: '月次レポート' })).toBeTruthy();
    const detail = (await f.detail(c.id))!;
    const data = buildDeckData({ detail, month: f.prev, scene: 'regular', input: emptyCsDeckInput(), sample: true });
    const insights = deckInsights(data);
    const preset = DECK_PRESETS.prepaid.regular;

    // 一覧 = 前金・定例の並び。必ず入るものは「出す」、足せるものは「入れていない」
    expect(screen.getByTestId('cd-type').textContent).toBe('前金・定例');
    expect(ids()).toEqual(preset.map((p) => p.id));
    expect(state('cover')).toBe('shown');
    expect(state('review.kpi')).toBe('shown');
    expect(state('review.monthly')).toBe('shown');
    expect(state('agenda')).toBe('optional');
    expect(state('review.options')).toBe('optional');
    // 採用状況の確認は、お伺い事項のひな形が入っているので出る
    expect(state('review.selection')).toBe('shown');
    expect(screen.getByTestId('cd-status').textContent).toBe('まだ保存していません（候補が入った下書きです）');
    // 属性・求人別は、対象月だけの期間で取る
    await waitFor(() => expect(store.calls).toContain(`/api/companies/${c.id}/attributes?from=${f.prev}&to=${f.prev}`));
    expect(store.calls).toContain(`/api/companies/${c.id}/jobs?from=${f.prev}&to=${f.prev}`);

    // 候補が入っている（現状・課題・お伺い事項）
    const points = screen.getByTestId('cd-sec-points');
    const facts = () => within(points).getByRole('group', { name: '現状' });
    expect(values(facts())).toEqual(insights.facts);
    expect(values(within(points).getByRole('group', { name: '課題' }))).toEqual(insights.issues);
    const sel = screen.getByTestId('cd-sec-selection');
    expect(values(within(sel).getByRole('group', { name: 'お伺い事項' }))).toEqual(QUESTION_TEMPLATES.regular.ja);
    // この型に無い部品（契約・更新）の入力欄は出さない。足していない部品の入力欄も出さない
    for (const id of ['cd-sec-plans', 'cd-sec-schedule', 'cd-sec-terms', 'cd-sec-fee', 'cd-sec-simulation', 'cd-sec-options', 'cd-sec-rewrite']) expect(screen.queryByTestId(id), id).toBeNull();

    // 実績のスライド: 企業ページの実績カードと同じ値
    open('review.kpi');
    const stage = screen.getByTestId('cd-stage');
    await waitFor(() => expect(stage.querySelector('[data-template="review.kpi"]')).toBeTruthy());
    const kpi = (k: string) => stage.querySelector(`[data-kpi="${k}"] .kpi-big`)?.textContent ?? '';
    const row = detail.monthly.find((m) => m.month === f.prev)!;
    expect(kpi('views')).toBe(`${fmtInt(row.views)}件`);
    expect(kpi('apps')).toBe(`${fmtInt(row.apps)}件`);
    expect(kpi('sent')).toBe(`${fmtInt(row.sent)}通`);
    expect(kpi('intReply')).toBe(`${fmtInt(row.intReply)}件`);
    expect(kpi('jobs')).toBe(`${fmtInt(data.cur.jobs)}件`);
    expect(stage.textContent).toContain('【サンプル】');
    expect(stage.querySelector('[data-testid=citation]')?.textContent).toMatch(/^出典：/);

    // 月別の実績: 対象月の列は、企業ページと同じ値。母集団形成数 = 応募 + 興味あり返信
    open('review.monthly');
    await waitFor(() => expect(stage.querySelector('[data-testid=monthly-table]')).toBeTruthy());
    const cells = (key: string) => Array.from(stage.querySelectorAll(`[data-testid=monthly-table] [data-row="${key}"] td`)).map((td) => td.textContent);
    expect(stage.querySelectorAll('[data-testid=monthly-table] thead th')).toHaveLength(data.months.length + 3);
    expect(cells('views')[data.months.length]).toBe(fmtInt(row.views));
    expect(cells('pool')[data.months.length]).toBe(fmtInt(row.apps + row.intReply));
    expect(cells('views')[data.months.length + 1]).toBe(fmtInt(data.totals.views));

    // 選考の状況を 1 行入れる → スライドに出る
    fireEvent.click(within(sel).getByRole('button', { name: '選考の状況: 行を足す' }));
    fireEvent.change(within(sel).getByLabelText('ポジション 1'), { target: { value: '  ソフトウェアエンジニア ' } });
    fireEvent.change(within(sel).getByLabelText('選考の段階 1'), { target: { value: '内定' } });
    fireEvent.change(within(sel).getByLabelText('人数 1'), { target: { value: '2' } });
    open('review.selection');
    await waitFor(() => expect(stage.querySelector('[data-template="review.selection"] [data-block=status]')?.textContent).toContain('ソフトウェアエンジニア'));
    expect(stage.querySelector('[data-block=questions]')?.textContent).toContain(QUESTION_TEMPLATES.regular.ja[0]);

    // 現状を書き足す → スライドに出る
    if (values(facts()).length >= CS_DECK_LIMITS.points) fireEvent.click(within(facts()).getByRole('button', { name: '現状 1: 削除' }));
    fireEvent.click(within(facts()).getByRole('button', { name: '現状: 行を足す' }));
    const last = Array.from(facts().querySelectorAll<HTMLInputElement>('input[type=text]')).pop()!;
    fireEvent.change(last, { target: { value: '面接までの日数が短くなりました' } });
    open('review.points');
    await waitFor(() => expect(stage.querySelector('[data-template="review.points"]')?.textContent).toContain('面接までの日数が短くなりました'));
    expect(stage.querySelector('.slide-title')?.textContent).toBe('現状と課題');

    // 外す → 入力欄も消える。必ず入るスライドは外せない
    fireEvent.click(within(list()).getByRole('button', { name: '今後の取り組み: 外す' }));
    expect(state('plan.strategy')).toBe('omitted');
    expect(screen.queryByTestId('cd-sec-strategy')).toBeNull();
    expect(within(list()).queryByRole('button', { name: /^今月の実績: (外す|足す|戻す)$/ })).toBeNull();

    // 足す → 入力欄が出る。中身を入れるまでは「未入力のため出さない」
    fireEvent.click(within(list()).getByRole('button', { name: '施策・オプションの効果: 足す' }));
    expect(state('review.options')).toBe('empty');
    const opt = screen.getByTestId('cd-sec-options');
    fireEvent.click(within(opt).getByRole('button', { name: '施策・オプションの効果: 行を足す' }));
    fireEvent.change(within(opt).getByLabelText('施策・オプション 1'), { target: { value: 'Hot Job' } });
    fireEvent.change(within(opt).getByLabelText('結果・所見 1'), { target: { value: '期間中の閲覧が増えました' } });
    await waitFor(() => expect(state('review.options')).toBe('shown'));

    // 並べ替え: 1 つ下へ。表紙は動かせない。「並びを既定に戻す」が出る
    const before = ids();
    const at = before.indexOf('review.monthly');
    expect(screen.queryByRole('button', { name: '並びを既定に戻す' })).toBeNull();
    fireEvent.click(within(list()).getByRole('button', { name: '月別の実績: 下へ' }));
    expect(ids()[at + 1]).toBe('review.monthly');
    expect(ids()[at]).toBe(before[at + 1]);
    expect(within(list()).queryByRole('button', { name: '表紙: 上へ' })).toBeNull();
    expect(screen.getByRole('button', { name: '並びを既定に戻す' })).toBeTruthy();
    const moved = ids();

    // 保存: 前後の空白を取り、空の行を落とした形で、場面つきの URL へ送る
    fireEvent.click(screen.getByRole('button', { name: '保存' }));
    await waitFor(() => expect(store.puts).toHaveLength(1));
    expect(store.puts[0].url).toBe(`/api/companies/${c.id}/cs-deck/${f.prev}/regular`);
    const body = store.puts[0].body as CsDeckInput;
    expect(body).toMatchObject({ v: 2, lang: 'ja', kind: 'auto', omit: ['plan.strategy'], add: ['review.options'] });
    expect(body.selection).toEqual([{ position: 'ソフトウェアエンジニア', stage: '内定', count: 2, note: '' }]);
    expect(body.facts).toContain('面接までの日数が短くなりました');
    expect(body.options).toEqual([{ name: 'Hot Job', when: '', result: '期間中の閲覧が増えました' }]);
    expect(body.order).toEqual(moved);
    expect(validateInput(body).ok).toBe(true);
    await waitFor(() => expect(screen.getByTestId('cd-status').textContent).toContain('保存済み'));
    expect(state('plan.strategy')).toBe('omitted');
    expect(ids()).toEqual(moved);

    // 並びを既定に戻す
    fireEvent.click(screen.getByRole('button', { name: '並びを既定に戻す' }));
    expect(ids()).toEqual(preset.map((p) => p.id));
  });

  it('場面・契約体系・スライドの言語を切り替えると、構成・入力欄・スライドの文言が変わる。場面ごとに別の保存', async () => {
    f = await fixtures();
    installFetch(f, store);
    const c = f.company;
    const detail = (await f.detail(c.id))!;
    window.history.replaceState(null, '', `/cs-deck?company=${c.id}&month=${f.prev}`);
    render(<App />);
    await waitFor(() => expect(screen.getByTestId('cd-list')).toBeTruthy(), { timeout: 8000 });
    expect(ids()).toEqual(DECK_PRESETS.prepaid.regular.map((p) => p.id));

    // 場面 = 更新 → 前金・更新の並び。保存は別の URL から読む。属性・求人別は期間全体で取る
    pick('場面', '更新');
    await waitFor(() => expect(screen.getByTestId('cd-type').textContent).toBe('前金・更新'), { timeout: 8000 });
    expect(window.location.search).toContain('scene=renewal');
    expect(ids()).toEqual(DECK_PRESETS.prepaid.renewal.map((p) => p.id));
    expect(store.calls).toContain(`/api/companies/${c.id}/cs-deck/${f.prev}/renewal`);
    const from = periodStart(detail, f.prev);
    await waitFor(() => expect(store.calls).toContain(`/api/companies/${c.id}/attributes?from=${from}&to=${f.prev}`));
    expect(screen.getByTestId('cd-sec-plans')).toBeTruthy();
    expect(screen.getByTestId('cd-sec-schedule')).toBeTruthy();
    expect(screen.queryByTestId('cd-sec-fee')).toBeNull();
    expect(state('plan.contract')).toBe('shown');
    // お伺い事項は、更新用のひな形
    expect(values(within(screen.getByTestId('cd-sec-selection')).getByRole('group', { name: 'お伺い事項' }))).toEqual(QUESTION_TEMPLATES.renewal.ja);

    // ご提案プラン: 金額を入れる → 表に出る。金額は税抜の注記
    const plans = screen.getByTestId('cd-sec-plans');
    fireEvent.click(within(plans).getByRole('button', { name: 'ご提案プラン: 行を足す' }));
    fireEvent.change(within(plans).getByLabelText('案の名前（例: ご提案 A） 1'), { target: { value: 'ご提案 A' } });
    fireEvent.change(within(plans).getByLabelText('金額（税抜） 1'), { target: { value: '1,200,000 円' } });
    open('plan.contract');
    const stage = screen.getByTestId('cd-stage');
    await waitFor(() => expect(stage.querySelector('[data-testid=plan-table]')?.textContent).toContain('1,200,000 円'));
    expect(stage.querySelector('[data-testid=plan-table]')?.textContent).toContain('ご提案 A');
    expect(stage.textContent).toContain('金額は税抜');
    expect(stage.textContent).not.toContain('税込');

    // 契約体系 = 成果報酬 → 成果報酬・更新の並び。契約条件・更新料の入力欄が出て、前金のプランの欄は消える
    pick('契約体系', '成果報酬');
    await waitFor(() => expect(screen.getByTestId('cd-type').textContent).toBe('成果報酬・更新'));
    expect(ids()).toEqual(DECK_PRESETS.success.renewal.map((p) => p.id));
    expect(screen.getByTestId('cd-sec-terms')).toBeTruthy();
    expect(screen.getByTestId('cd-sec-fee')).toBeTruthy();
    expect(screen.queryByTestId('cd-sec-plans')).toBeNull();
    expect(state('renewal.simulation')).toBe('optional');
    fireEvent.change(within(screen.getByTestId('cd-sec-terms')).getByLabelText('成功報酬の料率（例: 理論年収の 30%）'), { target: { value: '理論年収の 25%' } });
    pick('期間内の採用成功', 'あり');

    // スライドの言語 = English → 候補のままの欄は英語の候補に入れ替わり、スライドの文言も英語になる（画面の文言は日本語のまま）
    const jaFacts = values(within(screen.getByTestId('cd-sec-selection')).getByRole('group', { name: 'お伺い事項' }));
    expect(jaFacts).toEqual(QUESTION_TEMPLATES.renewal.ja);
    pick('スライドの言語', 'English');
    await waitFor(() => expect(values(within(screen.getByTestId('cd-sec-selection')).getByRole('group', { name: 'お伺い事項' }))).toEqual(QUESTION_TEMPLATES.renewal.en));
    open('renewal.terms');
    await waitFor(() => expect(stage.querySelector('[data-template="renewal.terms"] .slide-title')?.textContent).toBe('Current contract terms'));
    expect(stage.querySelector('[data-template="renewal.terms"]')?.getAttribute('lang')).toBe('en');
    expect(stage.querySelector('.topbar .section')?.textContent).toBe('Your contract');
    expect(stage.textContent).toContain('[Sample]');
    expect(stage.textContent).not.toContain('【サンプル】');
    // CS が書いた文は訳さない
    expect(stage.querySelector('[data-card=fees]')?.textContent).toContain('理論年収の 25%');
    expect(screen.getByRole('button', { name: '保存' })).toBeTruthy();

    // 保存: 更新の URL へ。定例の保存には触らない
    fireEvent.click(screen.getByRole('button', { name: '保存' }));
    await waitFor(() => expect(store.puts).toHaveLength(1));
    expect(store.puts[0].url).toBe(`/api/companies/${c.id}/cs-deck/${f.prev}/renewal`);
    const body = store.puts[0].body as CsDeckInput;
    expect(body).toMatchObject({ v: 2, lang: 'en', kind: 'success', terms: { rate: '理論年収の 25%' }, fee: { hired: 'yes' }, questions: QUESTION_TEMPLATES.renewal.en });
    expect(body.plans).toEqual([{ name: 'ご提案 A', term: '', jobs: '', scouts: '', extras: '', price: '1,200,000 円' }]);
    expect(validateInput(body).ok).toBe(true);
    expect([...store.saved.keys()]).toEqual([`${c.id}|${f.prev}|renewal`]);

    // 定例に戻すと、定例の下書き（保存なし）に戻る
    pick('場面', '定例');
    await waitFor(() => expect(screen.getByTestId('cd-type').textContent).toBe('前金・定例'), { timeout: 8000 });
    expect(screen.getByTestId('cd-status').textContent).toBe('まだ保存していません（候補が入った下書きです）');
  });

  it('契約体系の「自動」: 成功報酬の企業は成果報酬の型、ほかは前金の型。画面が英語でも使える', async () => {
    f = await fixtures();
    const prepaid = (await f.detail(f.company.id))!;
    expect(buildDeckData({ detail: prepaid, month: f.prev, scene: 'regular', input: emptyCsDeckInput(), sample: true }).kind).toBe('prepaid');
    expect(buildDeckData({ detail: prepaid, month: f.prev, scene: 'regular', input: { lang: 'ja', kind: 'success' }, sample: true }).kind).toBe('success');
    const sc = f.successCompany;
    expect(sc, 'サンプルデータに成果報酬の企業がある').toBeTruthy();
    if (!sc) return;
    installFetch(f, store);
    // 画面の言語は URL の先頭（/en）で決まる
    window.history.replaceState(null, '', `/en/cs-deck?company=${sc.id}&month=${f.prev}`);
    render(<App />);
    await waitFor(() => expect(screen.getByTestId('cd-list')).toBeTruthy(), { timeout: 8000 });
    expect(screen.getByTestId('cd-type').textContent).toBe('Success fee・Regular');
    expect(ids()).toEqual(DECK_PRESETS.success.regular.map((p) => p.id));
    expect(within(screen.getByRole('group', { name: 'Contract type' })).getByRole('button', { name: 'Auto (Success fee)' }).getAttribute('aria-pressed')).toBe('true');
    // 画面が英語なら、スライドの言語の既定も英語（候補も英語）
    expect(within(screen.getByRole('group', { name: 'Slide language' })).getByRole('button', { name: 'English' }).getAttribute('aria-pressed')).toBe('true');
    expect(values(within(screen.getByTestId('cd-sec-selection')).getByRole('group', { name: 'Questions' }))).toEqual(QUESTION_TEMPLATES.regular.en);
    // 定型の案内は既定で入る。一覧の名前は画面の言語
    expect(state('guide.refresh')).toBe('shown');
    expect(state('guide.support')).toBe('shown');
    expect(list().querySelector('[data-slide="guide.refresh"] .cd-item-name')?.textContent).toBe(TEMPLATE_NAME['guide.refresh'].en);
  });

  it('モデル: 既定の対象月、期間、出すスライド、並べ替え、保存の形、ファイル名', async () => {
    f = await fixtures();
    const detail = (await f.detail(f.company.id))!;
    // テストの今日は 2026-11-30（後半）→ 当月。月の前半なら前月
    expect(defaultDeckMonth(detail)).toBe(f.month);
    expect(defaultDeckMonth({ ...detail, meta: { ...detail.meta, asOf: `${f.month}-10` } })).toBe(f.prev);
    const data = buildDeckData({ detail, month: f.prev, scene: 'regular', input: emptyCsDeckInput(), sample: false });
    expect(data.partial).toBe(false);
    expect(buildDeckData({ detail, month: f.month, scene: 'regular', input: emptyCsDeckInput(), sample: false }).partial).toBe(true);
    // 期間: 契約の開始月（マートの窓・12 か月の上限で切る）〜 対象月。合計は月の値の合計
    expect(data.months[data.months.length - 1].month).toBe(f.prev);
    expect(data.months[0].month).toBe(periodStart(detail, f.prev));
    expect(data.months.length).toBeLessThanOrEqual(PERIOD_MONTHS_MAX);
    expect(data.totals.views).toBe(data.months.reduce((a, m) => a + m.views, 0));
    expect(data.prev?.month).toBe(addMonths(f.prev, -1));
    expect(detailRange(detail, f.prev, 'regular')).toEqual({ from: f.prev, to: f.prev });
    expect(detailRange(detail, f.prev, 'renewal')).toEqual({ from: periodStart(detail, f.prev), to: f.prev });
    // 属性・求人別が届くまでは、そのスライドは出さない
    expect(data.audience).toBeNull();
    expect(planSlides({ ...data, kind: 'success' }, emptyCsDeckInput()).find((p) => p.id === 'review.jobs')?.state).toBe('empty');

    const blank = toEditable(null);
    const filled = fillSuggestions(blank, { facts: ['a'], issues: ['b'], strategy: [{ title: 't', action: 'x', when: '', goal: '' }] }, 'regular');
    expect(filled.questions).toEqual(QUESTION_TEMPLATES.regular.ja);
    expect(shownSlides(planSlides(data, filled))).toEqual(expect.arrayContaining(['cover', 'review.kpi', 'review.monthly', 'review.selection', 'review.points', 'plan.strategy']));
    // 入力が空の部品は出さない（必ず入る部品でも）
    expect(planSlides(data, blank).find((p) => p.id === 'review.points')).toMatchObject({ level: 'must', state: 'empty' });
    expect(planSlides(data, blank).find((p) => p.id === 'review.selection')?.state).toBe('empty');
    // 外す / 足す。必ず入るスライドは、omit に入っていても外れない
    const plan = planSlides(data, { ...filled, omit: ['plan.strategy', 'review.kpi'], add: ['agenda', 'guide.refresh'] });
    const st = (id: string) => plan.find((p) => p.id === id)?.state;
    expect([st('plan.strategy'), st('review.kpi'), st('agenda'), st('guide.refresh'), st('guide.support'), st('review.options')]).toEqual(['omitted', 'shown', 'shown', 'shown', 'optional', 'optional']);
    // CS が書いた内容は、候補で上書きしない
    expect(fillSuggestions({ ...filled, facts: ['自分で書いた'], questions: ['自分の質問'] }, { facts: ['候補'], issues: [], strategy: [] }, 'regular')).toMatchObject({ facts: ['自分で書いた'], questions: ['自分の質問'] });
    expect(cleanInput({ ...filled, facts: [' a ', '', '  '], selection: [{ position: ' ', stage: '内定', count: 1, note: '' }], strategy: [{ title: '', action: 'x', when: '', goal: '' }], order: ['cover', 'review.kpi', 'cover'], plans: [{ name: ' ', term: 'x', jobs: '', scouts: '', extras: '', price: '' }] })).toMatchObject({ facts: ['a'], selection: [], strategy: [], order: ['cover', 'review.kpi'], plans: [] });

    // 並べ替え: 表紙は先頭のまま。端は動かない。order に無いスライドは既定の位置のまま後ろ
    const base = planSlides(data, filled);
    const baseIds = base.map((p) => p.id);
    expect(moveSlide(base, 'cover', 1)).toEqual(baseIds);
    expect(moveSlide(base, baseIds[1], -1)).toEqual(baseIds);
    expect(moveSlide(base, baseIds[baseIds.length - 1], 1)).toEqual(baseIds);
    const moved = moveSlide(base, baseIds[2], 1);
    expect([moved[2], moved[3]]).toEqual([baseIds[3], baseIds[2]]);
    expect(planSlides(data, { ...filled, order: moved }).map((p) => p.id)).toEqual(moved);
    expect(orderedPreset('prepaid', 'regular', ['review.points']).map((p) => p.id)[0]).toBe('review.points');
    expect(orderedPreset('prepaid', 'regular', []).map((p) => p.id)).toEqual(DECK_PRESETS.prepaid.regular.map((p) => p.id));

    // ご提案プラン: 1 案も無ければ「現在と同じ内容」の 1 案
    expect(proposedPlans(data, blank, { same: '現在と同じ', proposal: 'ご提案' })).toEqual([{ name: 'ご提案', term: '', jobs: '現在と同じ', scouts: '現在と同じ', extras: '', price: '' }]);
    expect(proposedPlans(data, fullInput('ja'), { same: 'x', proposal: 'y' })).toHaveLength(2);

    expect(pdfFilename('株式会社A/B:テスト', '2026-11')).toBe('月次レポート_株式会社A_B_テスト_2026-11.pdf');
    expect(pdfFilename('株式会社A', '2026-11', 'renewal')).toBe('更新のご提案_株式会社A_2026-11.pdf');
    expect(pdfFilename('ACME', '2026-11', 'regular', 'en')).toBe('MonthlyReport_ACME_2026-11.pdf');
    expect(pdfFilename('ACME', '2026-11', 'renewal', 'en')).toBe('RenewalProposal_ACME_2026-11.pdf');
  });

  it('どの型・どの言語でも、最初の下書き（候補・ひな形入り）はそのまま保存できる', async () => {
    f = await fixtures();
    for (const id of [f.company.id, ...(f.successCompany ? [f.successCompany.id] : [])]) {
      const detail = (await f.detail(id))!;
      for (const scene of CS_DECK_SCENES)
        for (const lang of CS_DECK_LANGS)
          for (const month of [f.prev, f.month]) {
            const blank = toEditable(null, lang);
            const draft = fillSuggestions(blank, deckInsights(buildDeckData({ detail, month, scene, input: blank, sample: false })), scene);
            const v = validateInput(draft);
            expect(v.ok, `${id} ${scene} ${lang} ${month}: ${JSON.stringify(v)}`).toBe(true);
            if (lang === 'en') for (const text of [...draft.facts, ...draft.issues, ...draft.questions]) expect(text).not.toMatch(JA);
          }
    }
  });

  it('すべてのテンプレートが描ける（日本語・英語。空の入力でも、入力ありでも）', async () => {
    f = await fixtures();
    for (const lang of CS_DECK_LANGS)
      for (const kind of CS_DECK_KINDS)
        for (const scene of CS_DECK_SCENES) {
          const data = await deckData(f, f.company.id, f.prev, scene, { lang, kind });
          for (const input of [emptyCsDeckInput(lang), fullInput(lang, kind)]) {
            const clean = cleanInput(input);
            const shown = shownSlides(planSlides(data, { ...clean, add: [...CS_DECK_TEMPLATES] }));
            for (const { id } of DECK_PRESETS[kind][scene]) {
              const { container, unmount } = render(<DeckSlideView id={id} data={data} input={clean} page={1} total={shown.length} shown={shown} />);
              const slide = container.querySelector(`[data-template="${id}"]`);
              expect(slide, id).toBeTruthy();
              expect(slide?.getAttribute('lang')).toBe(lang);
              expect(TEMPLATES[id], id).toBeTruthy();
              if (id !== 'cover') {
                const title = slide?.querySelector('.slide-title')?.textContent ?? '';
                expect(title.length, `${lang} ${kind} ${scene} ${id}`).toBeGreaterThan(0);
                // 英語のスライドは、枠（章名・見出し）に日本語が残らない
                if (lang === 'en') {
                  expect(title, `${kind} ${scene} ${id}`).not.toMatch(JA);
                  expect(slide?.querySelector('.topbar .section')?.textContent ?? '', id).not.toMatch(JA);
                }
              }
              expect(slide?.textContent, `${lang} ${id}`).not.toContain('undefined');
              expect(slide?.textContent, `${lang} ${id}`).not.toContain('NaN');
              expect(slide?.textContent, `${lang} ${id}`).not.toMatch(/税込|incl(\.|uding) tax/i);
              unmount();
            }
          }
        }
  }, 60_000);

  it('スライドの中身: 表紙・アジェンダ・ご提案プラン・日程・契約条件・更新料・試算（日本語と英語）', async () => {
    f = await fixtures();
    const detail = (await f.detail(f.company.id))!;
    const view = (id: (typeof CS_DECK_TEMPLATES)[number], data: Awaited<ReturnType<typeof deckData>>, input: CsDeckInput, shown: CsDeckInput['order'] = []) => render(<DeckSlideView id={id} data={data} input={cleanInput(input)} page={1} total={5} shown={shown} />).container;
    const ja = await deckData(f, f.company.id, f.prev, 'renewal', { lang: 'ja', kind: 'prepaid' });
    const en = await deckData(f, f.company.id, f.prev, 'renewal', { lang: 'en', kind: 'success' });

    // 表紙: 企業名。場面で題が変わる
    expect(view('cover', ja, fullInput('ja')).querySelector('[data-testid=cover-company]')?.textContent).toContain(detail.company.name);
    const regular = await deckData(f, f.company.id, f.prev, 'regular', { lang: 'ja', kind: 'prepaid' });
    expect(view('cover', regular, fullInput('ja')).textContent).not.toBe(view('cover', ja, fullInput('ja')).textContent);

    // アジェンダ: 資料に入っているスライドの名前（表紙とアジェンダ自身は除く）
    const agenda = view('agenda', ja, fullInput('ja'), ['cover', 'agenda', 'review.monthly', 'plan.contract', 'renewal.schedule']);
    for (const id of ['review.monthly', 'plan.contract', 'renewal.schedule'] as const) expect(agenda.textContent).toContain(TEMPLATE_NAME[id].ja);
    expect(agenda.textContent).not.toContain(TEMPLATE_NAME['review.kpi'].ja);

    // ご提案プラン（前金）: 現在の列 + 案の列。空の欄は「現在と同じ」。金額は税抜の注記
    const plan = view('plan.contract', ja, fullInput('ja'));
    const table = plan.querySelector('[data-testid=plan-table]')!;
    expect(table.querySelectorAll('thead th')).toHaveLength(4);
    expect(table.textContent).toContain('1,200,000 円');
    expect(table.textContent).toContain('600,000 円');
    expect(table.textContent).toContain('現在と同じ');
    expect(plan.querySelector('[data-testid=plan-note]')?.textContent).toContain('ご提案 A は Hot Job 2 枠つきです');
    expect(plan.querySelector('[data-testid=slide-note]')?.textContent).toContain('金額は税抜');
    expect(plan.querySelector('[data-testid=citation]')).toBeNull();
    // 1 案も無いとき: 「現在と同じ内容」の 1 案
    expect(view('plan.contract', ja, emptyCsDeckInput()).querySelectorAll('[data-testid=plan-table] thead th')).toHaveLength(3);

    // 英語のスライドでは、期間のかっこも半角
    expect(view('plan.contract', en, fullInput('en')).querySelector('[data-testid=plan-table]')?.textContent).not.toMatch(/[（）]/);
    expect(view('renewal.terms', en, fullInput('en', 'success')).querySelector('[data-card=basics]')?.textContent).not.toMatch(/[（）]/);

    // 日程: 入れた期限が出る。空なら、Salesforce の契約更新商談と同じロジックの日付
    const sch = view('renewal.schedule', ja, fullInput('ja'));
    expect(sch.querySelector('[data-testid=renewal-steps]')?.textContent).toContain('2027年2月3日');
    expect(sch.querySelector('[data-testid=renewal-steps]')?.textContent).toContain('2027年2月17日');
    expect(sch.querySelector('[data-testid=schedule-note]')?.textContent).toContain('申込書をお送りします');
    if (ja.renewal.plan) {
      const auto = view('renewal.schedule', ja, emptyCsDeckInput()).querySelector('[data-testid=renewal-steps]')?.textContent ?? '';
      const [y, m, d] = ja.renewal.plan.applyBy.split('-').map(Number);
      expect(auto).toContain(`${y}年${m}月${d}日`);
      expect(auto).not.toContain('2027年2月3日');
    }

    // 成果報酬・更新（英語）: 契約条件・更新料・試算
    const terms = view('renewal.terms', en, fullInput('en', 'success'));
    expect(terms.querySelector('.slide-title')?.textContent).toBe('Current contract terms');
    expect(terms.querySelector('[data-card=fees]')?.textContent).toContain('25% of annual salary');
    expect(terms.querySelector('[data-card=fees]')?.textContent).toContain('Free with a hire');
    expect(terms.textContent).toContain('Prices exclude tax');
    const fee = view('renewal.fee', en, fullInput('en', 'success'));
    expect(fee.querySelector('[data-card=next]')?.textContent).toContain('Free');
    expect(fee.querySelector('[data-card=next]')?.textContent).toContain('One hire in October');
    expect(fee.querySelector('[data-card=current]')?.textContent).toMatch(/Yes/);
    const sim = view('renewal.simulation', en, fullInput('en', 'success'));
    const simRow = (h: number) => Array.from(sim.querySelectorAll(`[data-testid=sim-table] [data-row="hires-${h}"] td`)).map((td) => td.textContent);
    // 総コスト = 固定 + 年収 × 料率 × 人数（600 万円・25% / 60 万円 + 15%）
    expect(simRow(1)[1]).toContain('¥1,500,000');
    expect(simRow(2)[1]).toContain('¥3,000,000');
    expect(simRow(2)[2]).toContain('¥2,400,000');
    expect(simRow(2)[2]).toContain('¥1,200,000');
    expect(simRow(3)[2]).toContain('¥3,300,000');
    expect(sim.querySelector('[data-testid=slide-note]')?.textContent).toContain('¥6,000,000');
    // 試算は入力から計算した値なので、サンプルの印を出さない
    expect(sim.querySelector('[data-testid=sample-mark]')).toBeNull();

    // 定型の案内（英語）: 日本語が残らない
    for (const id of ['guide.refresh', 'guide.support'] as const) expect(view(id, en, emptyCsDeckInput('en')).querySelector('.frame')?.textContent ?? '', id).not.toMatch(JA);
  });
});
