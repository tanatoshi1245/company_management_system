import { describe, expect, it } from 'vitest';
import { MockBqClient } from '../../src/worker/bq/mockClient';
import { loadScoutText } from '../../src/worker/services/scoutTextService';
import {
  DOC_MIX_MAX_TOP_SHARE,
  DOC_MIX_MIN_BENCH_SHARE,
  DOC_MODE_JA,
  DOC_NO_SUBJECT_JA,
  DOC_OCC_MIX_JA,
  DOC_REQUEST_LINE,
  DOC_SMALL_FIX_MIN_SENDS,
  DOC_SPLIT,
  DOC_SPLIT_LANG_MIN_SEP,
  SCOUT_TEXT_CHAT_TARGET_CHARS,
  belowOccupations,
  benchVerdict,
  bodyLengthLabel,
  buildScoutTextChat,
  enWordCount,
  planLine,
  ratePct,
  rewritePlan,
  scoutTextChars,
  splitScoutTextChat,
  subjectLengthLabel,
  tidyBody,
  topOccupation,
} from '../../src/shared/scoutTextDoc';
import type { ScoutTextOcc, ScoutTextResponse, ScoutTextSegment, ScoutTextTemplate } from '../../src/shared/schema/scoutText';

const seg = (occ: string, sends: number, replies: number): ScoutTextSegment => ({ occ, sends, replies });
const sum = (segments: ScoutTextSegment[]) => ({ sends: segments.reduce((a, s) => a + s.sends, 0), replies: segments.reduce((a, s) => a + s.replies, 0), segments });
/** segments = 期間の数字、year = 直近 1 年の数字（省いたら期間と同じ） */
const tpl = (key: string, rank: number, subject: string | null, body: string, segments: ScoutTextSegment[], year: ScoutTextSegment[] = segments): ScoutTextTemplate => ({ key, rank, subject, body, ...sum(segments), year: sum(year) });

/** 文面はすべて、このテストのために作ったもの（実際の企業の文面は使わない） */
const EN_BODY = 'Hi there,\n\nWe need a kite planner who can map the wind for our small crew.\nShould the wind suit you, a short note back is welcome.\n\n[メールアドレス]';
const JA_BODY = '〇〇様\n\nはじめまして。サンプル株式会社の採用担当です。\nご経歴を拝見し、ぜひ一度お話ししたくご連絡しました。';

const OCCS: ScoutTextOcc[] = [
  { occ: 'IT関連', benchRate: 0.078 },
  { occ: 'アドミン系', benchRate: 0.067 },
  { occ: '営業', benchRate: 0.051 },
  { occ: '(未入力)', benchRate: null },
];

const sample = (): ScoutTextResponse => ({
  company: { id: '9788', industry: 'ITコンサルティング' },
  window: { from: '2025-12-25', to: '2026-12-24', refreshedAt: '2026-12-25 08:21' },
  period: { from: '2026-10-01', to: '2026-11-30' },
  account: null,
  occupations: OCCS.map((o) => ({ ...o })),
  templates: [
    tpl('4b8ef9aa', 1, 'We are hiring | Business Analyst', EN_BODY, [seg('IT関連', 49, 1), seg('アドミン系', 8, 0), seg('営業', 4, 0)]),
    tpl('d65571ef', 2, null, JA_BODY, [seg('アドミン系', 14, 2), seg('(未入力)', 12, 1)]),
    tpl('aaaa0003', 3, '三つ目の  文面\nです', '本文 3 です。', [seg('(未入力)', 9, 0), seg('不明', 3, 0)]),
  ],
  templatesTotal: 3,
});
/** 直近 1 年の内訳だけを渡して判定する */
const plan = (year: ScoutTextSegment[], occs: ScoutTextOcc[] = OCCS) => rewritePlan({ year: sum(year) }, occs);

