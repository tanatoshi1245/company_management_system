import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { ScoutTextPanel, windowCoverage } from '../../src/app/features/company/components/ScoutTextPanel';
import { clearResourceCache } from '../../src/app/lib/useResource';
import { setLang } from '../../src/shared/i18n/lang';
import { addDays } from '../../src/shared/calendar/periods';
import { fmtYmd } from '../../src/app/lib/format';
import { MockBqClient } from '../../src/worker/bq/mockClient';
import { loadScoutText } from '../../src/worker/services/scoutTextService';
import { mockAccountTypes, mockCompanies } from '../../src/worker/bq/fixtures/board';
import { DOC_SPLIT, SCOUT_TEXT_CHAT_TARGET_CHARS, buildScoutTextChat, scoutTextChars, splitScoutTextChat } from '../../src/shared/scoutTextDoc';
import type { ScoutTextResponse } from '../../src/shared/schema/scoutText';

/** 企業詳細「NotebookLM 用のスカウト文面データ」パネル。応答は Worker と同じ組み立て（モックのマート）で作る */
const realFetch = globalThis.fetch;
let writeText: ReturnType<typeof vi.fn>;
/** 取りに行った URL（期間・アカウントが付いているかの確認用） */
let asked: string[] = [];

/** 共通のノートブック（Worker の変数 NOTEBOOK_URL）。null のあいだは、NotebookLM のリンクの API は 404（リンクは出ない） */
let notebookUrl: string | null = null;
const SHARED = 'https://notebook.google.com/notebook/11111111-2222-4333-8444-555555555555';

type Override = (res: ScoutTextResponse) => ScoutTextResponse;
/** 応答は、URL の期間・アカウントで Worker と同じに作る。fail に入れた企業は失敗、patch で応答を書き換えられる。hold が返す Promise が終わるまで、その URL の応答を待たせられる */
function installFetch(opts: { fail?: Record<string, { status: number; code: string }>; patch?: Override; hold?: (url: string) => Promise<void> | undefined } = {}) {
  globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    const nb = url.match(/^\/api\/companies\/(\d+)\/notebook$/);
    if (nb && notebookUrl) return Response.json({ companyId: nb[1], url: null, defaultUrl: notebookUrl, registrable: false, updatedBy: null, updatedAt: null });
    const m = url.match(/^\/api\/companies\/(\d+)\/scout-text\?(.*)$/);
    if (!m) return Response.json({ error: 'not found', code: 'notFound' }, { status: 404 });
    asked.push(url);
    await opts.hold?.(url);
    const fail = opts.fail?.[m[1]];
    if (fail) return Response.json({ error: 'x', code: fail.code }, { status: fail.status });
    const q = new URLSearchParams(m[2]);
    const res = await loadScoutText(new MockBqClient(), m[1], { period: { from: q.get('from')!, to: q.get('to')! }, account: q.get('account') });
    if (!res) return Response.json({ error: 'not found', code: 'notFound' }, { status: 404 });
    return Response.json(opts.patch ? opts.patch(res) : res);
  }) as typeof fetch;
}

beforeEach(() => {
  clearResourceCache();
  notebookUrl = null;
  asked = [];
  writeText = vi.fn(async () => undefined);
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
});
afterEach(() => {
  cleanup();
  setLang('ja');
  globalThis.fetch = realFetch;
});

const load = async (id: string, from: string, to: string, account: string | null = null) => (await loadScoutText(new MockBqClient(), id, { period: { from, to }, account }))!;
/** いちばん送信の多い文面が、前半（〜その日）にも後半にも出る日 */
async function cutDay(id: string, w: { from: string; to: string }): Promise<string> {
  const all = await load(id, w.from, w.to);
  for (let k = 1; k < 24; k++) {
    const day = addDays(w.from, k * 15);
    const n = (await load(id, w.from, day)).templates.find((x) => x.key === all.templates[0].key)?.sends ?? 0;
    if (n > 0 && n < all.templates[0].sends) return day;
  }
  throw new Error('割る日が見つからない');
}
/** モックのマートの期間（直近 1 年） */
const win = async (id = '1001') => (await loadScoutText(new MockBqClient(), id))!.window!;
const preview = () => screen.getByLabelText('NotebookLM のチャットに貼る文面') as HTMLTextAreaElement;
const table = () => screen.findByRole('table', { name: 'スカウト文面の一覧' });
const radios = (t: HTMLElement) => within(t).getAllByRole('radio') as HTMLInputElement[];
const panel = (id: string, from: string, to: string, extra: { account?: string; accountNote?: string; range?: string } = {}) => <ScoutTextPanel companyId={id} canEdit={false} from={from} to={to} range={extra.range ?? '選んだ期間'} account={extra.account} accountNote={extra.accountNote} />;

