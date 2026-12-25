import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import App from '../../src/app/App';
import { clearResourceCache } from '../../src/app/lib/useResource';
import { MockBqClient } from '../../src/worker/bq/mockClient';
import { loadBoardCore, mergeBoard } from '../../src/worker/services/boardService';
import { loadAttributes, loadCompanyCore, loadJobs, mergeCompanyDetail } from '../../src/worker/services/companyService';
import { loadScoutText } from '../../src/worker/services/scoutTextService';
import { mockRefreshLog } from '../../src/worker/bq/fixtures';
import { addDays, monthOf, todayJst } from '../../src/shared/calendar/periods';
import { monthProgress } from '../../src/shared/calendar/businessDays';
import { CAVEATS } from '../../src/shared/caveats';
import { setLang } from '../../src/shared/i18n/lang';

const VIEWER = 'cs@daijob.com';
const URL1 = 'https://notebooklm.google.com/notebook/0a1b2c3d-4e5f-6789-abcd-ef0123456789';
const URL2 = 'https://notebooklm.google.com/notebook/ffffffff-0000-1111-2222-333333333333';
/** 共通のノートブック（Worker の変数 NOTEBOOK_URL） */
const SHARED = 'https://notebook.google.com/notebook/11111111-2222-4333-8444-555555555555';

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
  const meta = { dataVersion: refresh.dataVersion, dataDate: refresh.dataDate, refreshedAt: refresh.refreshedAt, refreshStatus: 'ok', asOf: today, month, bizDays: monthProgress(month, refresh.dataDate), ownerSource: 'sales_staff', scoutLimitPeriodDefault: 'month', benchMinN: 5, login: { availableFrom: '2026-05-15' }, caveats: CAVEATS, holidaysVersion: '2026-10', dataSchemaVersion: 1, mock: true };
  return { board, meta, client, detail, co: board.companies[0] };
}
type F = Awaited<ReturnType<typeof fixtures>>;

interface Store {
  /** 企業 ID → 登録した URL */
  notebooks: Map<string, string>;
  sends: { method: string; url: string; body: unknown }[];
  canEdit: boolean;
  csDeck: boolean;
  /** true のとき、NotebookLM のリンクの読み出しが失敗する（表が無い・通信の失敗） */
  failRead: boolean;
  /** NotebookLM のリンクを見られる人か（/api/me の notebook = Worker の変数 NOTEBOOK_ALLOWED_EMAILS） */
  allowed: boolean;
  /** 共通のノートブック（未設定なら null） */
  shared: string | null;
  /** 企業ごとの登録ができるか（保存先の表がある） */
  registrable: boolean;
  /** NotebookLM のリンクの API を呼んだ回数 */
  reads: number;
  /** スカウト文面データの API を呼んだ回数 */
  textReads: number;
  /** スカウト文面データの API を呼んだ URL（期間・アカウントの確認用） */
  textUrls: string[];
}

