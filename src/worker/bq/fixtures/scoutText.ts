import type { Row } from '../parseRows';
import { addDays, todayJst } from '../../../shared/calendar/periods';
import { between, seeded } from './random';
import { mockCompanies } from './board';

/**
 * NotebookLM 用のスカウト文面データのフィクスチャ（cms_scout_text_templates / _segments / _company_occ）。
 * 企業ごとに同じ値になる（乱数の種 = 企業 ID）。文面 × 職種 の通数を先に作り、文面の合計・企業 × 職種 の合計をそこから足し上げるので 3 表の数字は合う。
 * 5 社に 1 社（ID が 5 の倍数）は期間内のスカウトが無い企業（空の状態の確認用）
 */
const OCCS = ['IT関連', '営業', 'アドミン系', 'サービス・リテール系', 'マーケティング', '(未入力)'] as const;
const OCC_MID: Record<string, string[]> = {
  IT関連: ['IT関連（オープン・WEB系）', 'IT関連（その他）', 'IT関連（インフラ）'],
  営業: ['営業（法人）', '営業（個人）', '海外営業'],
  アドミン系: ['事務系', '総務/人事', '財務/会計'],
  'サービス・リテール系': ['ホテル/レジャー/外食系/旅行', 'カスタマーサービス', '流通・小売/消費財/ファッション'],
  マーケティング: ['企画/マーケティング/PR'],
  '(未入力)': ['(未入力)'],
};
const BENCH: Record<string, [number, number] | null> = { IT関連: [0.078, 106], 営業: [0.051, 146], アドミン系: [0.067, 142], 'サービス・リテール系': [0.069, 150], マーケティング: [0.053, 115], '(未入力)': null };
const SUBJECTS = ['【面接確約】グローバルな環境で経験を活かしませんか？', 'We are hiring: Business Analyst (Tokyo)', '【特別スカウト】〇〇様のご経験を拝見しご連絡しました', '【リモート可】英語を使うカスタマーサポート募集'];

interface MockSeg { occ: string; sends: number; replies: number; auto: number; hires: number }
interface MockTpl { key: string; subject: string; body: string; first: string; last: string; segs: MockSeg[] }

/** 通数 n を上位の値に割り振る（[{v, n}] の JSON。合計 = n） */
function topJson(values: string[], n: number): string {
  const out: { v: string; n: number }[] = [];
  let left = n;
  values.forEach((v, i) => {
    const k = i === values.length - 1 ? left : Math.min(left, Math.ceil(left * 0.6));
    if (k > 0) out.push({ v, n: k });
    left -= k;
  });
  return JSON.stringify(out);
}

function gen(id: string, today: string): { tpls: MockTpl[]; other: Map<string, [number, number]> } | null {
  const c = mockCompanies(today).find((x) => String(x.id) === id);
  if (!c || c.id % 5 === 0) return null;
  const rand = seeded(c.id * 7919);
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
      segs.push({ occ, sends, replies, auto: i % 2 === 0 ? 0 : sends, hires: replies > 4 && j === 0 ? 1 : 0 });
    }
    segs.sort((a, b) => b.sends - a.sends || a.occ.localeCompare(b.occ));
    const first = addDays(today, -between(rand, 120, 330));
    const body = [`〇〇様`, '', `はじめまして。${c.name} 採用担当です。`, 'ご経歴を拝見し、ぜひ一度お話ししたくご連絡しました。', '', `■ 募集職種（${i + 1}）`, '・仕事内容: 既存顧客の対応と新規提案', '・勤務地: 東京都（週 2 日リモート可）', '', 'ご興味があれば「興味あり」でご返信ください。', '連絡先: [メールアドレス] / [電話番号]'].join('\n');
    tpls.push({ key: `${String(i).padStart(2, '0')}${String(c.id).padStart(6, '0')}${'a'.repeat(24)}`, subject: SUBJECTS[(c.id + i) % SUBJECTS.length], body, first, last: addDays(first, between(rand, 1, 100)), segs });
  }
  tpls.sort((a, b) => b.segs.reduce((x, s) => x + s.sends, 0) - a.segs.reduce((x, s) => x + s.sends, 0) || a.first.localeCompare(b.first));
  // 文面を載せていないスカウト（同じ文面 3 通未満）: 職種ごとに少しだけ足す
  const other = new Map<string, [number, number]>();
  for (const occ of OCCS) if (rand() < 0.5) other.set(occ, [between(rand, 1, 4), 0]);
  return { tpls, other };
}

const sum = (xs: MockSeg[], f: (s: MockSeg) => number): number => xs.reduce((a, s) => a + f(s), 0);

export function mockScoutTextTemplates(id: string, limit: number, today = todayJst()): Row[] {
  const g = gen(id, today);
  if (!g) return [];
  return g.tpls
    .map((t, i) => ({ template_key: t.key, rank_in_company: i + 1, subject: t.subject, body: t.body, body_chars: Array.from(t.body).length, sends: sum(t.segs, (s) => s.sends), replies: sum(t.segs, (s) => s.replies), auto_sends: sum(t.segs, (s) => s.auto), hires: sum(t.segs, (s) => s.hires), first_sent_on: t.first, last_sent_on: t.last, templates_total: g.tpls.length }))
    .filter((r) => r.rank_in_company <= limit);
}

export function mockScoutTextSegments(id: string, limit: number, today = todayJst()): Row[] {
  const g = gen(id, today);
  if (!g) return [];
  return g.tpls.slice(0, limit).flatMap((t) =>
    t.segs.map((s) => ({
      template_key: t.key,
      occ_l: s.occ,
      sends: s.sends,
      replies: s.replies,
      auto_sends: s.auto,
      hires: s.hires,
      age_n: s.sends,
      age_p25: 29,
      age_p50: 34,
      age_p75: 41,
      occ_mid_json: topJson(OCC_MID[s.occ] ?? ['(未入力)'], s.sends),
      nationality_json: topJson(['日本', 'ベトナム', '中国'], s.sends),
      residence_json: topJson(['日本 東京都', '日本 神奈川県', '日本 大阪府'], s.sends),
      japanese_json: topJson(['ネイティヴ', 'ビジネス会話', '日常会話'], s.sends),
      english_json: topJson(['ビジネス会話', '流暢', '日常会話'], s.sends),
    })),
  );
}

export function mockScoutTextCompanyOcc(id: string, today = todayJst()): Row[] {
  const g = gen(id, today);
  if (!g) return [];
  const by = new Map<string, { sends: number; replies: number; withText: number }>();
  for (const t of g.tpls)
    for (const s of t.segs) {
      const o = by.get(s.occ) ?? { sends: 0, replies: 0, withText: 0 };
      o.sends += s.sends;
      o.replies += s.replies;
      o.withText += s.sends;
      by.set(s.occ, o);
    }
  for (const [occ, [sends, replies]] of g.other) {
    const o = by.get(occ) ?? { sends: 0, replies: 0, withText: 0 };
    o.sends += sends;
    o.replies += replies;
    by.set(occ, o);
  }
  return Array.from(by, ([occ, o]) => ({ occ_l: occ, sends: o.sends, replies: o.replies, sends_with_text: o.withText, bench_median_rate: BENCH[occ]?.[0] ?? null, bench_companies: BENCH[occ]?.[1] ?? null, window_from: addDays(today, -365), window_to: addDays(today, -1), refreshed_at: `${today} 08:21` })).sort(
    (a, b) => b.sends - a.sends || a.occ_l.localeCompare(b.occ_l),
  );
}
