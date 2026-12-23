import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { ScoutTextPanel, SCOUT_TEXT_DEFAULT_PICK } from '../../src/app/features/company/components/ScoutTextPanel';
import { clearResourceCache } from '../../src/app/lib/useResource';
import { setLang } from '../../src/shared/i18n/lang';
import { MockBqClient } from '../../src/worker/bq/mockClient';
import { loadScoutText } from '../../src/worker/services/scoutTextService';
import { belowOccupations, buildScoutTextDoc, buildScoutTextRequest } from '../../src/shared/scoutTextDoc';
import { todayJst } from '../../src/shared/calendar/periods';
import type { ScoutTextResponse } from '../../src/shared/schema/scoutText';

/** 企業詳細「NotebookLM 用のスカウト文面データ」パネル。応答は Worker と同じ組み立て（モックのマート）で作る */
const realFetch = globalThis.fetch;
let writeText: ReturnType<typeof vi.fn>;

function installFetch(by: Record<string, ScoutTextResponse | { status: number; code: string }>) {
  globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
    const m = String(input).match(/^\/api\/companies\/(\d+)\/scout-text$/);
    const hit = m ? by[m[1]] : undefined;
    if (!hit) return Response.json({ error: 'not found', code: 'notFound' }, { status: 404 });
    if ('status' in hit) return Response.json({ error: 'x', code: hit.code }, { status: hit.status });
    return Response.json(hit);
  }) as typeof fetch;
}

beforeEach(() => {
  clearResourceCache();
  writeText = vi.fn(async () => undefined);
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
});
afterEach(() => {
  cleanup();
  setLang('ja');
  globalThis.fetch = realFetch;
});

const load = async (id: string) => (await loadScoutText(new MockBqClient(), id))!;
const preview = () => screen.getByLabelText('NotebookLM に読み込ませる文面') as HTMLTextAreaElement;

describe('ScoutTextPanel', () => {
  it('文面の一覧を出し、既定で送信の多い順の上位を選んだ文面を作る。コピーとダウンロードができる', async () => {
    const d = await load('1001');
    installFetch({ '1001': d });
    render(<ScoutTextPanel companyId="1001" />);
    const table = await screen.findByRole('table', { name: 'スカウト文面の一覧' });
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows).toHaveLength(d.templates.length);
    const defaults = d.templates.slice(0, SCOUT_TEXT_DEFAULT_PICK).map((t) => t.key);
    expect(within(table).getAllByRole('checkbox').filter((c) => (c as HTMLInputElement).checked)).toHaveLength(defaults.length);
    expect(preview().value).toBe(buildScoutTextDoc(d, { keys: defaults, today: todayJst() }));
    expect(screen.getByText(`${d.window!.from}〜${d.window!.to} に送信した分・${d.window!.refreshedAt} 更新`)).toBeTruthy();
    // 1 件外すと、その文面は文面から消える
    fireEvent.click(within(table).getByRole('checkbox', { name: '文面 1 を選ぶ' }));
    const rest = defaults.slice(1);
    expect(preview().value).toBe(buildScoutTextDoc(d, { keys: rest, today: todayJst() }));
    expect(preview().value).not.toContain(`文面ID: ${d.templates[0].key}`);
    // コピー
    fireEvent.click(screen.getByRole('button', { name: 'データをコピー' }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(preview().value));
    expect((await screen.findByRole('status')).textContent).toBe('データをコピーしました');
    fireEvent.click(screen.getByRole('button', { name: '依頼文をコピー' }));
    await waitFor(() => expect(writeText).toHaveBeenLastCalledWith(buildScoutTextRequest(d, rest.length)));
    // ダウンロード（.md）
    const created: Blob[] = [];
    const createObjectURL = vi.fn((b: Blob) => (created.push(b), 'blob:x'));
    Object.defineProperty(URL, 'createObjectURL', { value: createObjectURL, configurable: true });
    Object.defineProperty(URL, 'revokeObjectURL', { value: vi.fn(), configurable: true });
    let name = '';
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      name = this.download;
    });
    fireEvent.click(screen.getByRole('button', { name: 'ダウンロード（.md）' }));
    expect(name).toBe(`scout-text_1001_${todayJst()}.md`);
    expect(await created[0].text()).toBe(preview().value);
    click.mockRestore();
  });

  it('選び方: 職種の中央値を下回る文面 / すべて / 選択を外す', async () => {
    const d = await load('1001');
    installFetch({ '1001': d });
    render(<ScoutTextPanel companyId="1001" />);
    const table = await screen.findByRole('table', { name: 'スカウト文面の一覧' });
    const checked = () => within(table).getAllByRole('checkbox').filter((c) => (c as HTMLInputElement).checked).length;
    const below = d.templates.filter((t) => belowOccupations(t, d.occupations).length > 0);
    expect(below.length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: /職種の中央値を下回る文面/ }));
    expect(checked()).toBe(below.length);
    expect(preview().value).toBe(buildScoutTextDoc(d, { keys: below.map((t) => t.key), today: todayJst() }));
    fireEvent.click(screen.getByRole('button', { name: /^すべて/ }));
    expect(checked()).toBe(d.templates.length);
    fireEvent.click(screen.getByRole('button', { name: '選択を外す' }));
    expect(checked()).toBe(0);
    expect(preview().value).toContain('（載せる文面がありません）');
  });

  it('スカウトの無い企業・取得の失敗・表が無いとき（code: bq）はその旨を出し、コピーのボタンは出さない', async () => {
    installFetch({ '1005': await load('1005'), '1002': { status: 500, code: 'internal' }, '1003': { status: 502, code: 'bq' } });
    const a = render(<ScoutTextPanel companyId="1005" />);
    expect(await screen.findByText('この企業は直近 1 年に送信したスカウトがありません')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'データをコピー' })).toBeNull();
    a.unmount();
    const b = render(<ScoutTextPanel companyId="1002" />);
    expect(await screen.findByText('スカウト文面のデータを取得できませんでした')).toBeTruthy();
    b.unmount();
    render(<ScoutTextPanel companyId="1003" />);
    expect(await screen.findByText(/BigQuery の表がありません/)).toBeTruthy();
  });

  it('英語表示: 画面の文言は英語、作る文面は日本語のまま', async () => {
    const d = await load('1002');
    installFetch({ '1002': d });
    setLang('en');
    render(<ScoutTextPanel companyId="1002" />);
    expect(await screen.findByRole('table', { name: 'List of scout messages' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Copy data' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Copy request' })).toBeTruthy();
    const ui = screen.getByTestId('scout-text');
    expect(within(ui).getByRole('heading', { level: 2 }).textContent).toContain('Scout message data for NotebookLM');
    expect((screen.getByLabelText('Text to load into NotebookLM') as HTMLTextAreaElement).value).toContain('# スカウト文面の添削用データ｜');
  });
});
