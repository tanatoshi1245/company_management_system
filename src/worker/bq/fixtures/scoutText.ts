import type { Row } from '../parseRows';
import { addDays, todayJst } from '../../../shared/calendar/periods';
import { between, seeded } from './random';
import { mockAccountTypes, mockCompanies } from './board';

/**
 * NotebookLM 用のスカウト文面データのフィクスチャ（cms_scout_text_templates / _daily / _company_occ）。
 * 企業ごとに同じ値になる（乱数の種 = 企業 ID）。文面 × 職種 × 送信日 の通数を先に作り、期間の合計・企業 × 職種 の合計をそこから足し上げるので、表どうしの数字は合う。
 * 5 社に 1 社（ID が 5 の倍数）は直近 1 年のスカウトが無い企業（空の状態の確認用）
 */
const OCCS = ['IT関連', '営業', 'アドミン系', 'サービス・リテール系', 'マーケティング', '(未入力)'] as const;
const BENCH: Record<string, [number, number] | null> = { IT関連: [0.078, 106], 営業: [0.051, 146], アドミン系: [0.067, 142], 'サービス・リテール系': [0.069, 150], マーケティング: [0.053, 115], '(未入力)': null };
const SUBJECTS = ['【面接確約】グローバルな環境で経験を活かしませんか？', 'We are hiring: Business Analyst (Tokyo)', '【特別スカウト】〇〇様のご経験を拝見しご連絡しました', '【リモート可】英語を使うカスタマーサポート募集'];

interface MockDay { date: string; sends: number; replies: number }
interface MockSeg { occ: string; sends: number; replies: number; days: MockDay[] }
interface MockTpl { key: string; subject: string; body: string; first: string; account: string; segs: MockSeg[] }

/** 通数を first〜first + span 日 の中の 1〜6 日に割り振る（合計 = sends / replies） */
function spread(rand: () => number, first: string, span: number, sends: number, replies: number): MockDay[] {
  const n = Math.min(sends, between(rand, 1, 6), span + 1);
  const by = new Map<string, MockDay>();
  let left = replies;
  for (let i = 0; i < n; i++) {
    const date = addDays(first, n === 1 ? 0 : Math.round((span * i) / (n - 1)));
    const k = Math.floor(sends / n) + (i < sends % n ? 1 : 0);
    const r = Math.min(k, i === n - 1 ? left : Math.ceil(left / 2));
    left -= r;
    const d = by.get(date) ?? { date, sends: 0, replies: 0 };
    d.sends += k;
    d.replies += r;
    by.set(date, d);
  }
  return Array.from(by.values());
}

function gen(id: string, today: string): { tpls: MockTpl[]; other: Map<string, [number]> } | null {
  const c = mockCompanies(today).find((x) => String(x.id) === id);
  if (!c || c.id % 5 === 0) return null;
  const rand = seeded(c.id * 7919);
  // アカウント種別は文面ごとに 1 つ（複数アカウントの企業は、文面を順に割り振る）
  const accounts = mockAccountTypes(c);
  const n = between(rand, 2, 4);
  const tpls: MockTpl[] = [];
  for (let i = 0; i < n; i++) {
    const segs: MockSeg[] = [];
    const k = between(rand, 1, 3);
    for (let j = 0; j < k; j++) {
      const occ = OCCS[(c.id + i + j * 2) % OCCS.length];
      if (segs.some((s) => s.occ === occ)) continue;
      const sends = between(rand, 3, 90);
      const replies = Math.min(sends, Math.floor(sends * rand() * 0.16));
      segs.push({ occ, sends, replies, days: [] });
    }
    segs.sort((a, b) => b.sends - a.sends || a.occ.localeCompare(b.occ));
    const first = addDays(today, -between(rand, 120, 330));
    const span = between(rand, 1, 100);
    for (const sg of segs) sg.days = spread(rand, first, span, sg.sends, sg.replies);
    const body = [`〇〇様`, '', `はじめまして。${c.name} 採用担当です。`, 'ご経歴を拝見し、ぜひ一度お話ししたくご連絡しました。', '', `■ 募集職種（${i + 1}）`, '・仕事内容: 既存顧客の対応と新規提案', '・勤務地: 東京都（週 2 日リモート可）', '', 'ご興味があれば「興味あり」でご返信ください。', '連絡先: [メールアドレス] / [電話番号]'].join('\n');
    tpls.push({ key: `${String(i).padStart(2, '0')}${String(c.id).padStart(6, '0')}${'a'.repeat(24)}`, subject: SUBJECTS[(c.id + i) % SUBJECTS.length], body, first, account: accounts[i % accounts.length] ?? '不明', segs });
  }
  tpls.sort((a, b) => b.segs.reduce((x, s) => x + s.sends, 0) - a.segs.reduce((x, s) => x + s.sends, 0) || a.first.localeCompare(b.first));
  // 文面を載せていないスカウト（同じ文面 3 通未満）: 職種ごとに少しだけ足す
  const other = new Map<string, [number]>();
  for (const occ of OCCS) if (rand() < 0.5) other.set(occ, [between(rand, 1, 4)]);
  return { tpls, other };
}

