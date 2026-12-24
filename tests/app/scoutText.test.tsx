import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { ScoutTextPanel, SCOUT_TEXT_DEFAULT_PICK } from '../../src/app/features/company/components/ScoutTextPanel';
import { clearResourceCache } from '../../src/app/lib/useResource';
import { setLang } from '../../src/shared/i18n/lang';
import { MockBqClient } from '../../src/worker/bq/mockClient';
import { loadScoutText } from '../../src/worker/services/scoutTextService';
import { belowOccupations, buildScoutTextChat } from '../../src/shared/scoutTextDoc';
import type { ScoutTextResponse } from '../../src/shared/schema/scoutText';

/** 企業詳細「NotebookLM 用のスカウト文面データ」パネル。応答は Worker と同じ組み立て（モックのマート）で作る */
const realFetch = globalThis.fetch;
let writeText: ReturnType<typeof vi.fn>;

/** 共通のノートブック（Worker の変数 NOTEBOOK_URL）。null のあいだは、NotebookLM のリンクの API は 404（リンクは出ない） */
let notebookUrl: string | null = null;
const SHARED = 'https://notebook.google.com/notebook/11111111-2222-4333-8444-555555555555';

function installFetch(by: Record<string, ScoutTextResponse | { status: number; code: string }>) {
  globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
    const nb = String(input).match(/^\/api\/companies\/(\d+)\/notebook$/);
    if (nb && notebookUrl) return Response.json({ companyId: nb[1], url: null, defaultUrl: notebookUrl, registrable: false, updatedBy: null, updatedAt: null });
    const m = String(input).match(/^\/api\/companies\/(\d+)\/scout-text$/);
    const hit = m ? by[m[1]] : undefined;
    if (!hit) return Response.json({ error: 'not found', code: 'notFound' }, { status: 404 });
    if ('status' in hit) return Response.json({ error: 'x', code: hit.code }, { status: hit.status });
    return Response.json(hit);
  }) as typeof fetch;
}

beforeEach(() => {
  clearResourceCache();
  notebookUrl = null;
  writeText = vi.fn(async () => undefined);
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
});
afterEach(() => {
  cleanup();
  setLang('ja');
  globalThis.fetch = realFetch;
});

const load = async (id: string) => (await loadScoutText(new MockBqClient(), id))!;
const preview = () => screen.getByLabelText('NotebookLM のチャットに貼る文面') as HTMLTextAreaElement;

