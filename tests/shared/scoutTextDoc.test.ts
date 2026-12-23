import { describe, expect, it } from 'vitest';
import { MockBqClient } from '../../src/worker/bq/mockClient';
import { loadScoutText } from '../../src/worker/services/scoutTextService';
import { belowOccupations, benchVerdict, buildScoutTextChat, ratePct, scoutTextNos } from '../../src/shared/scoutTextDoc';
import type { ScoutTextResponse, ScoutTextSegment } from '../../src/shared/schema/scoutText';

const seg = (occ: string, sends: number, replies: number, extra: Partial<ScoutTextSegment> = {}): ScoutTextSegment => ({
  occ,
  sends,
  replies,
  autoSends: 0,
  hires: 0,
  age: { n: sends, p25: 32, p50: 35, p75: 40 },
  occMid: [{ v: `${occ}（その 1）`, n: sends }],
  nationality: [{ v: '日本', n: sends }],
  residence: [
    { v: '日本 東京都', n: Math.ceil(sends / 2) },
    { v: '日本 大阪府', n: Math.floor(sends / 2) },
  ],
  japanese: [{ v: '6. ネイティヴ', n: sends }],
  english: [{ v: '4. ビジネス会話', n: sends }],
  ...extra,
});

const sample = (): ScoutTextResponse => ({
  company: { id: '9788', name: 'サンプル株式会社', industry: 'ITコンサルティング', type: '直接', contractPlan: '成果報酬（導入金なし）', contractFrom: '2026-07-11', contractTo: '2027-07-10' },
  window: { from: '2025-12-23', to: '2026-12-22', refreshedAt: '2026-12-23 08:21' },
  occupations: [
    { occ: 'IT関連', sends: 70, replies: 1, sendsWithText: 70, benchRate: 0.078, benchCompanies: 106 },
    { occ: 'アドミン系', sends: 31, replies: 3, sendsWithText: 26, benchRate: 0.067, benchCompanies: 142 },
    { occ: '営業', sends: 8, replies: 0, sendsWithText: 8, benchRate: 0.051, benchCompanies: 146 },
    { occ: '(未入力)', sends: 1, replies: 1, sendsWithText: 1, benchRate: null, benchCompanies: null },
  ],
  templates: [
    { key: '4b8ef9aa', rank: 1, subject: 'We are hiring | Business Analyst', body: 'Hi There,\n```\nbody 1\n[メールアドレス]', chars: 30, sends: 61, replies: 1, autoSends: 0, hires: 0, firstSent: '2026-07-21', lastSent: '2026-10-13', segments: [seg('IT関連', 49, 1), seg('アドミン系', 8, 0), seg('営業', 4, 0)] },
    { key: 'd65571ef', rank: 2, subject: null, body: '〇〇様\n本文 2', chars: 8, sends: 26, replies: 3, autoSends: 26, hires: 1, firstSent: '2026-08-07', lastSent: '2026-10-01', segments: [seg('アドミン系', 26, 3, { autoSends: 26, hires: 1, age: null })] },
    { key: 'aaaa0003', rank: 3, subject: '三つ目の文面', body: '本文 3', chars: 4, sends: 12, replies: 0, autoSends: 0, hires: 0, firstSent: '2026-09-01', lastSent: '2026-09-30', segments: [seg('IT関連', 12, 0)] },
  ],
  templatesTotal: 3,
});

