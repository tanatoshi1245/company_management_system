import { describe, expect, it } from 'vitest';
import { renewalDue, renewalEligibility, renewalPlan, shiftWeekend, termGroup, termMonths } from '../../src/shared/csDeck/renewal';
import { buildInsights, type DeckMonth } from '../../src/shared/csDeck/insights';
import { CsDeckInputSchema, CS_DECK_LIMITS, emptyCsDeckInput } from '../../src/shared/csDeck/schema';

/** 月次レポートの共有ロジック: 契約更新のご提案の時期（Salesforce の Flow と同じ）・候補の規則・入力の形 */
describe('契約更新のご提案（SF-20261104-01 と同じロジック）', () => {
  it('Term の寄せ方: 2.5 未満 = N0/K0、2.5 以上 9 未満 = N2/K1、9 以上 = N3/K2', () => {
    for (const t of [0, 0.1, 1, 2, 2.4]) expect(termGroup(t)).toEqual({ n: 0, k: 0 });
    for (const t of [2.5, 3, 6, 8, 8.9]) expect(termGroup(t)).toEqual({ n: 2, k: 1 });
    for (const t of [9, 10, 12, 18]) expect(termGroup(t)).toEqual({ n: 3, k: 2 });
  });

  it('契約期間の長さ（月）: 開始日〜終了日（両端を含む）', () => {
    expect(termMonths('2026-11-01', '2027-10-31')).toBe(12);
    expect(termMonths('2026-11-11', '2027-05-10')).toBe(6);
    expect(termMonths('2026-12-01', '2027-02-28')).toBe(3);
    expect(termMonths('2026-11-16', '2027-01-15')).toBe(2);
    expect(termMonths('2026-02-05', '2026-12-12')).toBe(10.3);
  });

  it('日付: 実装まとめ §4 の例と同じ（① = N か月前の月の 1 日、② = K か月前の月の 15 日。土日は月曜へ）', () => {
    // | Term 12・End 2027-10-31 | 2027-07-01 | 2027-08-16 | 契約更新：2027/08 |
    expect(renewalPlan('2026-11-01', '2027-10-31')).toMatchObject({ term: 12, n: 3, k: 2, proposalFrom: '2027-07-01', applyBy: '2027-08-16', opportunityName: '契約更新：2027/08' });
    // | Term 6・End 2027-05-10 | 2027-03-01 | 2027-04-15 | 契約更新：2027/04 |
    expect(renewalPlan('2026-11-11', '2027-05-10')).toMatchObject({ term: 6, proposalFrom: '2027-03-01', applyBy: '2027-04-15', opportunityName: '契約更新：2027/04' });
    // | Term 3・End 2027-02-28 | 2026-12-01 | 2027-01-15 | 契約更新：2027/01 |
    expect(renewalPlan('2026-12-01', '2027-02-28')).toMatchObject({ term: 3, proposalFrom: '2026-12-01', applyBy: '2027-01-15', opportunityName: '契約更新：2027/01' });
    // | Term 2・End 2027-01-15 | 2027-01-01 | 2027-01-15 | 契約更新：2027/01 |
    expect(renewalPlan('2026-11-16', '2027-01-15')).toMatchObject({ term: 2, n: 0, k: 0, proposalFrom: '2027-01-01', applyBy: '2027-01-15', opportunityName: '契約更新：2027/01' });
    expect(shiftWeekend('2027-08-15')).toBe('2027-08-16'); // 日曜 → 月曜
    expect(shiftWeekend('2027-05-01')).toBe('2027-05-03'); // 土曜 → 月曜
    expect(shiftWeekend('2027-07-01')).toBe('2027-07-01');
  });

  it('更新後の契約期間: 今の契約の翌日から、同じ長さ', () => {
    expect(renewalPlan('2026-11-01', '2027-10-31')).toMatchObject({ nextFrom: '2027-11-01', nextTo: '2028-10-31' });
    expect(renewalPlan('2026-11-11', '2027-05-10')).toMatchObject({ nextFrom: '2027-05-11', nextTo: '2027-11-10' });
    // 月末の開始でも、月をまたいで日がずれない
    expect(renewalPlan('2026-09-01', '2027-01-30')).toMatchObject({ nextFrom: '2027-01-31', nextTo: '2027-06-29' });
  });

  it('対象: 前金（広告掲載型）の Daijob / Working Abroad / RPO で、終了日がある契約だけ', () => {
    const base = { contractKind: 'ad', service: 'Daijob', from: '2026-01-01', to: '2026-12-31' };
    expect(renewalEligibility(base)).toBe('ok');
    expect(renewalEligibility({ ...base, service: 'WorkingAbroad' })).toBe('ok');
    expect(renewalEligibility({ ...base, service: 'RPO' })).toBe('ok');
    expect(renewalEligibility({ ...base, service: null })).toBe('ok');
    expect(renewalEligibility({ ...base, service: 'CF' })).toBe('service');
    expect(renewalEligibility({ ...base, service: 'Daijob Agent' })).toBe('service');
    expect(renewalEligibility({ ...base, contractKind: 'success' })).toBe('notPrepaid');
    expect(renewalEligibility({ ...base, contractKind: 'internal' })).toBe('notPrepaid');
    expect(renewalEligibility({ ...base, to: null })).toBe('noEnd');
  });

  it('ご提案の時期: ① 以降で、契約が終わるまで', () => {
    const p = renewalPlan('2026-11-01', '2027-10-31');
    expect(renewalDue(p, '2027-10-31', '2027-06-30')).toBe(false);
    expect(renewalDue(p, '2027-10-31', '2027-07-01')).toBe(true);
    expect(renewalDue(p, '2027-10-31', '2027-10-31')).toBe(true);
    expect(renewalDue(p, '2027-10-31', '2027-11-01')).toBe(false);
  });
});