function installFetch(f: F, s: Store) {
  globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? 'GET';
    if (url.startsWith('/api/meta')) return Response.json({ ...f.meta, csDeck: s.csDeck });
    if (url.startsWith('/api/me')) return Response.json({ email: VIEWER, name: 'テスト', verified: s.canEdit, authMode: s.canEdit ? 'google' : 'mock', mock: true, ownerUserId: null, overrideCompanyIds: [], canEdit: s.canEdit, notebook: s.allowed });
    if (url.startsWith('/api/board')) return Response.json(f.board);
    const nb = url.match(/^\/api\/companies\/(\d+)\/notebook$/);
    if (nb) {
      s.reads += 1;
      // 見られない人には、入口ごと無いものとして返す（Worker と同じ）
      if (!s.allowed) return Response.json({ error: 'nf', code: 'notFound' }, { status: 404 });
      const body = init?.body ? (JSON.parse(String(init.body)) as { url?: string }) : undefined;
      if (method === 'GET') {
        if (s.failRead) return Response.json({ error: 'x', code: 'internal' }, { status: 500 });
      } else {
        s.sends.push({ method, url, body });
        if (method === 'PUT') s.notebooks.set(nb[1], body!.url!);
        else s.notebooks.delete(nb[1]);
      }
      const u = s.notebooks.get(nb[1]) ?? null;
      return Response.json({ companyId: nb[1], url: u, defaultUrl: s.shared, registrable: s.registrable, updatedBy: u ? VIEWER : null, updatedAt: u ? '2026-12-01T03:00:00.000Z' : null });
    }
    const st = url.match(/^\/api\/companies\/(\d+)\/scout-text\?(.*)$/);
    if (st) {
      s.textReads += 1;
      s.textUrls.push(url);
      if (!s.allowed) return Response.json({ error: 'nf', code: 'notFound' }, { status: 404 });
      // 企業詳細で選んでいる期間・アカウントが付いてくる
      const q = new URLSearchParams(st[2]);
      const body = await loadScoutText(f.client, st[1], { period: { from: q.get('from') ?? '', to: q.get('to') ?? '' }, account: q.get('account') });
      if (body) return Response.json(body);
    }
    const sub = url.match(/^\/api\/companies\/(\d+)\/(attributes|jobs)\?(.*)$/);
    if (sub) {
      const q = new URLSearchParams(sub[3]);
      if (sub[2] === 'attributes') return Response.json(await loadAttributes(f.client, sub[1], q.get('from') ?? '', q.get('to') ?? '', q.get('account'), q.get('job')));
      return Response.json(await loadJobs(f.client, sub[1], q.get('from') ?? '', q.get('to') ?? '', q.get('account'), q.get('job')));
    }
    const m = url.match(/^\/api\/companies\/(\d+)\?month=(\d{4}-\d{2})/);
    if (m) {
      const d = await f.detail(m[1]);
      if (d) return Response.json(d);
    }
    return Response.json({ error: 'nf', code: 'notFound' }, { status: 404 });
  }) as typeof fetch;
}

