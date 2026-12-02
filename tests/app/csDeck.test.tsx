import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import App from '../../src/app/App';
import { clearResourceCache } from '../../src/app/lib/useResource';
import { MockBqClient } from '../../src/worker/bq/mockClient';
import { loadBoardCore, mergeBoard } from '../../src/worker/services/boardService';
import { loadCompanyCore, mergeCompanyDetail } from '../../src/worker/services/companyService';
import { mockRefreshLog } from '../../src/worker/bq/fixtures';
import { addDays, addMonths, monthOf, todayJst } from '../../src/shared/calendar/periods';
import { monthProgress } from '../../src/shared/calendar/businessDays';
import { fmtInt } from '../../src/app/lib/format';
import { buildDeckData, cleanInput, contractShown, deckInsights, defaultDeckMonth, fillSuggestions, pdfFilename, planSlides, shownSlides, toEditable, validateInput } from '../../src/app/features/csDeck/csDeckModel';
import { CS_DECK_TEMPLATES, emptyCsDeckInput, type CsDeckInput } from '../../src/shared/csDeck/schema';
import { TEMPLATES } from '../../src/app/features/csDeck/slides/registry';
import { DeckSlideView } from '../../src/app/features/csDeck/slides/_shared/DeckSlideView';

const VIEWER = 'cs@daijob.com';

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
  // 契約が前月より前に始まっていて、前月に閲覧のある企業
  const prev = addMonths(month, -1);
  let company = board.companies[0];
  for (const c of board.companies) {
    const d = await detail(c.id);
    if (d && monthOf(d.company.contract.from) < prev && (d.monthly.find((m) => m.month === prev)?.views ?? 0) > 0) {
      company = c;
      break;
    }
  }
  return { board, me, meta, month, prev, detail, company };
}
type F = Awaited<ReturnType<typeof fixtures>>;

function installFetch(f: F, store: { saved: Map<string, { input: CsDeckInput; updatedAt: string }>; puts: { url: string; body: unknown }[] }) {
  globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? 'GET';
    if (url.startsWith('/api/meta')) return Response.json(f.meta);
    if (url.startsWith('/api/me')) return Response.json(f.me);
    if (url.startsWith('/api/board')) return Response.json(f.board);
    let m = url.match(/^\/api\/companies\/(\d+)\/cs-deck\/(\d{4}-\d{2})$/);
    if (m) {
      const key = `${m[1]}|${m[2]}`;
      if (method === 'PUT') {
        const body = JSON.parse(String(init?.body)) as CsDeckInput;
        store.puts.push({ url, body });
        store.saved.set(key, { input: body, updatedAt: `2026-11-30T03:00:0${store.puts.length}.000Z` });
        return Response.json({ companyId: m[1], month: m[2], input: body, updatedBy: VIEWER, updatedAt: store.saved.get(key)!.updatedAt }, { status: 201 });
      }
      const s = store.saved.get(key);
      return Response.json({ companyId: m[1], month: m[2], input: s?.input ?? null, updatedBy: s ? VIEWER : null, updatedAt: s?.updatedAt ?? null });
    }
    m = url.match(/^\/api\/companies\/(\d+)\?month=(\d{4}-\d{2})/);
    if (m) {
      const d = await f.detail(m[1]);
      if (d) return Response.json(d);
    }
    return Response.json({ error: 'nf', code: 'notFound' }, { status: 404 });
  }) as typeof fetch;
}