describe('NotebookLM のチャットに貼る文面（buildScoutTextChat。取り決め v1.1）', () => {
  it('形: 依頼 1 行 + 情報 6 行（業界・主な送り先の職種・言語・件名の長さ・本文の長さ・直し方）+ 件名 + 本文（本文はいちばん最後）。それ以外は書かない', () => {
    expect(DOC_REQUEST_LINE).toBe('このスカウト文面を、ノートブックのルールに沿って添削・書き直してください。');
    expect(buildScoutTextChat(sample(), { key: '4b8ef9aa' })).toBe(
      [
        'このスカウト文面を、ノートブックのルールに沿って添削・書き直してください。',
        '',
        '- 送信元の業界: ITコンサルティング',
        '- 主な送り先の職種: IT関連',
        '- 元の文面の言語: 英語',
        '- 元の件名の長さ: 32 字',
        '- 元の本文の長さ: 27 語',
        '- 直し方: 組み直す（直近 1 年: IT関連あて 送信 49 通・興味あり返信率 2.0%、この職種の中央値 7.8%）',
        '',
        '件名: We are hiring | Business Analyst',
        '',
        '本文:',
        EN_BODY,
        '',
      ].join('\n'),
    );
  });

  it('載せる文面は 1 つだけ。ほかの文面の件名・本文は入らない。無い ID なら空（添削するものが無い）', () => {
    const d = sample();
    const doc = buildScoutTextChat(d, { key: 'd65571ef' });
    expect(doc).toContain(JA_BODY);
    expect(doc).not.toContain('Business Analyst');
    expect(doc).not.toContain('本文 3');
    expect(doc.match(/^件名: /gm)).toHaveLength(1);
    expect(doc.match(/^本文:$/gm)).toHaveLength(1);
    expect(buildScoutTextChat(d, { key: 'nokey' })).toBe('');
    expect(buildScoutTextChat(d, { key: '' })).toBe('');
    expect(splitScoutTextChat(d, { key: 'nokey' })).toBeNull();
  });

  it('指示・ルール・データの説明・企業種別・職種別の表・受信者の属性・文面 ID・期間は書かない（NotebookLM の側に置く / どのルールも使わない）', () => {
    const d = sample();
    for (const t of d.templates) {
      const doc = buildScoutTextChat(d, { key: t.key });
      const head = doc.slice(0, doc.indexOf('\n本文:\n'));
      // 本文より前は 10 行（依頼・空行・情報 6 行・空行・件名）+ 空行
      expect(head.split('\n')).toHaveLength(11);
      expect(head.match(/^- /gm)).toHaveLength(6);
      // 情報の行の並び（NotebookLM 側のカスタム指示が、この見出しで読む）
      expect(head.match(/^- [^:]+(?=: )/gm)).toEqual(['- 送信元の業界', '- 主な送り先の職種', '- 元の文面の言語', '- 元の件名の長さ', '- 元の本文の長さ', '- 直し方']);
      expect(doc).not.toMatch(/添削するデータ|企業の情報|企業種別|直接採用|職種別の実績|受信者の|送り先:|送信方法|採用:|弱い点|書き直し案|伏せ字|ソース|参考値/);
      expect(doc).not.toMatch(/\|.*\|.*\|/);
      expect(doc).not.toContain('```');
      expect(doc).not.toContain(t.key);
      expect(doc).not.toMatch(/\d{4}-\d{2}-\d{2}/);
      expect(doc).not.toMatch(/undefined|NaN|null/);
      expect(doc.endsWith('\n')).toBe(true);
    }
  });

  it('主な送り先の職種は 1 つだけ: 直近 1 年の送信がいちばん多い職種。職種が未入力 / 不明の受信者は数えない', () => {
    expect(topOccupation([seg('営業', 70, 0), seg('IT関連', 30, 0)])?.occ).toBe('営業');
    // 応答の並びに頼らない。同数は職種名の順
    expect(topOccupation([seg('IT関連', 30, 0), seg('営業', 70, 0)])?.occ).toBe('営業');
    expect(topOccupation([seg('営業', 5, 0), seg('IT関連', 5, 0)])?.occ).toBe('IT関連');
    // 未入力 / 不明がいちばん多くても、分かる職種を書く
    expect(topOccupation([seg('(未入力)', 60, 0), seg('営業', 25, 0), seg('IT関連', 15, 0)])?.occ).toBe('営業');
    expect(topOccupation([seg('(未入力)', 9, 0), seg('不明', 3, 0)])).toBeNull();
    expect(topOccupation([seg('営業', 0, 0)])).toBeNull();
    const d = sample();
    // 2 つ目に多い職種は、割合が大きくても書かない
    d.templates[0].year = sum([seg('営業', 50, 1), seg('IT関連', 50, 9)]);
    expect(buildScoutTextChat(d, { key: '4b8ef9aa' })).toContain('- 主な送り先の職種: IT関連\n');
    expect(buildScoutTextChat(d, { key: 'd65571ef' })).toContain('- 主な送り先の職種: アドミン系\n');
    expect(buildScoutTextChat(d, { key: 'aaaa0003' })).toContain('- 主な送り先の職種: 不明\n');
  });

  it('主な送り先の職種・直し方は、直近 1 年の数字（year）で決める。選んでいる期間の数字（sends / segments）では変わらない', () => {
    const d = sample();
    // 期間では アドミン系 14 通だけ、直近 1 年では 営業 がいちばん多い（40 通・10.0%。中央値 5.1%）
    d.templates[1] = tpl('d65571ef', 2, null, JA_BODY, [seg('アドミン系', 14, 2)], [seg('営業', 40, 4), seg('アドミン系', 14, 2)]);
    const doc = buildScoutTextChat(d, { key: 'd65571ef' });
    expect(doc).toContain('- 主な送り先の職種: 営業\n');
    expect(doc).toContain('- 直し方: 小さく直す（直近 1 年: 営業あて 送信 40 通・興味あり返信率 10.0%、この職種の中央値 5.1%）\n');
    // 期間の数字を変えても同じ
    d.templates[1].sends = 1;
    d.templates[1].replies = 0;
    d.templates[1].segments = [seg('IT関連', 1, 0)];
    expect(buildScoutTextChat(d, { key: 'd65571ef' })).toBe(doc);
  });

  it('直し方（主な職種がある文面）: 主な職種あて 30 通以上 かつ 返信率がその職種の中央値以上 = 小さく直す。それ以外 = 組み直す', () => {
    expect(DOC_SMALL_FIX_MIN_SENDS).toBe(30);
    expect(DOC_MODE_JA).toEqual({ small: '小さく直す', rebuild: '組み直す' });
    // ちょうど 30 通・中央値より上
    expect(plan([seg('営業', 30, 3)])).toEqual({ kind: 'focus', occ: '営業', mode: 'small', basis: 'occ', sends: 30, replies: 3, bench: 0.051, occSends: null, reason: null });
    // 中央値より下
    expect(plan([seg('営業', 100, 5)])).toMatchObject({ mode: 'rebuild', reason: null });
    // 29 通は、返信率が高くても組み直す（理由を書く）
    const few = plan([seg('営業', 29, 10)]);
    expect(few).toMatchObject({ kind: 'focus', mode: 'rebuild', reason: 'fewSends' });
    expect(planLine(few)).toBe('- 直し方: 組み直す（直近 1 年: 営業あて 送信 29 通・興味あり返信率 34.5%、この職種の中央値 5.1%。送信 30 通未満のため、実績では判定しない）');
    // 主な職種あてが 30 通以上なら、判定に使うのは主な職種あての数字だけ（ほかの職種あての返信率が高くても変わらない）
    expect(plan([seg('営業', 30, 1), seg('IT関連', 20, 15)])).toMatchObject({ occ: '営業', basis: 'occ', sends: 30, replies: 1, mode: 'rebuild', reason: null });
    // 中央値の無い職種（企業の職種の一覧に無い / 中央値が null）
    const nb = plan([seg('クリエイティブ', 1234, 100)]);
    expect(nb).toMatchObject({ kind: 'focus', mode: 'rebuild', bench: null, reason: 'noBench' });
    expect(planLine(nb)).toBe('- 直し方: 組み直す（直近 1 年: クリエイティブあて 送信 1,234 通・興味あり返信率 8.1%、この職種の中央値なし。比べる中央値が無いため、実績では判定しない）');
    // 率は、書く値（0.1% 単位）どうしで比べる: 5.1% と書く返信率は、中央値 5.1% 以上
    expect(plan([seg('営業', 1000, 51)], [{ occ: '営業', benchRate: 0.05104 }])).toMatchObject({ mode: 'small' });
    expect(plan([seg('営業', 1000, 50)], [{ occ: '営業', benchRate: 0.05104 }])).toMatchObject({ mode: 'rebuild' });
  });

  it('v1.1: 主な職種あてが 30 通未満でも、文面の全体で 30 通以上なら、全体の数字 × 送り先の職種の構成でならした中央値で判定する（職種の行は主な職種のまま）', () => {
    // 営業 28・IT関連 26・アドミン系 22・(未入力) 10 = 86 通。営業 = 32.6%（30% 以上 = 主な職種がある）で、営業あては 30 通未満
    const year = [seg('営業', 28, 5), seg('IT関連', 26, 3), seg('アドミン系', 22, 2), seg('(未入力)', 10, 1)];
    const p = plan(year);
    // ならした中央値 = (28×5.1% + 26×7.8% + 22×6.7%) / 76 = 6.5%。全体の返信率 11 / 86 = 12.8%
    expect(p).toMatchObject({ kind: 'focus', occ: '営業', basis: 'whole', mode: 'small', sends: 86, replies: 11, occSends: 28, reason: null });
    expect(p.bench).toBeCloseTo((28 * 0.051 + 26 * 0.078 + 22 * 0.067) / 76, 10);
    expect(planLine(p)).toBe('- 直し方: 小さく直す（直近 1 年: 営業あては 送信 28 通と少ないため、全体で 送信 86 通・興味あり返信率 12.8%、送り先の職種の構成でならした中央値 6.5% と比べた）');
    const d = sample();
    d.templates[0].year = sum(year);
    const doc = buildScoutTextChat(d, { key: '4b8ef9aa' });
    // 職種の行は、主な職種のまま（「特定の職種に偏らない」にしない）
    expect(doc).toContain('- 主な送り先の職種: 営業\n');
    expect(doc).toContain(`${planLine(p)}\n`);
    // 全体の返信率が、ならした中央値を下回れば組み直す（同じ形）
    const low = plan([seg('営業', 28, 1), seg('IT関連', 26, 1), seg('アドミン系', 22, 1), seg('(未入力)', 10, 0)]);
    expect(low).toMatchObject({ kind: 'focus', basis: 'whole', mode: 'rebuild', reason: null });
    expect(planLine(low)).toBe('- 直し方: 組み直す（直近 1 年: 営業あては 送信 28 通と少ないため、全体で 送信 86 通・興味あり返信率 3.5%、送り先の職種の構成でならした中央値 6.5% と比べた）');
    // 境目: 主な職種あて 29 通 + ほか 1 通 = 全体 30 通 → 全体で判定する。主な職種あて 29 通だけ（全体 29 通）→ 従来どおり判定しない
    expect(plan([seg('営業', 29, 10), seg('IT関連', 1, 0)])).toMatchObject({ kind: 'focus', basis: 'whole', sends: 30, occSends: 29, mode: 'small', reason: null });
    expect(plan([seg('営業', 29, 10)])).toMatchObject({ kind: 'focus', basis: 'occ', sends: 29, occSends: null, mode: 'rebuild', reason: 'fewSends' });
    // 主な職種あてが 30 通ちょうどなら、全体の数字には切り替えない
    expect(plan([seg('営業', 30, 1), seg('IT関連', 29, 20)])).toMatchObject({ basis: 'occ', sends: 30, mode: 'rebuild' });
    // 全体の数字に切り替えたが、中央値のある職種あてが送信の半分に届かない → 判定しない（理由を書く）
    const thin = plan([seg('クリエイティブ', 25, 5), seg('営業', 10, 2), seg('(未入力)', 25, 3)]);
    expect(thin).toMatchObject({ kind: 'focus', occ: 'クリエイティブ', basis: 'whole', mode: 'rebuild', bench: null, occSends: 25, reason: 'fewKnown' });
    expect(planLine(thin)).toBe('- 直し方: 組み直す（直近 1 年: クリエイティブあては 送信 25 通と少ないため、全体で 送信 60 通・興味あり返信率 16.7%、比べる中央値なし。職種の分かる送り先が少ないため、実績では判定しない）');
  });

  it('特定の職種に偏らない文面（いちばん多い職種が送信の 30% 未満）: 文面全体の数字と、送り先の職種の構成でならした中央値で判定する', () => {
    expect(DOC_MIX_MAX_TOP_SHARE).toBe(0.3);
    expect(DOC_MIX_MIN_BENCH_SHARE).toBe(0.5);
    expect(DOC_OCC_MIX_JA).toBe('特定の職種に偏らない');
    // ちょうど 30% は「主な職種がある」、29% は「偏らない」（分母は職種の分からない受信者も含む）
    expect(plan([seg('営業', 30, 0), seg('IT関連', 25, 0), seg('アドミン系', 25, 0), seg('(未入力)', 20, 0)])).toMatchObject({ kind: 'focus', occ: '営業' });
    const year = [seg('営業', 29, 4), seg('IT関連', 26, 2), seg('アドミン系', 25, 1), seg('(未入力)', 20, 1)];
    const p = plan(year);
    // ならした中央値 = (29×5.1% + 26×7.8% + 25×6.7%) / 80 = 6.5%（中央値の無い (未入力) は外す）。全体の返信率 8 / 100 = 8.0%
    expect(p).toMatchObject({ kind: 'mix', occ: null, basis: 'whole', mode: 'small', sends: 100, replies: 8, occSends: null, reason: null });
    expect(p.bench).toBeCloseTo((29 * 0.051 + 26 * 0.078 + 25 * 0.067) / 80, 10);
    expect(planLine(p)).toBe('- 直し方: 小さく直す（直近 1 年: 全体で 送信 100 通・興味あり返信率 8.0%、送り先の職種の構成でならした中央値 6.5%）');
    const d = sample();
    d.templates[0].year = sum(year);
    const doc = buildScoutTextChat(d, { key: '4b8ef9aa' });
    expect(doc).toContain('- 主な送り先の職種: 特定の職種に偏らない\n');
    // ならした中央値を下回る
    expect(plan([seg('営業', 29, 1), seg('IT関連', 26, 1), seg('アドミン系', 25, 1), seg('(未入力)', 20, 1)])).toMatchObject({ kind: 'mix', mode: 'rebuild', reason: null });
    // 全体で 30 通未満
    const few = plan([seg('営業', 5, 1), seg('IT関連', 5, 1), seg('アドミン系', 5, 1), seg('(未入力)', 5, 0)]);
    expect(few).toMatchObject({ kind: 'mix', mode: 'rebuild', reason: 'fewSends' });
    expect(planLine(few)).toBe('- 直し方: 組み直す（直近 1 年: 全体で 送信 20 通・興味あり返信率 15.0%、送り先の職種の構成でならした中央値 6.5%。送信 30 通未満のため、実績では判定しない）');
    // 中央値のある職種あてが送信の半分に届かない → 判定しない
    const thin = plan([seg('営業', 20, 5), seg('(未入力)', 50, 5), seg('クリエイティブ', 25, 5), seg('不明', 5, 0)]);
    expect(thin).toMatchObject({ kind: 'mix', mode: 'rebuild', bench: null, reason: 'fewKnown' });
    expect(planLine(thin)).toBe('- 直し方: 組み直す（直近 1 年: 全体で 送信 100 通・興味あり返信率 15.0%、比べる中央値なし。職種の分かる送り先が少ないため、実績では判定しない）');
  });

  it('「直し方」の行は、どの形でも「- 直し方: 小さく直す（」か「- 直し方: 組み直す（」で始まり、「）」で終わる（NotebookLM 側は最初の語に従う。かっこの中は読むだけ）', () => {
    const cases: ScoutTextSegment[][] = [
      [seg('営業', 30, 3)], // 主な職種あてで判定・小さく直す
      [seg('営業', 100, 5)], // 主な職種あてで判定・組み直す
      [seg('営業', 29, 10)], // 30 通未満
      [seg('クリエイティブ', 1234, 100)], // 中央値なし
      [seg('営業', 28, 5), seg('IT関連', 26, 3), seg('アドミン系', 22, 2), seg('(未入力)', 10, 1)], // 全体に切り替え・小さく直す
      [seg('営業', 28, 1), seg('IT関連', 26, 1), seg('アドミン系', 22, 1), seg('(未入力)', 10, 0)], // 全体に切り替え・組み直す
      [seg('クリエイティブ', 25, 5), seg('営業', 10, 2), seg('(未入力)', 25, 3)], // 全体に切り替え・職種の分かる送り先が少ない
      [seg('営業', 29, 4), seg('IT関連', 26, 2), seg('アドミン系', 25, 1), seg('(未入力)', 20, 1)], // 偏らない・小さく直す
      [seg('営業', 29, 1), seg('IT関連', 26, 1), seg('アドミン系', 25, 1), seg('(未入力)', 20, 1)], // 偏らない・組み直す
      [seg('営業', 5, 1), seg('IT関連', 5, 1), seg('アドミン系', 5, 1), seg('(未入力)', 5, 0)], // 偏らない・30 通未満
      [seg('営業', 20, 5), seg('(未入力)', 50, 5), seg('クリエイティブ', 25, 5), seg('不明', 5, 0)], // 偏らない・職種の分かる送り先が少ない
      [seg('(未入力)', 9, 0), seg('不明', 3, 0)], // 職種が分からない
      [], // 送信なし
      [seg('クリエイティブ', 12, 1)], // 30 通未満 + その職種の中央値なし
      [seg('クリエイティブ', 5, 1), seg('コンサル', 5, 1), seg('(未入力)', 5, 0), seg('営業', 4, 0)], // 偏らない・30 通未満 + 比べる中央値なし
    ];
    const lines = cases.map((c) => planLine(plan(c)));
    for (const l of lines) {
      expect(l).toMatch(/^- 直し方: (小さく直す|組み直す)（直近 1 年: .+）$/);
      // 判定の語は 1 回だけ（かっこの中に、もう片方の語を書かない）
      expect(l.match(/小さく直す|組み直す/g)).toHaveLength(1);
      // 上限の判定・業界のグループは書かない
      expect(l).not.toMatch(/上限|以内|グループ/);
    }
    // かっこの中の形は 11 通り（判定の語を除く。下の「形の一覧」と同じ）
    const shapes = new Set(lines.map((l) => l.replace(/^- 直し方: (小さく直す|組み直す)/, '').replace(/[\d,.]+%?|–/g, 'N').replace(/（直近 N 年: [^ ]+あて(は)? /, '（直近 N 年: X あて$1 ')));
    expect([...shapes].sort()).toEqual(
      [
        '（直近 N 年: X あて 送信 N 通・興味あり返信率 N、この職種の中央値 N）',
        '（直近 N 年: X あて 送信 N 通・興味あり返信率 N、この職種の中央値 N。送信 N 通未満のため、実績では判定しない）',
        '（直近 N 年: X あて 送信 N 通・興味あり返信率 N、この職種の中央値なし。比べる中央値が無いため、実績では判定しない）',
        '（直近 N 年: X あて 送信 N 通・興味あり返信率 N、この職種の中央値なし。送信 N 通未満のため、実績では判定しない）',
        '（直近 N 年: X あては 送信 N 通と少ないため、全体で 送信 N 通・興味あり返信率 N、送り先の職種の構成でならした中央値 N と比べた）',
        '（直近 N 年: X あては 送信 N 通と少ないため、全体で 送信 N 通・興味あり返信率 N、比べる中央値なし。職種の分かる送り先が少ないため、実績では判定しない）',
        '（直近 N 年: 全体で 送信 N 通・興味あり返信率 N、送り先の職種の構成でならした中央値 N）',
        '（直近 N 年: 全体で 送信 N 通・興味あり返信率 N、送り先の職種の構成でならした中央値 N。送信 N 通未満のため、実績では判定しない）',
        '（直近 N 年: 全体で 送信 N 通・興味あり返信率 N、比べる中央値なし。職種の分かる送り先が少ないため、実績では判定しない）',
        '（直近 N 年: 全体で 送信 N 通・興味あり返信率 N、比べる中央値なし。送り先の職種が分からないため、実績では判定しない）',
        '（直近 N 年: 全体で 送信 N 通・興味あり返信率 N、比べる中央値なし。送信 N 通未満のため、実績では判定しない）',
      ].sort(),
    );
    // 貼る文面でも同じ（どの文面でも、6 行目が「直し方」）
    const d = sample();
    for (const t of d.templates) expect(buildScoutTextChat(d, { key: t.key }).split('\n')[7]).toMatch(/^- 直し方: (小さく直す|組み直す)（/);
  });

  it('送り先の職種が分からない文面は、組み直す（理由を書く）', () => {
    const p = plan([seg('(未入力)', 9, 0), seg('不明', 3, 0)]);
    expect(p).toEqual({ kind: 'unknown', occ: null, mode: 'rebuild', basis: 'whole', sends: 12, replies: 0, bench: null, occSends: null, reason: 'noOccupation' });
    expect(planLine(p)).toBe('- 直し方: 組み直す（直近 1 年: 全体で 送信 12 通・興味あり返信率 0.0%、比べる中央値なし。送り先の職種が分からないため、実績では判定しない）');
    expect(plan([])).toMatchObject({ kind: 'unknown', mode: 'rebuild', sends: 0, reason: 'noOccupation' });
    expect(planLine(plan([]))).toContain('送信 0 通・興味あり返信率 –、');
  });

  it('元の件名の長さ: 貼る文面に出す件名（1 行にして前後の空白を除いたもの）の字数。言語によらず字数。件名なしは「0 字（件名なし）」', () => {
    expect(DOC_NO_SUBJECT_JA).toBe('（件名なし）');
    expect(subjectLengthLabel('We are hiring | Business Analyst')).toBe('32 字');
    expect(subjectLengthLabel('【面接確約】あ𠮷')).toBe('8 字');
    // 前後の空白・改行は数えない。途中の空白の並びは 1 つに数える（貼る文面の「件名:」の行と同じ）
    expect(subjectLengthLabel('  三つ目の  文面\nです  ')).toBe('10 字');
    expect(subjectLengthLabel('あ'.repeat(1234))).toBe('1,234 字');
    expect(subjectLengthLabel(null)).toBe('0 字（件名なし）');
    expect(subjectLengthLabel('   ')).toBe('0 字（件名なし）');
    const d = sample();
    // 「件名:」の行に出した文字の数と同じ
    for (const t of d.templates) {
      const doc = buildScoutTextChat(d, { key: t.key });
      const shownSubject = /^件名: (.*)$/m.exec(doc)?.[1] ?? '';
      const n = shownSubject === '（件名なし）' ? 0 : Array.from(shownSubject).length;
      expect(doc).toContain(`- 元の件名の長さ: ${n} 字${n === 0 ? '（件名なし）' : ''}\n- 元の本文の長さ: `);
    }
    expect(buildScoutTextChat(d, { key: 'd65571ef' })).toContain('- 元の件名の長さ: 0 字（件名なし）\n');
    expect(buildScoutTextChat(d, { key: 'aaaa0003' })).toContain('- 元の件名の長さ: 10 字\n');
  });

  it('元の本文の長さ: 英語は語数、日本語・併記・その他は字数（空白を詰めた本文）', () => {
    expect(bodyLengthLabel('en', EN_BODY)).toBe('27 語');
    expect(bodyLengthLabel('ja', JA_BODY)).toBe(`${Array.from(JA_BODY).length} 字`);
    expect(bodyLengthLabel('mixed', 'あ𠮷a\nb')).toBe('5 字');
    expect(bodyLengthLabel('other', '你好')).toBe('2 字');
    expect(bodyLengthLabel('ja', 'あ'.repeat(1234))).toBe('1,234 字');
    const d = sample();
    expect(buildScoutTextChat(d, { key: 'd65571ef' })).toContain(`- 元の本文の長さ: ${Array.from(JA_BODY).length} 字\n`);
    // 字数は、空白を詰めた後（= 貼る本文）で数える
    d.templates[1].body = `\n\n${JA_BODY}   \n\n\n\n`;
    expect(buildScoutTextChat(d, { key: 'd65571ef' })).toContain(`- 元の本文の長さ: ${Array.from(JA_BODY).length} 字\n`);
  });

  it('英語の語数は、NotebookLM 側のルールの根拠を集計したスクリプト（textfeat.py の en_words）と同じ数え方', () => {
    // 期待値は、同じ文字列を en_words に渡した結果（2026-12-25 に実行。テスト用の表の全 4,737 文面でも差 0）
    const cases: [string, number][] = [
      ["Hi there, we're hiring a full-time engineer.", 7],
      // URL は数えない
      ['Visit https://example.com/jobs or www.example.com now', 3],
      // 伏せ字は数えない（[会員ID] の ID も）
      ['[メールアドレス] [電話番号] [会員ID] Call us', 2],
      // 数字で切れる（B2B = B と B）
      ['3 kites of string in B2B SaaS', 7],
      // 全角の英字・日本語は数えない
      ['ＡＢＣ 日本語 English 混在', 1],
      // ’ と - は語の中。単独の - は数えない
      ['We don’t require Japanese - really.', 5],
      ['', 0],
      [EN_BODY, 27],
    ];
    for (const [text, n] of cases) expect(enWordCount(text), text).toBe(n);
  });

  it('業界・言語・件名: 業界は値のまま（無ければ 不明）、言語は本文から判定、件名は 1 行に（無ければ（件名なし））', () => {
    const d = sample();
    const ja = buildScoutTextChat(d, { key: 'd65571ef' });
    expect(ja).toContain('- 元の文面の言語: 日本語\n');
    expect(ja).toContain('\n件名: （件名なし）\n');
    expect(buildScoutTextChat(d, { key: 'aaaa0003' })).toContain('\n件名: 三つ目の 文面 です\n');
    d.templates[1].body = `${JA_BODY}\n\n${EN_BODY}`;
    const mixed = buildScoutTextChat(d, { key: 'd65571ef' });
    expect(mixed).toContain('- 元の文面の言語: 日本語と英語の併記\n');
    // 併記は字数
    expect(mixed).toContain(`- 元の本文の長さ: ${Array.from(`${JA_BODY}\n\n${EN_BODY}`).length} 字\n`);
    d.company.industry = '金融・保険（銀行）';
    expect(buildScoutTextChat(d, { key: '4b8ef9aa' })).toContain('- 送信元の業界: 金融・保険（銀行）\n');
    for (const industry of [null, '', '  ']) {
      d.company.industry = industry;
      expect(buildScoutTextChat(d, { key: '4b8ef9aa' })).toContain('- 送信元の業界: 不明\n');
    }
  });

  it('本文は切らない。空白だけを詰める（行末の空白・続く空行・前後の空行）。文字は変えない', () => {
    expect(tidyBody('一行目  \r\n二行目\u3000\r\n\r\n\r\n\r\n三行目\t\n\n')).toBe('一行目\n二行目\n\n三行目');
    expect(tidyBody('\n\n  字下げは残す\n■ 見出し ■\n')).toBe('  字下げは残す\n■ 見出し ■');
    const d = sample();
    const long = Array.from({ length: 120 }, (_, i) => `これは ${i + 1} 行目の文です。長い本文でも、途中で切らずにすべて載せます。`).join('\n');
    d.templates[0].body = long;
    const doc = buildScoutTextChat(d, { key: '4b8ef9aa' });
    expect(doc.endsWith(`本文:\n${long}\n`)).toBe(true);
    expect(scoutTextChars(doc)).toBeGreaterThan(SCOUT_TEXT_CHAT_TARGET_CHARS);
  });

  it('文字数の目安は 2,000 字。本文のほかに付くのは 450 字未満（改修前は約 3,000 字）', () => {
    expect(SCOUT_TEXT_CHAT_TARGET_CHARS).toBe(2000);
    expect(scoutTextChars('あ𠮷a\n')).toBe(4);
    const d = sample();
    // いちばん長くなる組み合わせ: 長い業界名・長い職種名・併記・理由つきの直し方・長い件名
    d.company.industry = 'ファッション・アパレル・アクセサリー関連';
    d.occupations.push({ occ: '教育/トレーニング/語学系', benchRate: 0.063 });
    const t = tpl('long0001', 1, '件'.repeat(100), `${JA_BODY}\n\n${EN_BODY}`, [seg('教育/トレーニング/語学系', 15, 1), seg('サービス・リテール系', 14, 0)]);
    d.templates = [t];
    const doc = buildScoutTextChat(d, { key: t.key });
    expect(doc).toContain('- 直し方: 組み直す（直近 1 年: 教育/トレーニング/語学系あて 送信 15 通・興味あり返信率 6.7%、この職種の中央値 6.3%。送信 30 通未満のため、実績では判定しない）\n');
    expect(scoutTextChars(doc) - scoutTextChars(tidyBody(t.body))).toBeLessThan(450);
  });

  it('中央値との比較（一覧の「中央値を下回る職種」）: 10 通以上のときだけ判定する。中央値が無い職種は判定しない', () => {
    const d = sample();
    expect(benchVerdict(70, 1, d.occupations[0])).toBe('below');
    expect(benchVerdict(31, 3, d.occupations[1])).toBe('aboveOrEqual');
    expect(benchVerdict(8, 0, d.occupations[2])).toBeNull();
    expect(benchVerdict(50, 0, d.occupations[3])).toBeNull();
    expect(benchVerdict(50, 0, undefined)).toBeNull();
    // 文面 1 は IT関連（49 通・2.0% < 7.8%）だけが下回る。アドミン系 8 通・営業 4 通は通数不足
    expect(belowOccupations(d.templates[0], d.occupations)).toEqual(['IT関連']);
    expect(belowOccupations(d.templates[1], d.occupations)).toEqual([]);
    expect(ratePct(1, 0)).toBe('–');
    expect(ratePct(1, 8)).toBe('12.5%');
  });

  it('モックの応答からも作れる（Worker と同じ組み立て）。どの文面も目安の文字数に収まる', async () => {
    const res = await loadScoutText(new MockBqClient(), '1001');
    expect(res).not.toBeNull();
    expect(res!.templates.length).toBeGreaterThan(0);
    for (const t of res!.templates) {
      const doc = buildScoutTextChat(res!, { key: t.key });
      expect(doc.startsWith('このスカウト文面を、ノートブックのルールに沿って添削・書き直してください。\n\n- 送信元の業界: ')).toBe(true);
      expect(doc).toMatch(/\n- 直し方: (小さく直す|組み直す)（直近 1 年: /);
      expect(doc).toContain(`\n本文:\n${tidyBody(t.body)}\n`);
      expect(doc).not.toMatch(/undefined|NaN|null/);
      expect(scoutTextChars(doc)).toBeLessThanOrEqual(SCOUT_TEXT_CHAT_TARGET_CHARS);
    }
    expect(await loadScoutText(new MockBqClient(), '99999999')).toBeNull();
  });
});