describe('ScoutTextPanel', () => {
  it('文面の一覧を出し、既定で送信の多い順の上位を選んだ文面（依頼文 + データ）を作る。1 回のコピーで写せる', async () => {
    const d = await load('1001');
    installFetch({ '1001': d });
    render(<ScoutTextPanel companyId="1001" canEdit={false} />);
    const table = await screen.findByRole('table', { name: 'スカウト文面の一覧' });
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows).toHaveLength(d.templates.length);
    const defaults = d.templates.slice(0, SCOUT_TEXT_DEFAULT_PICK).map((t) => t.key);
    expect(within(table).getAllByRole('checkbox').filter((c) => (c as HTMLInputElement).checked)).toHaveLength(defaults.length);
    expect(preview().value).toBe(buildScoutTextChat(d, { keys: defaults }));
    expect(preview().value.startsWith(`下の「添削するデータ」にある文面 1〜${defaults.length} を、`)).toBe(true);
    expect(screen.getByText(`${d.window!.from}〜${d.window!.to} に送信した分・${d.window!.refreshedAt} 更新`)).toBeTruthy();
    // コピーのボタンは 1 つだけ（依頼文とデータを分けない。ダウンロードも無い）
    expect(screen.getAllByRole('button', { name: /コピー/ })).toHaveLength(1);
    expect(screen.queryByRole('button', { name: /ダウンロード/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'コピー' }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(preview().value));
    expect((await screen.findByRole('status')).textContent).toBe('コピーしました');
  });

  it('選んだ番号がそのまま依頼文と見出しに出る（3 だけ → 文面 3、1 と 3 → 文面 1、3）', async () => {
    const d = await load('1001');
    expect(d.templates.length).toBeGreaterThanOrEqual(3);
    installFetch({ '1001': d });
    render(<ScoutTextPanel companyId="1001" canEdit={false} />);
    const table = await screen.findByRole('table', { name: 'スカウト文面の一覧' });
    const box = (no: number) => within(table).getByRole('checkbox', { name: `文面 ${no} を選ぶ` });
    fireEvent.click(screen.getByRole('button', { name: '選択を外す' }));
    fireEvent.click(box(3));
    expect(preview().value.startsWith('下の「添削するデータ」にある文面 3 を、')).toBe(true);
    expect(preview().value).toContain('## 文面 3｜');
    expect(preview().value).not.toMatch(/## 文面 [12]｜/);
    expect(screen.getByText(/^添削する文面: 3・約 /)).toBeTruthy();
    fireEvent.click(box(1));
    expect(preview().value.startsWith('下の「添削するデータ」にある文面 1、3 を、')).toBe(true);
    expect(preview().value).toBe(buildScoutTextChat(d, { keys: [d.templates[0].key, d.templates[2].key] }));
    expect(preview().value).not.toContain('## 文面 2｜');
    expect(screen.getByText(/^添削する文面: 1、3・約 /)).toBeTruthy();
  });

  it('選び方: 職種の中央値を下回る文面 / すべて / 選択を外す（外すとコピーできない）', async () => {
    const d = await load('1001');
    installFetch({ '1001': d });
    render(<ScoutTextPanel companyId="1001" canEdit={false} />);
    const table = await screen.findByRole('table', { name: 'スカウト文面の一覧' });
    const checked = () => within(table).getAllByRole('checkbox').filter((c) => (c as HTMLInputElement).checked).length;
    const below = d.templates.filter((t) => belowOccupations(t, d.occupations).length > 0);
    expect(below.length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: /職種の中央値を下回る文面/ }));
    expect(checked()).toBe(below.length);
    expect(preview().value).toBe(buildScoutTextChat(d, { keys: below.map((t) => t.key) }));
    fireEvent.click(screen.getByRole('button', { name: /^すべて/ }));
    expect(checked()).toBe(d.templates.length);
    fireEvent.click(screen.getByRole('button', { name: '選択を外す' }));
    expect(checked()).toBe(0);
    expect(preview().value).toBe('');
    expect((screen.getByRole('button', { name: 'コピー' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText('添削する文面を上の表で選んでください')).toBeTruthy();
  });

  it('スカウトの無い企業・取得の失敗・表が無いとき（code: bq）はその旨を出し、コピーのボタンは出さない', async () => {
    installFetch({ '1005': await load('1005'), '1002': { status: 500, code: 'internal' }, '1003': { status: 502, code: 'bq' } });
    const a = render(<ScoutTextPanel companyId="1005" canEdit={false} />);
    expect(await screen.findByText('この企業は直近 1 年に送信したスカウトがありません')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'コピー' })).toBeNull();
    a.unmount();
    const b = render(<ScoutTextPanel companyId="1002" canEdit={false} />);
    expect(await screen.findByText('スカウト文面のデータを取得できませんでした')).toBeTruthy();
    b.unmount();
    render(<ScoutTextPanel companyId="1003" canEdit={false} />);
    expect(await screen.findByText(/BigQuery の表がありません/)).toBeTruthy();
  });

  it('「NotebookLM で開く」は、コピーのボタンの隣（同じ行）に出る。文面を出せない状態でも、見出しの下に出る', async () => {
    notebookUrl = SHARED;
    installFetch({ '1001': await load('1001'), '1005': await load('1005'), '1003': { status: 502, code: 'bq' } });
    const a = render(<ScoutTextPanel companyId="1001" canEdit={false} />);
    const link = (await screen.findByTestId('notebook-open')) as HTMLAnchorElement;
    expect(link.getAttribute('href')).toBe(SHARED);
    expect(link.target).toBe('_blank');
    expect(link.rel).toBe('noopener noreferrer');
    expect(link.textContent).toContain('NotebookLM で開く');
    const row = screen.getByRole('button', { name: 'コピー' }).parentElement!;
    expect(row.className).toBe('scout-text-actions');
    expect(row.contains(link)).toBe(true);
    // コピー → リンク の順
    expect(screen.getByRole('button', { name: 'コピー' }).compareDocumentPosition(link) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    a.unmount();
    for (const id of ['1005', '1003']) {
      const r = render(<ScoutTextPanel companyId={id} canEdit={false} />);
      expect((await screen.findByTestId('notebook-open')).getAttribute('href')).toBe(SHARED);
      expect(screen.queryByRole('button', { name: 'コピー' })).toBeNull();
      expect(within(screen.getByTestId('scout-text')).getByTestId('notebook-open')).toBeTruthy();
      r.unmount();
    }
  });

  it('英語表示: 画面の文言は英語、作る文面は日本語のまま', async () => {
    const d = await load('1002');
    installFetch({ '1002': d });
    setLang('en');
    render(<ScoutTextPanel companyId="1002" canEdit={false} />);
    expect(await screen.findByRole('table', { name: 'List of scout messages' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Copy' })).toBeTruthy();
    const ui = screen.getByTestId('scout-text');
    expect(within(ui).getByRole('heading', { level: 2 }).textContent).toContain('Scout message data for NotebookLM');
    expect((screen.getByLabelText('Text to paste into the NotebookLM chat') as HTMLTextAreaElement).value).toContain('# 添削するデータ｜');
  });
});