describe('月次レポート（/cs-deck）', () => {
  let f: F;
  const store = { saved: new Map<string, { input: CsDeckInput; updatedAt: string }>(), puts: [] as { url: string; body: unknown }[] };
  beforeEach(() => {
    clearResourceCache();
    store.saved.clear();
    store.puts.length = 0;
  });
  afterEach(() => cleanup());

  it('出していない環境: 左のメニューに出ず、URL を直に開いても使えない', async () => {
    f = await fixtures(false);
    installFetch(f, store);
    window.history.replaceState(null, '', '/cs-deck');
    render(<App />);
    await waitFor(() => expect(screen.getByText('このページは、いまは使えません')).toBeTruthy());
    expect(screen.queryByRole('link', { name: '月次レポート' })).toBeNull();
    expect((globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls.some((c) => String(c[0]).includes('cs-deck'))).toBe(false);
  });

  it('企業と対象月を選ぶと、数値の入ったスライドと候補の下書きができる。入力するとスライドに出て、保存できる', async () => {
    f = await fixtures();
    installFetch(f, store);
    const c = f.company;
    window.history.replaceState(null, '', `/cs-deck?company=${c.id}&month=${f.prev}`);
    render(<App />);
    await waitFor(() => expect(screen.getByTestId('cd-list')).toBeTruthy(), { timeout: 8000 });
    expect(screen.getByRole('link', { name: '月次レポート' })).toBeTruthy();
    const detail = (await f.detail(c.id))!;
    const data = buildDeckData(detail, f.prev, true);
    const insights = deckInsights(data);

    // 一覧は 7 枚。入力が無い選考状況は「未入力のため出さない」
    const list = screen.getByTestId('cd-list');
    const state = (id: string) => list.querySelector(`[data-slide="${id}"]`)?.getAttribute('data-state');
    const open = (id: string) => fireEvent.click(list.querySelector(`[data-slide="${id}"] .cd-item-main`)!);
    expect(Array.from(list.querySelectorAll('li')).map((li) => li.getAttribute('data-slide'))).toEqual([...CS_DECK_TEMPLATES]);
    expect(state('cover')).toBe('shown');
    expect(state('review.kpi')).toBe('shown');
    expect(state('review.selection')).toBe('empty');
    expect(screen.getByTestId('cd-status').textContent).toBe('まだ保存していません（候補が入った下書きです）');

    // 候補が入っている（良かった点・改善できる点）
    const goodInputs = () => Array.from(screen.getByTestId('cd-sec-good').querySelectorAll<HTMLInputElement>('input[type=text]')).map((i) => i.value);
    expect(goodInputs()).toEqual(insights.good);
    expect(Array.from(screen.getByTestId('cd-sec-improve').querySelectorAll<HTMLInputElement>('input[type=text]')).map((i) => i.value)).toEqual(insights.improve);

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

    // 選考状況を 1 行入れる → スライドが出る
    const sel = screen.getByTestId('cd-sec-selection');
    fireEvent.click(within(sel).getByRole('button', { name: '行を足す' }));
    fireEvent.change(within(sel).getByLabelText('ポジション 1'), { target: { value: '  ソフトウェアエンジニア ' } });
    fireEvent.change(within(sel).getByLabelText('選考の段階 1'), { target: { value: '内定' } });
    fireEvent.change(within(sel).getByLabelText('人数 1'), { target: { value: '2' } });
    await waitFor(() => expect(state('review.selection')).toBe('shown'));
    open('review.selection');
    await waitFor(() => expect(stage.querySelector('[data-template="review.selection"]')?.textContent).toContain('ソフトウェアエンジニア'));
    expect(stage.querySelector('.slide-lead')?.textContent).toBe('選考中の方が 0 名、内定・入社予定の方が 2 名です。');

    // 良かった点を書き足す → スライドに出る
    const good = screen.getByTestId('cd-sec-good');
    if (goodInputs().length >= 4) fireEvent.click(within(good).getAllByRole('button', { name: /削除/ })[0]);
    fireEvent.click(within(good).getByRole('button', { name: '行を足す' }));
    const last = Array.from(good.querySelectorAll<HTMLInputElement>('input[type=text]')).pop()!;
    fireEvent.change(last, { target: { value: '面接までの日数が短くなりました' } });
    open('review.points');
    await waitFor(() => expect(stage.querySelector('[data-col="good"]')?.textContent).toContain('面接までの日数が短くなりました'));

    // スライドを外す・戻す
    fireEvent.click(within(list).getByRole('button', { name: '直近の推移: 外す' }));
    expect(state('review.trend')).toBe('omitted');

    // 保存: 前後の空白を取り、空の行を落とした形で送る
    fireEvent.click(screen.getByRole('button', { name: '保存' }));
    await waitFor(() => expect(store.puts).toHaveLength(1));
    expect(store.puts[0].url).toBe(`/api/companies/${c.id}/cs-deck/${f.prev}`);
    const body = store.puts[0].body as CsDeckInput;
    expect(body.selection).toEqual([{ position: 'ソフトウェアエンジニア', stage: '内定', count: 2, note: '' }]);
    expect(body.good).toContain('面接までの日数が短くなりました');
    expect(body.omit).toEqual(['review.trend']);
    expect(validateInput(body).ok).toBe(true);
    await waitFor(() => expect(screen.getByTestId('cd-status').textContent).toContain('保存済み'));
    expect(state('review.trend')).toBe('omitted');
  });

  it('契約のご提案: 自動 = 対象の契約で時期に入ったときだけ出す。「出す」「出さない」で上書きできる', async () => {
    f = await fixtures();
    const detail = (await f.detail(f.company.id))!;
    const data = buildDeckData(detail, f.prev, true);
    const input = emptyCsDeckInput();
    const due = { ...data, renewal: { reason: 'ok' as const, plan: data.renewal.plan, due: true } };
    const early = { ...data, renewal: { reason: 'ok' as const, plan: data.renewal.plan, due: false } };
    const out = { ...data, renewal: { reason: 'notPrepaid' as const, plan: null, due: false } };
    expect(contractShown(due, input)).toBe(true);
    expect(contractShown(early, input)).toBe(false);
    expect(contractShown(out, input)).toBe(false);
    expect(contractShown(out, { ...input, contract: { ...input.contract, include: 'on' } })).toBe(true);
    expect(contractShown(due, { ...input, contract: { ...input.contract, include: 'off' } })).toBe(false);
    expect(planSlides(due, input).find((p) => p.id === 'plan.contract')?.state).toBe('shown');
    expect(planSlides(early, input).find((p) => p.id === 'plan.contract')?.state).toBe('empty');
  });

  it('モデル: 既定の対象月（15 日までは前月）、出すスライド、保存の形、ファイル名', async () => {
    f = await fixtures();
    const detail = (await f.detail(f.company.id))!;
    // テストの今日は 2026-11-30（後半）→ 当月。月の前半なら前月
    expect(defaultDeckMonth(detail)).toBe(f.month);
    expect(defaultDeckMonth({ ...detail, meta: { ...detail.meta, asOf: `${f.month}-10` } })).toBe(f.prev);
    const data = buildDeckData(detail, f.prev, false);
    expect(data.partial).toBe(false);
    expect(buildDeckData(detail, f.month, false).partial).toBe(true);
    expect(data.trend[data.trend.length - 1].month).toBe(f.prev);
    expect(data.prev?.month).toBe(addMonths(f.prev, -1));

    const filled = fillSuggestions(toEditable(null), { good: ['a'], improve: ['b'], strategy: [{ title: 't', action: 'x', goal: '' }] });
    expect(shownSlides(planSlides(data, filled))).toEqual(expect.arrayContaining(['cover', 'review.kpi', 'review.points', 'plan.strategy']));
    expect(shownSlides(planSlides(data, filled))).not.toContain('review.selection');
    // CS が書いた内容は、候補で上書きしない
    expect(fillSuggestions({ ...filled, good: ['自分で書いた'] }, { good: ['候補'], improve: [], strategy: [] }).good).toEqual(['自分で書いた']);
    expect(cleanInput({ ...filled, good: [' a ', '', '  '], selection: [{ position: ' ', stage: '内定', count: 1, note: '' }], strategy: [{ title: '', action: 'x', goal: '' }] })).toMatchObject({ good: ['a'], selection: [], strategy: [] });
    expect(pdfFilename('株式会社A/B:テスト', '2026-11')).toBe('月次レポート_株式会社A_B_テスト_2026-11.pdf');
  });

  it('すべてのテンプレートが描ける（空の入力でも、入力ありでも）', async () => {
    f = await fixtures();
    const detail = (await f.detail(f.company.id))!;
    const data = buildDeckData(detail, f.prev, true);
    const full: CsDeckInput = {
      ...emptyCsDeckInput(),
      hearingDate: '2026-11-28',
      selection: [{ position: '営業', stage: '一次面接', count: 3, note: '来週に二次面接' }],
      good: ['応募が増えました'],
      improve: ['スカウトの送信がありませんでした'],
      strategy: [{ title: 'スカウト送信の強化', action: '毎週 13 通を目安に送信します', goal: 'スカウト送信 50 通' }],
      contract: { include: 'on', price: '660,000 円（税込）', note: '同じ内容でのご更新をご提案します' },
    };
    for (const input of [emptyCsDeckInput(), full]) {
      for (const id of CS_DECK_TEMPLATES) {
        const { container, unmount } = render(<DeckSlideView id={id} data={data} input={input} page={1} total={7} />);
        const slide = container.querySelector(`[data-template="${id}"]`);
        expect(slide, id).toBeTruthy();
        if (id !== 'cover') expect(slide?.querySelector('.slide-title')?.textContent, id).toBeTruthy();
        expect(TEMPLATES[id].name).toBeTruthy();
        unmount();
      }
    }
    const { container } = render(<DeckSlideView id="cover" data={data} input={full} page={1} total={7} />);
    expect(container.querySelector('[data-testid=cover-company]')?.textContent).toContain(detail.company.name);
    const c2 = render(<DeckSlideView id="plan.contract" data={data} input={full} page={7} total={7} />).container;
    expect(c2.querySelector('[data-card=proposal]')?.textContent).toContain('660,000 円（税込）');
    expect(c2.textContent).toContain('金額は税込');
  });
});