describe('2 回に分けて貼る（splitScoutTextChat。目安の文字数を超えたとき）', () => {
  /** 段落 n 個（1 段落 = 3 行・約 150 字）の本文 */
  const paras = (n: number, len = 48): string => Array.from({ length: n }, (_, i) => [1, 2, 3].map((j) => `第${i + 1}段落の${j}行目です。${'あ'.repeat(len - 12)}`).join('\n')).join('\n\n');
  const withBody = (body: string): ScoutTextResponse => {
    const d = sample();
    d.templates[1].body = body;
    return d;
  };
  const key = { key: 'd65571ef' };
  /** 分けた 2 つから、本文だけを取り出してつなぐ */
  const bodies = (parts: [string, string]): [string, string] => [
    parts[0].slice(parts[0].indexOf('\n本文:\n') + 5, parts[0].lastIndexOf(`\n\n${DOC_SPLIT.tail1}\n`)),
    parts[1].slice(parts[1].indexOf(`\n${DOC_SPLIT.body2}\n`) + DOC_SPLIT.body2.length + 2, parts[1].lastIndexOf(`\n\n${DOC_SPLIT.tail2}\n`)),
  ];

  it('文言（NotebookLM 側のカスタム指示が読む。変えるときは NotebookLM 側の文書と一緒に）', () => {
    expect(DOC_SPLIT).toEqual({
      head1: 'このスカウト文面を、2 回に分けて貼ります（1/2）。',
      tail1: '（1/2）続きを次に貼ります。まだ添削しないでください。',
      head2: '（2/2）前の続きです。',
      body2: '本文（続き）:',
      tail2: '以上です。ノートブックのルールに沿って添削・書き直してください。',
    });
  });

  it('形: 1 回目 = 分けて貼る旨 + 情報 6 行 + 件名 + 本文の前半 +「まだ添削しないでください」、2 回目 = 前の続き + 情報 6 行（1 回目と同じ行）+ 本文の後半 + 依頼', () => {
    const body = paras(20);
    const d = withBody(body);
    expect(scoutTextChars(buildScoutTextChat(d, key))).toBeGreaterThan(SCOUT_TEXT_CHAT_TARGET_CHARS);
    const parts = splitScoutTextChat(d, key)!;
    const whole = buildScoutTextChat(d, key);
    // 1 回目の情報の行・件名は、分けないときと同じ（1 行目だけが違う）
    const head = whole.slice(whole.indexOf('\n'), whole.indexOf('\n本文:\n') + 5);
    expect(parts[0].startsWith(`${DOC_SPLIT.head1}${head}`)).toBe(true);
    expect(parts[0].endsWith(`\n\n${DOC_SPLIT.tail1}\n`)).toBe(true);
    // 1 回目には、添削の依頼の文を書かない（まだ添削させない）
    expect(parts[0]).not.toContain(DOC_REQUEST_LINE);
    // 2 回目にも、1 回目と同じ情報の行（6 行）を書く（言語・直し方を落とさせないため）。件名は 1 回目だけ
    const info = whole.split('\n').filter((l) => l.startsWith('- '));
    expect(info).toHaveLength(6);
    expect(parts[0].split('\n').filter((l) => l.startsWith('- '))).toEqual(info);
    expect(parts[1].startsWith(`${DOC_SPLIT.head2}\n\n${info.join('\n')}\n\n${DOC_SPLIT.body2}\n`)).toBe(true);
    expect(parts[1].endsWith(`\n\n${DOC_SPLIT.tail2}\n`)).toBe(true);
    expect(parts[1]).not.toMatch(/^件名: /m);
    expect(parts[1]).not.toContain(DOC_SPLIT.head1);
    // 2 つとも目安に収まる
    expect(scoutTextChars(parts[0])).toBeLessThanOrEqual(SCOUT_TEXT_CHAT_TARGET_CHARS);
    expect(scoutTextChars(parts[1])).toBeLessThanOrEqual(SCOUT_TEXT_CHAT_TARGET_CHARS);
  });

  it('切るのは段落の境目（空行）。本文の文字は変えず、2 つをつなぐと元の本文に戻る', () => {
    const body = paras(20);
    const [a, b] = bodies(splitScoutTextChat(withBody(body), key)!);
    expect(`${a}\n\n${b}`).toBe(body);
    // 前半は段落の終わり、後半は段落の頭
    expect(a.endsWith('3行目です。' + 'あ'.repeat(36))).toBe(true);
    expect(b).toMatch(/^第\d+段落の1行目です。/);
    // まん中に近い位置（20 段落なら 10 前後。1 回目には情報の行と件名が付くので、前半が少し短い）
    const n = a.split('\n\n').length;
    expect(n).toBeGreaterThanOrEqual(8);
    expect(n).toBeLessThanOrEqual(11);
  });

  it('空行の無い本文は、行の境目で切る（行の途中では切らない）', () => {
    const lines = Array.from({ length: 60 }, (_, i) => `${i + 1} 行目です。${'い'.repeat(34)}`);
    const [a, b] = bodies(splitScoutTextChat(withBody(lines.join('\n')), key)!);
    expect(`${a}\n${b}`).toBe(lines.join('\n'));
    expect(lines).toContain(a.split('\n').at(-1));
    expect(lines).toContain(b.split('\n')[0]);
  });

  it('段落の境目では収まらないときは、収まる行の境目を選ぶ（収まるほうを優先）', () => {
    // 長い段落（1,500 字）+ 短い段落 2 つ: 段落の境目で切ると 1 回目が目安を超える
    const big = Array.from({ length: 30 }, (_, i) => `${i + 1} 行目です。${'う'.repeat(42)}`).join('\n');
    const body = `${big}\n\n${'え'.repeat(300)}\n\n${'お'.repeat(300)}`;
    const d = withBody(body);
    const parts = splitScoutTextChat(d, key)!;
    expect(Math.max(scoutTextChars(parts[0]), scoutTextChars(parts[1]))).toBeLessThanOrEqual(SCOUT_TEXT_CHAT_TARGET_CHARS);
    const [a, b] = bodies(parts);
    // 行の境目か段落の境目（どちらでも、つなぐと元の本文）
    expect([`${a}\n${b}`, `${a}\n\n${b}`]).toContain(body);
    // 行の途中では切っていない
    expect(body.split('\n')).toContain(a.split('\n').at(-1));
    expect(body.split('\n')).toContain(b.split('\n')[0]);
  });

  it('本文が特に長い文面は、2 回に分けても目安を超える（3 回以上には分けない）。長いほうがいちばん短くなる位置で切る', () => {
    const body = paras(40);
    const parts = splitScoutTextChat(withBody(body), key)!;
    const [a, b] = bodies(parts);
    expect([`${a}\n${b}`, `${a}\n\n${b}`]).toContain(body);
    expect(body.split('\n')).toContain(a.split('\n').at(-1));
    expect(body.split('\n')).toContain(b.split('\n')[0]);
    const max = Math.max(scoutTextChars(parts[0]), scoutTextChars(parts[1]));
    expect(max).toBeGreaterThan(SCOUT_TEXT_CHAT_TARGET_CHARS);
    // ほぼ半分ずつ（差は 1 行ぶんまで）
    expect(Math.abs(scoutTextChars(parts[0]) - scoutTextChars(parts[1]))).toBeLessThan(60);
  });

  it('併記の文面は、言語の境目（日本語の部分と英語の部分の間）で分ける（2 回ぶんとも目安に収まるとき）。収まらなければ、収まる位置を優先する', () => {
    expect(DOC_SPLIT_LANG_MIN_SEP).toBe(0.9);
    const jaPara = (i: number) => [1, 2, 3].map((j) => `これは日本語の第 ${i} 段落の ${j} 行目の文です。${'あ'.repeat(30)}`).join('\n');
    const enPara = (i: number) => [1, 2, 3].map((j) => `This is line ${j} of paragraph ${i} and we wrote it for the test. ${'kite '.repeat(6).trim()}`).join('\n');
    // 日本語 8 段落（約 1,300 字）+ 区切り + 英語 6 段落（約 1,800 字）: まん中は英語の部分の中だが、言語の境目で切る
    const ja = Array.from({ length: 8 }, (_, i) => jaPara(i + 1)).join('\n\n');
    const en = Array.from({ length: 6 }, (_, i) => enPara(i + 1)).join('\n\n');
    const d = withBody(`${ja}\n\n----------\n\n${en}`);
    expect(buildScoutTextChat(d, key)).toContain('- 元の文面の言語: 日本語と英語の併記\n');
    expect(scoutTextChars(buildScoutTextChat(d, key))).toBeGreaterThan(SCOUT_TEXT_CHAT_TARGET_CHARS);
    const parts = splitScoutTextChat(d, key)!;
    const [a, b] = bodies(parts);
    for (const x of parts) expect(scoutTextChars(x)).toBeLessThanOrEqual(SCOUT_TEXT_CHAT_TARGET_CHARS);
    // 前半 = 日本語の部分だけ、後半 = 英語の部分だけ（区切りの線は、段落の頭で切るので、どちらかに付く）
    expect(a.replace(/\n\n-+$/, '')).toBe(ja);
    expect(b.replace(/^-+\n\n/, '')).toBe(en);
    // 2 回ぶんとも、情報の行に「併記」と書いてある
    for (const x of parts) expect(x).toContain('- 元の文面の言語: 日本語と英語の併記\n');
    // 英語が先・日本語が後でも同じ
    const [a2, b2] = bodies(splitScoutTextChat(withBody(`${en}\n\n${ja}`), key)!);
    expect([a2, b2]).toEqual([en, ja]);
    // 言語の境目では片方が目安を超えるとき（日本語 3 段落 + 英語 9 段落）は、収まる位置（英語の部分の中の段落の境目）で切る
    const en9 = Array.from({ length: 9 }, (_, i) => enPara(i + 1)).join('\n\n');
    const ja3 = Array.from({ length: 3 }, (_, i) => jaPara(i + 1)).join('\n\n');
    const p3 = splitScoutTextChat(withBody(`${ja3}\n\n${en9}`), key)!;
    for (const x of p3) expect(scoutTextChars(x)).toBeLessThanOrEqual(SCOUT_TEXT_CHAT_TARGET_CHARS);
    const [a3, b3] = bodies(p3);
    expect(a3.startsWith(ja3)).toBe(true);
    expect(a3.length).toBeGreaterThan(ja3.length);
    expect(b3).toMatch(/^This is line 1 of paragraph \d /);
    // 行ごとに 2 つの言語が交互に出る文面には、言語の境目が無い → 段落の境目・まん中に近い位置（従来どおり）
    const mixedLines = Array.from({ length: 14 }, (_, i) => `${jaPara(i + 1).split('\n')[0]}\n${enPara(i + 1).split('\n')[0]}`).join('\n\n');
    const d4 = withBody(mixedLines);
    expect(buildScoutTextChat(d4, key)).toContain('- 元の文面の言語: 日本語と英語の併記\n');
    const [a4, b4] = bodies(splitScoutTextChat(d4, key)!);
    expect(`${a4}\n\n${b4}`).toBe(mixedLines);
    expect(Math.abs(a4.split('\n\n').length - b4.split('\n\n').length)).toBeLessThanOrEqual(3);
  });

  it('分けられない本文（1 行だけ）は null。短い本文でも、行が 2 つあれば分けられる（画面は目安を超えたときだけ使う）', () => {
    expect(splitScoutTextChat(withBody('あ'.repeat(3000)), key)).toBeNull();
    const parts = splitScoutTextChat(withBody('一行目\n\n二行目'), key)!;
    expect(bodies(parts)).toEqual(['一行目', '二行目']);
  });
});