describe('企業詳細・スカウトの実績タブ: NotebookLM の連携（文面データのパネルと、その中の「NotebookLM で開く」）', () => {
  let f: F;
  let s: Store;
  beforeEach(async () => {
    clearResourceCache();
    setLang('ja');
    f = await fixtures();
    s = { notebooks: new Map(), sends: [], canEdit: true, csDeck: false, failRead: false, allowed: true, shared: null, registrable: true, reads: 0, textReads: 0, textUrls: [] };
    installFetch(f, s);
  });
  afterEach(() => {
    cleanup();
    setLang('ja');
  });
  // リンクは、スカウトの実績タブの「NotebookLM 用のスカウト文面データ」のパネルの中
  const openPage = async (path = `/companies/${f.co.id}?tab=scout`) => {
    window.history.replaceState(null, '', path);
    render(<App />);
    await waitFor(() => expect(screen.getByTestId('summary-scout')).toBeTruthy(), { timeout: 8000 });
    if (s.allowed) await screen.findByTestId('scout-text');
  };

  it('登録が無いときは「NotebookLM のリンクを登録」。URL を貼って保存すると、別タブで開くリンクになる。変更・削除もできる', async () => {
    await openPage();
    expect(screen.queryByTestId('notebook-open')).toBeNull();
    fireEvent.click(await screen.findByRole('button', { name: 'NotebookLM のリンクを登録' }));
    const input = screen.getByLabelText('NotebookLM のノートブックの URL') as HTMLInputElement;
    const save = screen.getByRole('button', { name: '保存' }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);

    // ノートブックの URL でないものは、送らずにその場で知らせる
    fireEvent.change(input, { target: { value: 'https://example.com/notebook/abc' } });
    fireEvent.click(save);
    expect((await screen.findByRole('alert')).textContent).toContain('NotebookLM のノートブックの URL');
    expect(s.sends).toEqual([]);

    // 付け足し（?authuser）は落として送る
    fireEvent.change(input, { target: { value: `${URL1}?authuser=1` } });
    fireEvent.click(save);
    const link = (await screen.findByTestId('notebook-open')) as HTMLAnchorElement;
    expect(s.sends).toEqual([{ method: 'PUT', url: `/api/companies/${f.co.id}/notebook`, body: { url: URL1 } }]);
    expect(link.getAttribute('href')).toBe(URL1);
    expect(link.target).toBe('_blank');
    expect(link.rel).toBe('noopener noreferrer');
    expect(link.textContent).toContain('NotebookLM で開く');
    expect(screen.queryByLabelText('NotebookLM のノートブックの URL')).toBeNull();

    // 変更: いまの URL が入った状態で開く
    fireEvent.click(screen.getByRole('button', { name: '変更' }));
    const input2 = screen.getByLabelText('NotebookLM のノートブックの URL') as HTMLInputElement;
    expect(input2.value).toBe(URL1);
    expect(screen.getByText(/登録: cs@daijob\.com/)).toBeTruthy();
    fireEvent.change(input2, { target: { value: URL2 } });
    fireEvent.click(screen.getByRole('button', { name: '保存' }));
    await waitFor(() => expect(screen.getByTestId('notebook-open').getAttribute('href')).toBe(URL2));

    // 削除
    fireEvent.click(screen.getByRole('button', { name: '変更' }));
    fireEvent.click(screen.getByRole('button', { name: '登録を削除' }));
    await waitFor(() => expect(screen.queryByTestId('notebook-open')).toBeNull());
    expect(s.sends.map((x) => x.method)).toEqual(['PUT', 'PUT', 'DELETE']);
    expect(screen.getByRole('button', { name: 'NotebookLM のリンクを登録' })).toBeTruthy();
  });

  it('書き込みできない人: 登録があれば開くリンクだけ（変更は出さない）。登録が無ければ何も出さない', async () => {
    s.canEdit = false;
    s.notebooks.set(f.co.id, URL1);
    await openPage();
    expect((await screen.findByTestId('notebook-open')).getAttribute('href')).toBe(URL1);
    expect(screen.queryByTestId('notebook-edit')).toBeNull();
    cleanup();
    clearResourceCache();
    s.notebooks.clear();
    await openPage();
    expect(screen.queryByTestId('notebook-open')).toBeNull();
    expect(screen.queryByTestId('notebook-edit')).toBeNull();
    expect(screen.getByTestId('scout-text')).toBeTruthy();
  });

  it('リンクの読み出しに失敗しても、企業ページはそのまま開ける。月次レポートの入口は、ヘッダのすぐ下の行に出る', async () => {
    s.failRead = true;
    s.csDeck = true;
    await openPage();
    // 文面データの取得が終わってから出る（パネルは、取得中は枠だけ）
    await waitFor(() => expect(screen.getByTestId('scout-text').textContent).toContain('NotebookLM のリンクを登録'));
    expect(screen.queryByTestId('notebook-open')).toBeNull();
    // 月次レポートの入口は、ヘッダのすぐ下の行のまま
    expect(document.querySelector(`.co-links a[href="/cs-deck?company=${f.co.id}"]`)?.textContent).toBe('月次レポートを作る');
  });

  it('見られる人でなければ、文面データのパネルもリンクも出さない・どちらの API も呼ばない（登録があっても、共通のノートブックがあっても）。月次レポートの入口はそのまま', async () => {
    s.allowed = false;
    s.shared = SHARED;
    s.notebooks.set(f.co.id, URL1);
    await openPage();
    await waitFor(() => expect(vi.mocked(globalThis.fetch).mock.calls.some(([u]) => String(u).startsWith('/api/me'))).toBe(true));
    expect(screen.queryByTestId('notebook-open')).toBeNull();
    expect(screen.queryByTestId('notebook-edit')).toBeNull();
    expect(screen.queryByTestId('scout-text')).toBeNull();
    expect(document.body.textContent).not.toContain('NotebookLM');
    expect(document.body.innerHTML).not.toContain('notebook.google.com');
    expect(document.body.innerHTML).not.toContain('notebooklm.google.com');
    expect(s.reads).toBe(0);
    expect(s.textReads).toBe(0);

    cleanup();
    clearResourceCache();
    s.csDeck = true;
    await openPage();
    const row = await waitFor(() => {
      const el = document.querySelector('.co-links');
      expect(el).toBeTruthy();
      return el!;
    });
    expect(row.textContent).toBe('月次レポートを作る');
    expect(screen.queryByTestId('scout-text')).toBeNull();
    expect(s.reads).toBe(0);
    expect(s.textReads).toBe(0);
  });

  it('文面データは、企業詳細で選んでいる期間（送信日）を付けて取りに行く: 月別 = 開始月の 1 日〜終了月の末日（当月はデータのある日まで）。期間を変えると取り直す', async () => {
    await openPage();
    // 既定の期間（月別）
    await waitFor(() => expect(s.textUrls.length).toBeGreaterThan(0));
    const first = s.textUrls[0].match(/^\/api\/companies\/(\d+)\/scout-text\?from=(\d{4}-\d{2})-01&to=(\d{4}-\d{2})-(\d{2})$/);
    expect(first).toBeTruthy();
    expect(first![1]).toBe(f.co.id);
    expect(first![3]).toBe(f.meta.month);
    // 当月は月末まで行かず、データのある日まで
    expect(`${first![3]}-${first![4]}` <= addDays(todayJst(), 0)).toBe(true);
    cleanup();
    clearResourceCache();
    s.textUrls = [];
    // 前月の 1 か月だけを選ぶ → 前月の 1 日〜末日
    const prev = monthOf(addDays(`${f.meta.month}-01`, -1));
    const end = addDays(`${f.meta.month}-01`, -1);
    await openPage(`/companies/${f.co.id}?tab=scout&from=${prev}&to=${prev}`);
    await waitFor(() => expect(s.textUrls).toContain(`/api/companies/${f.co.id}/scout-text?from=${prev}-01&to=${end}`));
    expect(s.textUrls.every((u) => u.includes(`from=${prev}-01&to=${end}`))).toBe(true);
  });

  it('文面データは、企業詳細で選んでいるアカウント（直接 / 紹介 / 派遣）も付けて取りに行く。アカウントを選んでいなければ付けない', async () => {
    // 2 つのアカウントを運用している企業
    const co = f.board.companies.find((c) => c.accountTypes.length === 2)!;
    expect(co).toBeTruthy();
    const acc = co.accountTypes[1];
    await openPage(`/companies/${co.id}?tab=scout&account=${encodeURIComponent(acc)}`);
    await waitFor(() => expect(s.textUrls.length).toBeGreaterThan(0));
    expect(s.textUrls.every((u) => u.startsWith(`/api/companies/${co.id}/scout-text?from=`) && u.endsWith(`&account=${encodeURIComponent(acc)}`))).toBe(true);
    // 見出しの横にも、アカウントの添え書きが出る
    await waitFor(() => expect(screen.getByTestId('scout-text').querySelector('.card-head .lead')?.textContent).toContain(`（${acc}`));
    cleanup();
    clearResourceCache();
    s.textUrls = [];
    await openPage(`/companies/${co.id}?tab=scout`);
    await waitFor(() => expect(s.textUrls.length).toBeGreaterThan(0));
    expect(s.textUrls.some((u) => u.includes('account='))).toBe(false);
  });

  it('共通のノートブック: 企業に登録が無ければ共通のノートブックを開く。企業用のリンクを登録するとそちらを開き、削除すると共通に戻る', async () => {
    s.shared = SHARED;
    await openPage();
    const link = (await screen.findByTestId('notebook-open')) as HTMLAnchorElement;
    expect(link.getAttribute('href')).toBe(SHARED);
    expect(link.target).toBe('_blank');
    expect(link.rel).toBe('noopener noreferrer');
    expect(link.title).toContain('共通');
    fireEvent.click(screen.getByRole('button', { name: 'この企業用のリンクを登録' }));
    const input = screen.getByLabelText('NotebookLM のノートブックの URL') as HTMLInputElement;
    expect(input.value).toBe('');
    expect(screen.getByText(/共通のノートブックを開きます/)).toBeTruthy();
    fireEvent.change(input, { target: { value: URL1 } });
    fireEvent.click(screen.getByRole('button', { name: '保存' }));
    await waitFor(() => expect(screen.getByTestId('notebook-open').getAttribute('href')).toBe(URL1));
    fireEvent.click(screen.getByRole('button', { name: '変更' }));
    fireEvent.click(screen.getByRole('button', { name: '登録を削除' }));
    await waitFor(() => expect(screen.getByTestId('notebook-open').getAttribute('href')).toBe(SHARED));
  });

  it('保存先がまだ無い環境（registrable = false）: 共通のノートブックを開くリンクだけ。登録のボタンは出さない', async () => {
    s.shared = SHARED;
    s.registrable = false;
    await openPage();
    expect((await screen.findByTestId('notebook-open')).getAttribute('href')).toBe(SHARED);
    expect(screen.queryByTestId('notebook-edit')).toBeNull();
  });

  it('英語の画面', async () => {
    s.notebooks.set(f.co.id, URL1);
    await openPage(`/en/companies/${f.co.id}?tab=scout`);
    expect((await screen.findByTestId('notebook-open')).textContent).toContain('Open in NotebookLM');
    fireEvent.click(screen.getByRole('button', { name: 'Change' }));
    expect(screen.getByLabelText('NotebookLM notebook URL')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Remove link' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeTruthy();
  });
});