describe('ScoutTextPanel', () => {
  it('選んでいる期間を付けて取りに行き、その期間に送った文面だけを一覧に出す。選べるのは 1 つ（既定 = 期間の送信がいちばん多い文面）で、1 回のコピーで写せる', async () => {
    const w = await win();
    const d = await load('1001', w.from, w.to);
    installFetch();
    render(panel('1001', w.from, w.to, { range: '2026年1月〜2026年12月' }));
    const t = await table();
    expect(asked).toEqual([`/api/companies/1001/scout-text?from=${w.from}&to=${w.to}`]);
    const rows = within(t).getAllByRole('row').slice(1);
    expect(rows).toHaveLength(d.templates.length);
    // 選ぶのはラジオボタン（複数は選べない）。チェックボックス・選び方のボタンは無い
    expect(within(t).queryAllByRole('checkbox')).toHaveLength(0);
    expect(radios(t).map((r) => r.checked)).toEqual(d.templates.map((_, i) => i === 0));
    expect(new Set(radios(t).map((r) => r.name)).size).toBe(1);
    expect(screen.queryByRole('button', { name: /すべて|選択を外す|上位|下回る文面/ })).toBeNull();
    expect(preview().value).toBe(buildScoutTextChat(d, { key: d.templates[0].key }));
    expect(preview().value.startsWith('このスカウト文面を、ノートブックのルールに沿って添削・書き直してください。')).toBe(true);
    // 見出しの横: 期間（企業詳細のほかのパネルと同じ書き方）と、データがいつまでの分か
    expect(screen.getByText(`2026年1月〜2026年12月 に送信した文面・データは ${fmtYmd(w.to)} 送信分まで（${w.refreshedAt} 更新）`)).toBeTruthy();
    // 一覧の数字は期間の数字
    expect(within(rows[0]).getByText(String(d.templates[0].sends))).toBeTruthy();
    // 貼る文面の欄のすぐ上に、数字が直近 1 年の合計であることを 1 行で出す（一覧の数字と違って見えるため）
    const note = screen.getByTestId('scout-text-year-note');
    expect(note.textContent).toBe('貼る文面の「直し方」と実績の数字は、直近 1 年・全アカウントの合計です（上の一覧は、選んでいる期間・アカウントの数字）。');
    expect(note.nextElementSibling).toBe(preview());
    // コピーのボタンは 1 つだけ（ダウンロードは無い）
    expect(screen.getAllByRole('button', { name: /コピー/ })).toHaveLength(1);
    expect(screen.queryByRole('button', { name: /ダウンロード/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'コピー' }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(preview().value));
    await waitFor(() => expect(screen.getByTestId('scout-text-flash').textContent).toBe('コピーしました'));
  });

  it('別の文面を選ぶと、選択はその 1 つに入れ替わり、貼る文面もその文面だけになる（コピー済みの表示は消える）', async () => {
    const w = await win();
    const d = await load('1001', w.from, w.to);
    expect(d.templates.length).toBeGreaterThanOrEqual(2);
    installFetch();
    render(panel('1001', w.from, w.to));
    const t = await table();
    fireEvent.click(screen.getByRole('button', { name: 'コピー' }));
    await waitFor(() => expect(screen.getByTestId('scout-text-flash').textContent).toBe('コピーしました'));
    fireEvent.click(within(t).getByRole('radio', { name: '文面 2 を選ぶ' }));
    expect(radios(t).map((r) => r.checked)).toEqual(d.templates.map((_, i) => i === 1));
    expect(preview().value).toBe(buildScoutTextChat(d, { key: d.templates[1].key }));
    expect(preview().value.match(/^本文:$/gm)).toHaveLength(1);
    expect(screen.getByRole('status').textContent).toBe('');
    // 選んでいる行の印は data-selected（ふつうの表なので aria-selected は使わない）
    const rows = within(t).getAllByRole('row').slice(1);
    expect(rows.map((r) => r.getAttribute('data-selected'))).toEqual(d.templates.map((_, i) => (i === 1 ? 'true' : null)));
    expect(rows.some((r) => r.hasAttribute('aria-selected'))).toBe(false);
    const chars = scoutTextChars(preview().value);
    expect(screen.getByTestId('scout-text-chars').textContent).toBe(`文面 2・${chars.toLocaleString('ja-JP')} 字（目安 2,000 字以内）`);
  });

  it('行のどこをクリックしても選べる（件名・数字のセル）。選べるのは 1 つのまま', async () => {
    const w = await win();
    const d = await load('1001', w.from, w.to);
    expect(d.templates.length).toBeGreaterThanOrEqual(3);
    installFetch();
    render(panel('1001', w.from, w.to));
    const t = await table();
    const rows = within(t).getAllByRole('row').slice(1);
    // 件名のセル
    fireEvent.click(rows[2].querySelector('td.subject')!);
    expect(radios(t).map((r) => r.checked)).toEqual(d.templates.map((_, i) => i === 2));
    expect(preview().value).toBe(buildScoutTextChat(d, { key: d.templates[2].key }));
    // 数字のセル
    fireEvent.click(rows[1].querySelectorAll('td.num')[1]);
    expect(radios(t).map((r) => r.checked)).toEqual(d.templates.map((_, i) => i === 1));
    // 表は、中をスクロールする枠の中（文面が多くても、コピーのボタンが遠くならない）
    expect(t.parentElement!.className).toBe('table-wrap scout-text-wrap');
  });

  it('期間を変えると取り直し、一覧はその期間の文面と数字になる。選んでいた文面が期間に無ければ、一覧の先頭を選び直す', async () => {
    const w = await win();
    const all = await load('1001', w.from, w.to);
    // いちばん送信の多い文面が入るが、通数は減る期間
    const cut = await cutDay('1001', w);
    const early = await load('1001', w.from, cut);
    expect(early.templates.length).toBeGreaterThan(0);
    expect(early.templates.length).toBeLessThan(all.templates.length);
    installFetch();
    const r = render(panel('1001', w.from, w.to));
    let t = await table();
    // 全期間で、前半の期間に無い文面を選んでおく
    const gone = all.templates.findIndex((x) => !early.templates.some((e) => e.key === x.key));
    expect(gone).toBeGreaterThan(0);
    fireEvent.click(radios(t)[gone]);
    expect(preview().value).toBe(buildScoutTextChat(all, { key: all.templates[gone].key }));
    r.rerender(panel('1001', w.from, cut));
    await waitFor(() => expect(asked).toContain(`/api/companies/1001/scout-text?from=${w.from}&to=${cut}`));
    await waitFor(() => expect(screen.getByRole('table', { name: 'スカウト文面の一覧' }).querySelectorAll('tbody tr')).toHaveLength(early.templates.length));
    t = await table();
    expect(radios(t).map((x) => x.checked)).toEqual(early.templates.map((_, i) => i === 0));
    // 一覧の数字は期間の数字
    expect(within(within(t).getAllByRole('row')[1]).getByText(String(early.templates[0].sends))).toBeTruthy();
    expect(preview().value).toBe(buildScoutTextChat(early, { key: early.templates[0].key }));
    // 貼る文面の「直し方」は直近 1 年の数字なので、期間を変えても、同じ文面なら同じ
    expect(preview().value).toBe(buildScoutTextChat(all, { key: early.templates[0].key }));
    expect(preview().value).toMatch(/\n- 直し方: (小さく直す|組み直す)（直近 1 年: /);
    // 期間を戻すと、選んでいた文面が一覧に戻るので、その文面を選んだ状態に戻る
    r.rerender(panel('1001', w.from, w.to));
    await waitFor(() => expect(preview().value).toBe(buildScoutTextChat(all, { key: all.templates[gone].key })));
  });

  it('アカウントを選んでいれば、アカウントも付けて取りに行く（そのアカウントが送った文面だけ）', async () => {
    const co = mockCompanies().find((c) => mockAccountTypes(c).length === 2 && c.id % 5 !== 0)!;
    const id = String(co.id);
    const w = await win(id);
    const acc = mockAccountTypes(co)[1];
    const d = await load(id, w.from, w.to, acc);
    const all = await load(id, w.from, w.to);
    expect(d.templates.length).toBeLessThan(all.templates.length);
    installFetch();
    render(panel(id, w.from, w.to, { account: acc, accountNote: `（${acc}）`, range: '2026年12月' }));
    const t = await table();
    expect(asked).toEqual([`/api/companies/${id}/scout-text?from=${w.from}&to=${w.to}&account=${encodeURIComponent(acc)}`]);
    expect(within(t).getAllByRole('row').slice(1)).toHaveLength(d.templates.length);
    expect(preview().value).toBe(buildScoutTextChat(d, { key: d.templates[0].key }));
    expect(screen.getByText(new RegExp(`^2026年12月（${acc}） に送信した文面・`))).toBeTruthy();
  });

  it('貼る文面が目安の文字数を超えても、主のボタンは「コピー」（分けない）1 つ。その下に、送信できなかったときの次の手として「1/2 をコピー」「2/2 をコピー」を出す', async () => {
    const w = await win();
    const long = Array.from({ length: 20 }, (_, i) => [1, 2, 3].map((j) => `これは第 ${i + 1} 段落の ${j} 行目の文です。長い本文でも途中で切らずに載せます。`).join('\n')).join('\n\n');
    // 2 件目だけ長い本文にする
    const patch: Override = (res) => ({ ...res, templates: res.templates.map((x, i) => (i === 1 ? { ...x, body: long } : x)) });
    const d = patch(await load('1001', w.from, w.to));
    installFetch({ patch });
    render(panel('1001', w.from, w.to));
    const t = await table();
    // 1 件目は目安の中: 注意は出ない。コピーのボタンは 1 つ。分けるほうの行は出ない
    expect(scoutTextChars(preview().value)).toBeLessThanOrEqual(SCOUT_TEXT_CHAT_TARGET_CHARS);
    expect(screen.queryByText(/目安の 2,000 字を超えています/)).toBeNull();
    expect(screen.getByTestId('scout-text-chars').className).toBe('muted small');
    expect(screen.getAllByRole('button', { name: /コピー/ }).map((b) => b.textContent)).toEqual(['コピー']);
    expect(screen.queryByTestId('scout-text-split')).toBeNull();
    fireEvent.click(radios(t)[1]);
    const whole = buildScoutTextChat(d, { key: d.templates[1].key });
    const parts = splitScoutTextChat(d, { key: d.templates[1].key })!;
    const chars = scoutTextChars(whole);
    expect(chars).toBeGreaterThan(SCOUT_TEXT_CHAT_TARGET_CHARS);
    const n = (x: string) => scoutTextChars(x).toLocaleString('ja-JP');
    // 案内の順: まず、そのまま貼る → 送信できなかったときだけ、2 回に分ける
    expect(
      screen.getByText(
        `貼る文面が ${n(whole)} 字で、目安の 2,000 字を超えています（本文が長いため。本文は切らずに載せています）。まず、そのまま貼って送信してください。送信できなかったときだけ、2 回に分けて貼ってください（下の「1/2 をコピー」→ NotebookLM に貼って送信 →「2/2 をコピー」→ 続けて貼って送信）。`,
      ),
    ).toBeTruthy();
    expect(screen.getByTestId('scout-text-chars').className).toBe('small warn-text');
    expect(screen.getByTestId('scout-text-chars').textContent).toBe(`文面 2・${n(whole)} 字（目安 2,000 字以内）`);
    // ボタンは「コピー」（主。分けない）→ 1/2 → 2/2 の順。主のボタンだけが primary
    const buttons = screen.getAllByRole('button', { name: /コピー/ });
    expect(buttons.map((b) => b.textContent)).toEqual(['コピー', '1/2 をコピー', '2/2 をコピー']);
    expect(buttons.map((b) => b.className)).toEqual(['btn primary', 'btn', 'btn']);
    // 分けるほうは、主のボタンの行の下の行（「送信できなかったときは…」の見出しつき）
    const split = screen.getByTestId('scout-text-split');
    expect(split.textContent).toContain('送信できなかったときは、2 回に分けて貼れます:');
    expect(screen.getByTestId('scout-text-split-chars').textContent).toBe(`1/2 = ${n(parts[0])} 字・2/2 = ${n(parts[1])} 字`);
    expect(buttons[0].closest('.scout-text-actions')?.compareDocumentPosition(split)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(split.contains(buttons[1]) && split.contains(buttons[2]) && !split.contains(buttons[0])).toBe(true);
    // 欄は、分けない文面（全文）が 1 つ。分けた 2 つの欄は、まだ出さない
    expect(preview().value).toBe(whole);
    expect(screen.queryByLabelText('NotebookLM のチャットに貼る文面（1/2）')).toBeNull();
    expect(screen.getByTestId('scout-text-year-note').nextElementSibling).toBe(preview());
    // 主のボタン = 分けない文面
    fireEvent.click(screen.getByRole('button', { name: 'コピー' }));
    await waitFor(() => expect(writeText).toHaveBeenLastCalledWith(whole));
    await waitFor(() => expect(screen.getByTestId('scout-text-flash').textContent).toBe('コピーしました'));
    expect(whole.endsWith(`本文:\n${long}\n`)).toBe(true);
    // 次の手: 1/2 → 2/2。押すと、分けた 2 つの欄も出る（全文の欄は残る）
    fireEvent.click(screen.getByRole('button', { name: '1/2 をコピー' }));
    await waitFor(() => expect(writeText).toHaveBeenLastCalledWith(parts[0]));
    await waitFor(() => expect(screen.getByTestId('scout-text-flash').textContent).toBe('1/2 をコピーしました。NotebookLM に貼って送信してから、「2/2 をコピー」を押してください'));
    const p1 = screen.getByLabelText('NotebookLM のチャットに貼る文面（1/2）') as HTMLTextAreaElement;
    const p2 = screen.getByLabelText('NotebookLM のチャットに貼る文面（2/2）') as HTMLTextAreaElement;
    expect([p1.value, p2.value]).toEqual(parts);
    expect(preview().value).toBe(whole);
    expect(p1.value.endsWith(`${DOC_SPLIT.tail1}\n`)).toBe(true);
    expect(p2.value.startsWith(DOC_SPLIT.head2)).toBe(true);
    // 2 回目にも情報の行がある
    expect(p2.value).toContain('\n- 直し方: ');
    for (const x of parts) expect(scoutTextChars(x)).toBeLessThanOrEqual(SCOUT_TEXT_CHAT_TARGET_CHARS);
    expect(screen.queryByText(/2 回に分けても 1 回ぶんが目安を超えています/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '2/2 をコピー' }));
    await waitFor(() => expect(writeText).toHaveBeenLastCalledWith(parts[1]));
    await waitFor(() => expect(screen.getByTestId('scout-text-flash').textContent).toBe('2/2 をコピーしました。NotebookLM に続けて貼って送信してください'));
    // 目安の中の文面に戻すと、ボタンは 1 つに戻り、分けた欄も消える
    fireEvent.click(radios(t)[0]);
    expect(screen.getAllByRole('button', { name: /コピー/ }).map((b) => b.textContent)).toEqual(['コピー']);
    expect(screen.queryByTestId('scout-text-split')).toBeNull();
    expect(preview().value).toBe(buildScoutTextChat(d, { key: d.templates[0].key }));
    // 長い文面を選び直したとき、分けた欄は閉じた状態に戻る
    fireEvent.click(radios(t)[1]);
    expect(screen.getByTestId('scout-text-split')).toBeTruthy();
    expect(screen.queryByLabelText('NotebookLM のチャットに貼る文面（1/2）')).toBeNull();
  });

  it('本文が特に長い文面: 2 回に分けても 1 回ぶんが目安を超えることを伝える。1 行だけの長い本文は分けられないので、ボタンは 1 つのまま', async () => {
    const w = await win();
    const huge = Array.from({ length: 45 }, (_, i) => [1, 2, 3].map((j) => `これは第 ${i + 1} 段落の ${j} 行目の文です。長い本文でも途中で切らずに載せます。`).join('\n')).join('\n\n');
    installFetch({ patch: (res) => ({ ...res, templates: res.templates.map((x, i) => (i === 0 ? { ...x, body: huge } : i === 1 ? { ...x, body: 'あ'.repeat(2500) } : x)) }) });
    render(panel('1001', w.from, w.to));
    const t = await table();
    await waitFor(() => expect(screen.getByTestId('scout-text-split-chars').textContent).toMatch(/（本文が特に長いため、2 回に分けても 1 回ぶんが目安を超えています。送信できないことがあります）$/));
    expect(screen.getByTestId('scout-text-split-chars').className).toBe('small warn-text');
    expect(screen.getAllByRole('button', { name: /コピー/ }).map((b) => b.textContent)).toEqual(['コピー', '1/2 をコピー', '2/2 をコピー']);
    fireEvent.click(radios(t)[1]);
    expect(screen.getAllByRole('button', { name: /コピー/ }).map((b) => b.textContent)).toEqual(['コピー']);
    expect(screen.queryByTestId('scout-text-split')).toBeNull();
    expect(screen.getByText(/本文は切らずに載せています）。そのまま貼って送信を試してください。NotebookLM のチャットで送信できないことがあります。$/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'コピー' }));
    await waitFor(() => expect(writeText).toHaveBeenLastCalledWith(preview().value));
  });

  it('Clipboard API が使えないときも、コピーできる（画面の外の欄から写す）。できなければ、その旨を出す', async () => {
    const w = await win();
    installFetch();
    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
    let copied = '';
    const exec = vi.fn(() => {
      copied = (document.activeElement as HTMLTextAreaElement | null)?.value ?? (document.querySelector('textarea[aria-hidden="true"]') as HTMLTextAreaElement | null)?.value ?? '';
      return true;
    });
    (document as unknown as { execCommand: unknown }).execCommand = exec;
    render(panel('1001', w.from, w.to));
    await table();
    fireEvent.click(screen.getByRole('button', { name: 'コピー' }));
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('コピーしました'));
    expect(exec).toHaveBeenCalledWith('copy');
    expect(copied).toBe(preview().value);
    // 写すための欄は残さない
    expect(document.querySelector('textarea[aria-hidden="true"]')).toBeNull();
    exec.mockImplementation(() => false);
    fireEvent.click(screen.getByRole('button', { name: 'コピー' }));
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('コピーできませんでした。下の欄の文面を選択してコピーしてください'));
    delete (document as unknown as { execCommand?: unknown }).execCommand;
  });

  it('期間・アカウントを切り替えた直後は、前の期間の一覧・貼る文面を出さない（取り終わるまで読み込み中）', async () => {
    const w = await win();
    const all = await load('1001', w.from, w.to);
    const cut = await cutDay('1001', w);
    const early = await load('1001', w.from, cut);
    let release: () => void = () => undefined;
    const gate = new Promise<void>((r) => (release = r));
    // 2 つ目の期間の応答だけ待たせる
    installFetch({ hold: (url) => (url.includes(`to=${cut}`) ? gate : undefined) });
    const r = render(panel('1001', w.from, w.to));
    await table();
    expect(preview().value).toBe(buildScoutTextChat(all, { key: all.templates[0].key }));
    r.rerender(panel('1001', w.from, cut));
    await waitFor(() => expect(asked).toContain(`/api/companies/1001/scout-text?from=${w.from}&to=${cut}`));
    // 待っている間: 前の期間の一覧・貼る文面・コピーのボタンは出ない
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.queryByRole('button', { name: /コピー/ })).toBeNull();
    expect(screen.queryByLabelText('NotebookLM のチャットに貼る文面')).toBeNull();
    release();
    await waitFor(() => expect(screen.getByRole('table', { name: 'スカウト文面の一覧' }).querySelectorAll('tbody tr')).toHaveLength(early.templates.length));
    expect(preview().value).toBe(buildScoutTextChat(early, { key: early.templates[0].key }));
  });

  it('企業が変わったら、選択は一覧の先頭に戻る（文面 ID が同じでも、前の企業の選択を引き継がない）', async () => {
    const [w1, w2] = [await win('1001'), await win('1002')];
    // 2 社の文面 ID を同じにする（k0, k1, …）
    const patch: Override = (res) => ({ ...res, templates: res.templates.map((x, i) => ({ ...x, key: `k${i}` })) });
    const d2 = patch(await load('1002', w2.from, w2.to));
    expect(d2.templates.length).toBeGreaterThanOrEqual(2);
    installFetch({ patch });
    const r = render(panel('1001', w1.from, w1.to));
    let t = await table();
    fireEvent.click(radios(t)[1]);
    expect(radios(t)[1].checked).toBe(true);
    r.rerender(panel('1002', w2.from, w2.to));
    await waitFor(() => expect(asked.some((u) => u.startsWith('/api/companies/1002/'))).toBe(true));
    await waitFor(() => expect(preview().value).toBe(buildScoutTextChat(d2, { key: 'k0' })));
    t = await table();
    expect(radios(t).map((x) => x.checked)).toEqual(d2.templates.map((_, i) => i === 0));
  });

  it('一覧の「言語」: 件名 + 本文から判定した言語を出す', async () => {
    const w = await win();
    installFetch({
      patch: (res) => ({
        ...res,
        templates: res.templates.map((x, i) => (i === 0 ? { ...x, subject: 'Kite crew wanted: Kite Planner', body: 'Hello,\n\nWe need a kite planner who can map the wind for our small crew.\nShould the wind suit you, a short note back is welcome.' } : x)),
      }),
    });
    render(panel('1001', w.from, w.to));
    const rows = within(await table()).getAllByRole('row').slice(1);
    expect(within(rows[0]).getByText('英語')).toBeTruthy();
    expect(within(rows[1]).getByText('日本語')).toBeTruthy();
    expect(preview().value).toContain('- 元の文面の言語: 英語\n');
  });

  it('期間に送信した文面が無い / 期間が文面データの期間（直近 1 年）の外 / 始まりが外: その旨を出す（外・無いときはコピーのボタンを出さない）。終わりだけが外のときは断りを出さない', async () => {
    const w = await win();
    const all = await load('1001', w.from, w.to);
    installFetch();
    expect(windowCoverage({ from: w.from, to: w.to }, w)).toBe('inside');
    expect(windowCoverage({ from: addDays(w.from, -1), to: w.to }, w)).toBe('startOutside');
    expect(windowCoverage({ from: addDays(w.from, -1), to: addDays(w.to, 6) }, w)).toBe('startOutside');
    // 終わりだけが外（週 1 回の更新がまだの直近の数日）は、中として扱う
    expect(windowCoverage({ from: w.to, to: addDays(w.to, 6) }, w)).toBe('inside');
    expect(windowCoverage({ from: w.from, to: addDays(w.to, 1) }, w)).toBe('inside');
    expect(windowCoverage({ from: addDays(w.to, 1), to: addDays(w.to, 7) }, w)).toBe('outside');
    expect(windowCoverage({ from: '2020-01-01', to: addDays(w.from, -1) }, w)).toBe('outside');
    // 期間がまるごと外
    const a = render(panel('1001', '2020-01-01', '2020-12-31'));
    expect(await screen.findByText(`選んでいる期間は、文面データのある期間（${fmtYmd(w.from)}〜${fmtYmd(w.to)} に送信した分。直近 1 年・週 1 回更新）の外です。期間を変えてください。`)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'コピー' })).toBeNull();
    expect(screen.queryByRole('table')).toBeNull();
    a.unmount();
    // 期間の始まりが外（1 年より前から選んでいる）: 断りを出して、ある分を出す
    const b = render(panel('1001', '2020-01-01', addDays(w.to, 5)));
    expect(await screen.findByText(`文面データがあるのは ${fmtYmd(w.from)}〜${fmtYmd(w.to)} に送信した分です（直近 1 年・週 1 回更新）。選んでいる期間のうち、${fmtYmd(w.from)} より前に送信した分は含まれていません。`)).toBeTruthy();
    expect(within(await table()).getAllByRole('row').slice(1)).toHaveLength(all.templates.length);
    b.unmount();
    // 期間の終わりだけが外（今月を選んでいて、週 1 回の更新がまだの日を含む = 既定の表示でほぼ毎日）: 断りは出さない。見出しの横の「データは ◯ 送信分まで」に任せる
    const c = render(panel('1001', w.from, addDays(w.to, 5), { range: '今月' }));
    expect(within(await table()).getAllByRole('row').slice(1)).toHaveLength(all.templates.length);
    expect(screen.queryByText(/含まれていません/)).toBeNull();
    expect(screen.getByTestId('scout-text').querySelectorAll('.notice')).toHaveLength(0);
    expect(screen.getByText(`今月 に送信した文面・データは ${fmtYmd(w.to)} 送信分まで（${w.refreshedAt} 更新）`)).toBeTruthy();
    c.unmount();
    // 期間は中だが、その期間に送った文面が無い（どの文面も送っていない 1 日）
    let day = w.to;
    while ((await load('1001', day, day)).templates.length) day = addDays(day, -1);
    render(panel('1001', day, day, { range: '12/1', accountNote: '（直接）' }));
    expect(await screen.findByText('12/1（直接） に送信した文面はありません（対象は、直近 1 年に同じ文面を 3 通以上送った文面）。期間を変えてください。')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'コピー' })).toBeNull();
    expect(screen.queryByText(/含まれていません/)).toBeNull();
  });

  it('スカウトの無い企業・取得の失敗・表が無いとき（code: bq）はその旨を出し、コピーのボタンは出さない', async () => {
    const w = await win();
    installFetch({ fail: { '1002': { status: 500, code: 'internal' }, '1003': { status: 502, code: 'bq' } } });
    const a = render(panel('1005', w.from, w.to));
    expect(await screen.findByText('この企業は直近 1 年に送信したスカウトがありません')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'コピー' })).toBeNull();
    a.unmount();
    const b = render(panel('1002', w.from, w.to));
    expect(await screen.findByText('スカウト文面のデータを取得できませんでした')).toBeTruthy();
    b.unmount();
    render(panel('1003', w.from, w.to));
    expect(await screen.findByText(/BigQuery の表がありません/)).toBeTruthy();
  });

  it('「NotebookLM で開く」は、コピーのボタンの隣（同じ行）に出る。文面を出せない状態でも、見出しの下に出る', async () => {
    notebookUrl = SHARED;
    const w = await win();
    installFetch({ fail: { '1003': { status: 502, code: 'bq' } } });
    const a = render(panel('1001', w.from, w.to));
    const link = (await screen.findByTestId('notebook-open')) as HTMLAnchorElement;
    expect(link.getAttribute('href')).toBe(SHARED);
    expect(link.target).toBe('_blank');
    expect(link.rel).toBe('noopener noreferrer');
    expect(link.textContent).toContain('NotebookLM で開く');
    const row = (await screen.findByRole('button', { name: 'コピー' })).parentElement!;
    expect(row.className).toBe('scout-text-actions');
    expect(row.contains(link)).toBe(true);
    // コピー → リンク の順
    expect(screen.getByRole('button', { name: 'コピー' }).compareDocumentPosition(link) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    a.unmount();
    // スカウトの無い企業 / 表が無い / 期間が外 / 期間に文面が無い
    for (const [id, from, to] of [['1005', w.from, w.to], ['1003', w.from, w.to], ['1001', '2020-01-01', '2020-12-31'], ['1001', addDays(w.from, 0), addDays(w.from, 0)]] as const) {
      const r = render(panel(id, from, to));
      expect((await screen.findByTestId('notebook-open')).getAttribute('href')).toBe(SHARED);
      expect(screen.queryByRole('button', { name: 'コピー' })).toBeNull();
      expect(within(screen.getByTestId('scout-text')).getByTestId('notebook-open')).toBeTruthy();
      r.unmount();
    }
  });

  it('英語表示: 画面の文言は英語、作る文面は日本語のまま', async () => {
    const w = await win('1002');
    installFetch();
    setLang('en');
    render(<ScoutTextPanel companyId="1002" canEdit={false} from={addDays(w.from, -3)} to={w.to} range="Dec 2026" accountNote=" (直接)" />);
    const t = await screen.findByRole('table', { name: 'List of scout messages' });
    expect(screen.getByRole('button', { name: 'Copy' })).toBeTruthy();
    const ui = screen.getByTestId('scout-text');
    expect(within(ui).getByRole('heading', { level: 2 }).textContent).toContain('Scout message data for NotebookLM');
    expect(within(t).getByRole('radio', { name: 'Pick message 1' })).toBeTruthy();
    expect(within(t).getByRole('columnheader', { name: 'Language' })).toBeTruthy();
    expect(screen.getByText(/^Messages sent Dec 2026 \(直接\) · data through /)).toBeTruthy();
    expect(screen.getByText(/^Message data covers scouts sent /)).toBeTruthy();
    expect(screen.getByTestId('scout-text-chars').textContent).toMatch(/^Message 1 · [\d,]+ characters \(guide: up to 2,000\)$/);
    expect(screen.getByTestId('scout-text-year-note').textContent).toBe('The rewrite level and the numbers in the text below are totals for the last 12 months across all accounts (the list above shows the selected period and account).');
    expect((screen.getByLabelText('Text to paste into the NotebookLM chat') as HTMLTextAreaElement).value).toContain('このスカウト文面を、ノートブックのルールに沿って添削・書き直してください。');
  });
});