/**
 * 期間（送信日 from〜to）に 1 通以上送った文面。期間の送信の多い順に limit 件（src/worker/sql/scoutText.ts の scoutTextTemplatesQuery と同じ形）。
 * sends / replies / occ_json は期間の数字、year_* は直近 1 年の数字。account を渡すと、そのアカウント種別の文面だけ
 */
export function mockScoutTextTemplates(id: string, from: string, to: string, account: string | null, limit: number, today = todayJst()): Row[] {
  const g = gen(id, today);
  if (!g) return [];
  const rows = g.tpls.flatMap((t, i) => {
    if (account && t.account !== account) return [];
    const occs = t.segs
      .map((s) => {
        const days = s.days.filter((d) => d.date >= from && d.date <= to);
        return { occ: s.occ, sends: days.reduce((a, d) => a + d.sends, 0), replies: days.reduce((a, d) => a + d.replies, 0) };
      })
      .filter((o) => o.sends > 0)
      .sort((a, b) => b.sends - a.sends || a.occ.localeCompare(b.occ));
    if (!occs.length) return [];
    // 直近 1 年（期間・アカウント種別で絞らない）
    const year = t.segs.map((s) => ({ occ: s.occ, sends: s.sends, replies: s.replies })).sort((a, b) => b.sends - a.sends || a.occ.localeCompare(b.occ));
    return [
      {
        template_key: t.key,
        rank_in_company: i + 1,
        subject: t.subject,
        body: t.body,
        sends: occs.reduce((a, o) => a + o.sends, 0),
        replies: occs.reduce((a, o) => a + o.replies, 0),
        occ_json: JSON.stringify(occs.map((o) => ({ occ: o.occ, sends: o.sends, replies: o.replies }))),
        year_sends: year.reduce((a, o) => a + o.sends, 0),
        year_replies: year.reduce((a, o) => a + o.replies, 0),
        year_occ_json: JSON.stringify(year),
      },
    ];
  });
  rows.sort((a, b) => b.sends - a.sends || a.rank_in_company - b.rank_in_company);
  return rows.map(({ rank_in_company: _r, ...r }, i) => ({ ...r, rank_in_period: i + 1, templates_total: rows.length })).filter((r) => r.rank_in_period <= limit);
}

/** 企業が直近 1 年に送った職種（大）と、職種の中央値（scoutTextCompanyOccQuery と同じ形）。sends = 文面を載せていないスカウトも含む全体 */
export function mockScoutTextCompanyOcc(id: string, today = todayJst()): Row[] {
  const g = gen(id, today);
  if (!g) return [];
  const by = new Map<string, number>();
  for (const t of g.tpls) for (const s of t.segs) by.set(s.occ, (by.get(s.occ) ?? 0) + s.sends);
  for (const [occ, [sends]] of g.other) by.set(occ, (by.get(occ) ?? 0) + sends);
  return Array.from(by, ([occ, sends]) => ({ occ_l: occ, sends, bench_median_rate: BENCH[occ]?.[0] ?? null, window_from: addDays(today, -365), window_to: addDays(today, -1), refreshed_at: `${today} 08:21` })).sort((a, b) => b.sends - a.sends || a.occ_l.localeCompare(b.occ_l));
}