describe('良かった点・改善できる点・来月の戦略の候補', () => {
  const m = (over: Partial<DeckMonth>): DeckMonth => ({ month: '2026-11', jobs: 10, newJobs: 0, views: 1000, apps: 20, sent: 100, intReply: 10, hires: 0, ...over });

  it('件数の前月比（±10% 以上）と、率の差（CV 率 0.3pt・返信率 1pt 以上）を、実績の数値だけで文にする', () => {
    const r = buildInsights({ cur: m({ views: 1300, apps: 20, intReply: 14 }), prev: m({ month: '2026-10' }), partial: false, scoutLimit: 100 });
    expect(r.good).toContain('求人の閲覧件数が前月比 +30%（1,000 → 1,300 件）に増えました');
    expect(r.good).toContain('スカウトの興味あり返信が前月比 +40%（10 → 14 件）に増えました');
    expect(r.good).toContain('スカウト枠 100 通のうち 100 通（100%）を活用しました');
    // CV 率は 2.0% → 1.5%（0.5pt 下がった）
    expect(r.improve).toContain('CV 率（応募 ÷ 閲覧）が 2.0% → 1.5% に下がりました');
    expect(r.strategy.map((s) => s.title)).toContain('応募につながる求人内容へ');
    expect(r.strategy.find((s) => s.title === '応募につながる求人内容へ')?.goal).toBe('CV 率 2.0%（前月の水準）');
  });

  it('スカウトの送信が無い月: 改善できる点と、枠にもとづく来月の動き（返信の前月比は重ねて出さない）', () => {
    const r = buildInsights({ cur: m({ sent: 0, intReply: 0 }), prev: m({ month: '2026-10' }), partial: false, scoutLimit: 50 });
    expect(r.improve).toContain('スカウトの送信がありませんでした');
    expect(r.improve.some((x) => x.includes('興味あり返信'))).toBe(false);
    expect(r.strategy[0]).toEqual({ title: 'スカウト送信の強化', action: '月 50 通の枠を週ごとに分け、毎週 13 通を目安に送信します', goal: 'スカウト送信 50 通（枠の上限）' });
  });

  it('途中の月は、件数の前月比・枠の活用を出さない（率だけ比べる）', () => {
    const r = buildInsights({ cur: m({ views: 300, apps: 12, sent: 0 }), prev: m({ month: '2026-10' }), partial: true, scoutLimit: 100 });
    expect([...r.good, ...r.improve].some((x) => x.includes('前月比'))).toBe(false);
    expect(r.improve).not.toContain('スカウトの送信がありませんでした');
    expect(r.good).toContain('CV 率（応募 ÷ 閲覧）が 2.0% → 4.0% に上がりました');
  });

  it('分母が小さいときは率を比べない。前月が無ければ前月比を出さない。候補は上限まで', () => {
    const small = buildInsights({ cur: m({ views: 50, apps: 5, sent: 10, intReply: 5 }), prev: m({ month: '2026-10', views: 60, apps: 1, sent: 10, intReply: 1 }), partial: true, scoutLimit: null });
    expect([...small.good, ...small.improve]).toEqual([]);
    const first = buildInsights({ cur: m({ hires: 2, newJobs: 3 }), prev: null, partial: false, scoutLimit: null });
    expect(first.good).toEqual(['採用が 2 件決まりました', '新しく 3 件の求人を掲載しました']);
    for (const r of [small, first]) {
      expect(r.good.length).toBeLessThanOrEqual(CS_DECK_LIMITS.points);
      expect(r.strategy.every((s) => s.title.length <= CS_DECK_LIMITS.strategyTitle && s.action.length <= CS_DECK_LIMITS.strategyAction && s.goal.length <= CS_DECK_LIMITS.strategyGoal)).toBe(true);
    }
  });
});

describe('入力の形（保存する JSON）', () => {
  it('空の入力は通る。知らない項目・上限超え・改行は通らない', () => {
    expect(CsDeckInputSchema.safeParse(emptyCsDeckInput()).success).toBe(true);
    const ok = { ...emptyCsDeckInput(), hearingDate: '2026-12-01', selection: [{ position: '営業', stage: '内定', count: 1, note: '' }], good: ['応募が増えました'], strategy: [{ title: '施策', action: '動き', goal: '' }] };
    expect(CsDeckInputSchema.safeParse(ok).success).toBe(true);
    expect(CsDeckInputSchema.safeParse({ ...ok, extra: 1 }).success).toBe(false);
    expect(CsDeckInputSchema.safeParse({ ...ok, good: ['a'.repeat(CS_DECK_LIMITS.point + 1)] }).success).toBe(false);
    expect(CsDeckInputSchema.safeParse({ ...ok, good: ['1 行目\n2 行目'] }).success).toBe(false);
    expect(CsDeckInputSchema.safeParse({ ...ok, selection: [{ position: '営業', stage: '不明', count: 1, note: '' }] }).success).toBe(false);
    expect(CsDeckInputSchema.safeParse({ ...ok, selection: [{ position: '営業', stage: '内定', count: 1.5, note: '' }] }).success).toBe(false);
    expect(CsDeckInputSchema.safeParse({ ...ok, omit: ['unknown'] }).success).toBe(false);
    expect(CsDeckInputSchema.safeParse({ ...ok, hearingDate: '12/1' }).success).toBe(false);
  });
});