describe('NotebookLM のチャットに貼る文面（buildScoutTextChat）', () => {
  it('依頼文 → 添削するデータ（企業の情報・職種別の実績・文面ごとの実績と本文・送り先ごとの属性）の順に 1 つにまとまる', () => {
    const doc = buildScoutTextChat(sample());
    expect(doc.startsWith('下の「添削するデータ」にある文面 1〜3 を、このノートブックのソース（文面事例集と、返信率に影響しそうな要素のまとめ）に照らして添削してください。\n')).toBe(true);
    expect(doc).toContain('書かれていないことは足さないでください');
    // 依頼文のあとにデータ
    expect(doc.indexOf('# 添削するデータ｜サンプル株式会社（ITコンサルティング）')).toBeGreaterThan(doc.indexOf('伏せ字なので、そのまま残してください'));
    expect(doc).toContain('- 対象: 2025-12-23〜2026-12-22 に送信した新規スカウト');
    expect(doc).toContain('- 企業種別: 直接採用\n');
    // 企業の全体 = 職種別の合計
    expect(doc).toContain('- 新規スカウト全体: 送信 110 通 / 興味あり返信 5 通 / 返信率 4.5%');
    // 職種別の表: 中央値より下 / 以上 / 通数不足 / 中央値なし
    expect(doc).toContain('| IT関連 | 70 | 1 | 1.4% | 7.8%（106 社） | 下回る（−6.4 pt） |');
    expect(doc).toContain('| アドミン系 | 31 | 3 | 9.7% | 6.7%（142 社） | 中央値以上（+3.0 pt） |');
    expect(doc).toContain('| 営業 | 8 | 0 | 0.0% | 5.1%（146 社） | 送信 10 通未満のため比較なし |');
    expect(doc).toContain('| (未入力) | 1 | 1 | 100.0% | – | – |');
    // 文面
    expect(doc).toContain('## 文面 1｜We are hiring | Business Analyst');
    expect(doc).toContain('- この文面の全職種での実績: 送信 61 通 / 興味あり返信 1 通 / 返信率 1.6%');
    expect(doc).toContain('- 送り先の職種の内訳: IT関連 49 通、アドミン系 8 通、営業 4 通');
    expect(doc).toContain('## 文面 2｜（件名なし）');
    expect(doc).toContain('- 送信方法: 手動 0 通、自動 26 通\n');
    // 送り先ごと: 5 通以上の職種だけ（営業 4 通は内訳の行にだけ出る）
    expect(doc).toContain('### 送り先: IT関連');
    expect(doc).toContain('- この職種での実績: 送信 49 通 / 興味あり返信 1 通 / 返信率 2.0%（職種の中央値 7.8%）');
    expect(doc).toContain('- この企業のこの職種あて全体: 送信 70 通 / 興味あり返信率 1.4%');
    expect(doc).toContain('- 受信者の国籍: 日本 100% ／ 現住所: 日本 東京都 51%、日本 大阪府 49%');
    expect(doc).toContain('- 受信者の年齢: 中央値 35 歳（32〜40 歳が中心）');
    // 語学レベルは並び順の番号を外す
    expect(doc).toContain('- 受信者の日本語レベル: ネイティヴ 100% ／ 英語レベル: ビジネス会話 100%');
    expect(doc).not.toContain('6. ネイティヴ');
    expect(doc).not.toContain('### 送り先: 営業');
    expect(doc.match(/### 送り先: アドミン系/g)).toHaveLength(2);
    // 年齢の無い送り先は年齢の行を出さない（文面 1 の 2 職種 + 文面 3 の 1 職種）
    expect(doc.match(/受信者の年齢/g)).toHaveLength(3);
    // 本文中の ``` でコードブロックが閉じない（``` は開始と終了の 3 文面 × 2 個だけ）
    expect(doc.match(/```/g)).toHaveLength(6);
    expect(doc).toContain("'''");
    expect(doc.endsWith('\n')).toBe(true);
  });

  it('添削に使わない情報は書かない（作成日・作成元・文面 ID・契約の情報・掲載数の内訳・本文の字数）', () => {
    const d = sample();
    const doc = buildScoutTextChat(d);
    expect(doc).not.toMatch(/作成日|契約企業マネジメントシステム|文面ID|契約プラン|契約期間|成果報酬|うち文面を載せている|本文 \d+ 字/);
    expect(doc).not.toMatch(/\d{4}-\d{2}-\d{2} \d{2}:\d{2}/);
    for (const t of d.templates) expect(doc).not.toContain(t.key);
    expect(doc).not.toContain(d.company.contractFrom!);
  });

  it('選んだ文面だけを載せ、番号は一覧の番号のまま（振り直さない）。依頼文にも同じ番号が出る', () => {
    const only3 = buildScoutTextChat(sample(), { keys: ['aaaa0003'] });
    expect(only3.startsWith('下の「添削するデータ」にある文面 3 を、')).toBe(true);
    expect(only3).toContain('## 文面 3｜三つ目の文面');
    expect(only3).not.toMatch(/## 文面 [12]｜/);
    // 選ぶ順番に関係なく、番号の順
    const one3 = buildScoutTextChat(sample(), { keys: ['aaaa0003', '4b8ef9aa'] });
    expect(one3.startsWith('下の「添削するデータ」にある文面 1、3 を、')).toBe(true);
    expect(one3.indexOf('## 文面 1｜')).toBeLessThan(one3.indexOf('## 文面 3｜'));
    expect(one3).not.toContain('## 文面 2｜');
    expect(buildScoutTextChat(sample(), { keys: ['d65571ef', 'aaaa0003'] }).startsWith('下の「添削するデータ」にある文面 2、3 を、')).toBe(true);
    // 1 つも選んでいなければ空（添削するものが無い）
    expect(buildScoutTextChat(sample(), { keys: [] })).toBe('');
    expect(buildScoutTextChat(sample(), { keys: ['nokey'] })).toBe('');
  });

  it('番号の並び: 3 つ以上続く番号は「〜」でまとめ、飛んだ番号は並べる', () => {
    expect(scoutTextNos([3])).toBe('3');
    expect(scoutTextNos([3, 1])).toBe('1、3');
    expect(scoutTextNos([1, 2])).toBe('1、2');
    expect(scoutTextNos([1, 2, 3, 4, 5])).toBe('1〜5');
    expect(scoutTextNos([1, 2, 3, 5, 8, 9, 10, 12])).toBe('1〜3、5、8〜10、12');
    expect(scoutTextNos([2, 2, 4])).toBe('2、4');
    expect(scoutTextNos([])).toBe('');
  });

  it('中央値との比較: 10 通以上のときだけ判定する。中央値が無い職種は判定しない', () => {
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

  it('モックの応答からも作れる（Worker と同じ組み立て）', async () => {
    const res = await loadScoutText(new MockBqClient(), '1001');
    expect(res).not.toBeNull();
    const doc = buildScoutTextChat(res!);
    for (const t of res!.templates) expect(doc).toContain(`## 文面 ${t.rank}｜`);
    expect(doc).not.toMatch(/undefined|NaN|null/);
    expect(await loadScoutText(new MockBqClient(), '99999999')).toBeNull();
  });
});
