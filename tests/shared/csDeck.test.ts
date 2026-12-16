import { describe, expect, it } from 'vitest';
import { renewalDue, renewalEligibility, renewalPlan, shiftWeekend, termGroup, termMonths } from '../../src/shared/csDeck/renewal';
import { buildInsights, type DeckMonth } from '../../src/shared/csDeck/insights';
import { CsDeckInputSchema, CS_DECK_KINDS, CS_DECK_LIMITS, CS_DECK_SCENES, CS_DECK_TEMPLATES, emptyCsDeckInput, migrateCsDeckInput } from '../../src/shared/csDeck/schema';
import { DECK_PRESETS, TEMPLATE_NAME, kindOfContract } from '../../src/shared/csDeck/presets';
import { simulatePlan } from '../../src/shared/csDeck/simulation';
import { dMonth, dNum, dPct, dYen, dYm, dYmd } from '../../src/shared/csDeck/format';

/** 月次レポートの共有ロジック: 契約更新のご提案の時期（Salesforce の Flow と同じ）・候補の規則・入力の形（v2）・型ごとの並び・試算・書式 */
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

describe('現状・課題・今後の取り組みの候補', () => {
  const m = (over: Partial<DeckMonth>): DeckMonth => ({ month: '2026-11', jobs: 10, newJobs: 0, views: 1000, apps: 20, sent: 100, intReply: 10, hires: 0, ...over });

  it('件数の前月比（±10% 以上）と、率の差（応募率 0.3pt・返信率 1pt 以上）を、実績の数値だけで文にする', () => {
    const r = buildInsights({ cur: m({ views: 1300, apps: 20, intReply: 14 }), prev: m({ month: '2026-10' }), partial: false, scoutLimit: 100 });
    expect(r.facts).toContain('求人の閲覧件数が前月比 +30%（1,000 → 1,300 件）に増えました');
    expect(r.facts).toContain('スカウトの興味あり返信が前月比 +40%（10 → 14 件）に増えました');
    expect(r.facts).toContain('スカウト枠 100 通のうち 100 通（100%）を活用しました');
    // 応募率は 2.0% → 1.5%（0.5pt 下がった）
    expect(r.issues).toContain('応募率（応募 ÷ 閲覧）が 2.0% → 1.5% に下がりました');
    expect(r.strategy.map((s) => s.title)).toContain('応募につながる求人内容へ');
    expect(r.strategy.find((s) => s.title === '応募につながる求人内容へ')?.goal).toBe('応募率 2.0%（前月の水準）');
  });

  it('スカウトの送信が無い月: 課題と、枠にもとづく今後の動き（返信の前月比は重ねて出さない）', () => {
    const r = buildInsights({ cur: m({ sent: 0, intReply: 0 }), prev: m({ month: '2026-10' }), partial: false, scoutLimit: 50 });
    expect(r.issues).toContain('スカウトの送信がありませんでした');
    expect(r.issues.some((x) => x.includes('興味あり返信'))).toBe(false);
    expect(r.strategy[0]).toEqual({ title: 'スカウト送信の強化', action: '月 50 通の枠を週ごとに分け、毎週 13 通を目安に送信します', when: '毎週', goal: 'スカウト送信 50 通（枠の上限）' });
  });

  it('途中の月は、件数の前月比・枠の活用を出さない（率だけ比べる）', () => {
    const r = buildInsights({ cur: m({ views: 300, apps: 12, sent: 0 }), prev: m({ month: '2026-10' }), partial: true, scoutLimit: 100 });
    expect([...r.facts, ...r.issues].some((x) => x.includes('前月比'))).toBe(false);
    expect(r.issues).not.toContain('スカウトの送信がありませんでした');
    expect(r.facts).toContain('応募率（応募 ÷ 閲覧）が 2.0% → 4.0% に上がりました');
  });

  it('分母が小さいときは率を比べない。前月が無ければ前月比を出さない。候補は上限まで', () => {
    const small = buildInsights({ cur: m({ views: 50, apps: 5, sent: 10, intReply: 5 }), prev: m({ month: '2026-10', views: 60, apps: 1, sent: 10, intReply: 1 }), partial: true, scoutLimit: null });
    expect([...small.facts, ...small.issues]).toEqual([]);
    const first = buildInsights({ cur: m({ hires: 2, newJobs: 3 }), prev: null, partial: false, scoutLimit: null });
    expect(first.facts).toEqual(['採用が 2 件決まりました', '新しく 3 件の求人を掲載しました']);
    for (const r of [small, first]) {
      expect(r.facts.length).toBeLessThanOrEqual(CS_DECK_LIMITS.points);
      expect(r.strategy.every((s) => s.title.length <= CS_DECK_LIMITS.strategyTitle && s.action.length <= CS_DECK_LIMITS.strategyAction && s.when.length <= CS_DECK_LIMITS.strategyWhen && s.goal.length <= CS_DECK_LIMITS.strategyGoal)).toBe(true);
    }
  });

  it('英語のスライド用の候補: 同じ規則・同じ数値で、英語の文にする（保存できる長さに収まる）', () => {
    const args = { cur: m({ views: 1300, apps: 20, intReply: 14, sent: 30 }), prev: m({ month: '2026-10' }), partial: false, scoutLimit: 100 };
    const ja = buildInsights(args);
    const en = buildInsights({ ...args, lang: 'en' });
    expect(en.facts).toContain('Job views rose +30% month over month (1,000 → 1,300)');
    expect(en.issues).toContain('Application rate (applications ÷ views) fell from 2.0% to 1.5%');
    expect(en.issues).toContain('Only 30 of the 100 monthly scouts (30%) were sent');
    expect(en.strategy.find((s) => s.title === 'Send scouts steadily')).toEqual({ title: 'Send scouts steadily', action: 'Split the 100 monthly scouts by week and send about 25 every week', when: 'Weekly', goal: '100 scouts sent (monthly limit)' });
    // 言語が変わっても、出す候補の数は同じ
    expect([en.facts.length, en.issues.length, en.strategy.length]).toEqual([ja.facts.length, ja.issues.length, ja.strategy.length]);
    for (const r of [ja, en]) expect(CsDeckInputSchema.safeParse({ ...emptyCsDeckInput(), facts: r.facts, issues: r.issues, strategy: r.strategy }).success).toBe(true);
    for (const text of [...en.facts, ...en.issues, ...en.strategy.flatMap((s) => [s.title, s.action, s.when, s.goal])]) expect(text).not.toMatch(/[ぁ-んァ-ヶ一-龠]/);
  });

  it('すべての候補の文が、保存の上限に収まる（日本語・英語。大きな数値でも）', () => {
    const cases: Array<[DeckMonth, DeckMonth | null, boolean, number | null]> = [
      [m({ views: 1_234_567, apps: 12_345, sent: 0, intReply: 0, jobs: 0 }), m({ month: '2026-10', views: 2_345_678, apps: 98_765, sent: 5000, intReply: 900 }), false, 10_000],
      [m({ views: 2_345_678, apps: 1000, sent: 4000, intReply: 40, hires: 120, newJobs: 300 }), m({ month: '2026-10', views: 1_234_567, apps: 98_765, sent: 5000, intReply: 900 }), false, 10_000],
      [m({ sent: 0 }), null, false, null],
    ];
    for (const lang of ['ja', 'en'] as const)
      for (const [cur, prev, partial, scoutLimit] of cases) {
        const r = buildInsights({ cur, prev, partial, scoutLimit, lang });
        const parsed = CsDeckInputSchema.safeParse({ ...emptyCsDeckInput(lang), facts: r.facts, issues: r.issues, strategy: r.strategy });
        expect(parsed.success, `${lang}: ${JSON.stringify(r)}`).toBe(true);
      }
  });
});

describe('入力の形（保存する JSON。v2）', () => {
  it('空の入力は通る。知らない項目・上限超え・改行は通らない', () => {
    expect(CsDeckInputSchema.safeParse(emptyCsDeckInput()).success).toBe(true);
    expect(CsDeckInputSchema.safeParse(emptyCsDeckInput('en')).success).toBe(true);
    const ok = { ...emptyCsDeckInput(), hearingDate: '2026-12-01', selection: [{ position: '営業', stage: '内定', count: 1, note: '' }], facts: ['応募が増えました'], strategy: [{ title: '施策', action: '動き', when: '', goal: '' }] };
    expect(CsDeckInputSchema.safeParse(ok).success).toBe(true);
    expect(CsDeckInputSchema.safeParse({ ...ok, extra: 1 }).success).toBe(false);
    expect(CsDeckInputSchema.safeParse({ ...ok, facts: ['a'.repeat(CS_DECK_LIMITS.point + 1)] }).success).toBe(false);
    expect(CsDeckInputSchema.safeParse({ ...ok, issues: ['1 行目\n2 行目'] }).success).toBe(false);
    expect(CsDeckInputSchema.safeParse({ ...ok, selection: [{ position: '営業', stage: '不明', count: 1, note: '' }] }).success).toBe(false);
    expect(CsDeckInputSchema.safeParse({ ...ok, selection: [{ position: '営業', stage: '内定', count: 1.5, note: '' }] }).success).toBe(false);
    expect(CsDeckInputSchema.safeParse({ ...ok, omit: ['unknown'] }).success).toBe(false);
    expect(CsDeckInputSchema.safeParse({ ...ok, add: ['unknown'] }).success).toBe(false);
    expect(CsDeckInputSchema.safeParse({ ...ok, order: ['cover', 'x'] }).success).toBe(false);
    expect(CsDeckInputSchema.safeParse({ ...ok, hearingDate: '12/1' }).success).toBe(false);
    expect(CsDeckInputSchema.safeParse({ ...ok, lang: 'fr' }).success).toBe(false);
    expect(CsDeckInputSchema.safeParse({ ...ok, kind: 'other' }).success).toBe(false);
    expect(CsDeckInputSchema.safeParse({ ...ok, v: 1 }).success).toBe(false);
  });

  it('更新の入力: プラン・日程・契約条件・更新料・試算', () => {
    const ok = {
      ...emptyCsDeckInput(),
      kind: 'success' as const,
      plans: [{ name: 'A 案', term: '12 か月', jobs: '50 件', scouts: '100 通 / 月', extras: '', price: '1,200,000 円' }],
      schedule: { feedbackBy: '2027-01-15', applyBy: '', note: '' },
      terms: { rate: '理論年収の 25%', minFee: '', payment: '', renewalFee: '' },
      fee: { hired: 'yes' as const, nextFee: '0 円', note: '' },
      simulation: { salary: 6_000_000, plans: [{ name: '成果報酬', term: '12 か月', fixed: 0, ratePct: 25 }] },
    };
    expect(CsDeckInputSchema.safeParse(ok).success).toBe(true);
    expect(CsDeckInputSchema.safeParse({ ...ok, plans: Array.from({ length: CS_DECK_LIMITS.plans + 1 }, () => ok.plans[0]) }).success).toBe(false);
    expect(CsDeckInputSchema.safeParse({ ...ok, schedule: { ...ok.schedule, feedbackBy: '1/15' } }).success).toBe(false);
    expect(CsDeckInputSchema.safeParse({ ...ok, fee: { ...ok.fee, hired: 'maybe' } }).success).toBe(false);
    expect(CsDeckInputSchema.safeParse({ ...ok, simulation: { salary: -1, plans: [] } }).success).toBe(false);
    expect(CsDeckInputSchema.safeParse({ ...ok, simulation: { salary: 1, plans: [{ name: 'x', term: '', fixed: 0, ratePct: 101 }] } }).success).toBe(false);
    expect(CsDeckInputSchema.safeParse({ ...ok, terms: { ...ok.terms, extra: '' } }).success).toBe(false);
  });

  it('v1（7 枚のとき）の保存は読み替える: 良かった点 → 現状、改善できる点 → 課題。無くなったスライドの ID は捨てる', () => {
    const v1 = {
      v: 1,
      hearingDate: '2026-12-01',
      selection: [{ position: '営業', stage: '内定', count: 1, note: '' }],
      good: ['応募が増えました'],
      improve: ['スカウトの送信がありませんでした'],
      strategy: [{ title: '施策', action: '動き', goal: '応募 20 件' }],
      contract: { include: 'auto', price: '660,000 円', note: '補足' },
      omit: ['review.trend', 'gone.slide'],
    };
    const out = migrateCsDeckInput(v1);
    expect(out).toMatchObject({ v: 2, lang: 'ja', kind: 'auto', hearingDate: '2026-12-01', facts: ['応募が増えました'], issues: ['スカウトの送信がありませんでした'], strategy: [{ title: '施策', action: '動き', when: '', goal: '応募 20 件' }], planNote: '補足', omit: ['review.trend'] });
    expect(CsDeckInputSchema.safeParse(out).success).toBe(true);
    // いまの形は、そのまま通す
    const now = { ...emptyCsDeckInput('en'), facts: ['Applications rose'] };
    expect(migrateCsDeckInput(now)).toEqual(now);
    // どちらの形でもないものは、保存なしとして扱う
    for (const bad of [null, 'x', {}, { v: 3 }, { ...v1, good: 'x' }]) expect(migrateCsDeckInput(bad)).toBeNull();
  });
});

describe('資料の 4 つの型（契約体系 × 場面）', () => {
  it('どの型も、表紙から始まり、同じスライドを 2 度入れない。使う ID はすべてテンプレートの一覧にある', () => {
    for (const kind of CS_DECK_KINDS)
      for (const scene of CS_DECK_SCENES) {
        const ids = DECK_PRESETS[kind][scene].map((x) => x.id);
        expect(ids[0], `${kind}/${scene}`).toBe('cover');
        expect(new Set(ids).size, `${kind}/${scene}`).toBe(ids.length);
        for (const id of ids) expect(CS_DECK_TEMPLATES).toContain(id);
        expect(DECK_PRESETS[kind][scene].find((x) => x.id === 'cover')?.level).toBe('must');
      }
  });

  it('型ごとの決まり（docs/月次レポート_構成案.md §3）', () => {
    const lv = (kind: 'prepaid' | 'success', scene: 'regular' | 'renewal') => Object.fromEntries(DECK_PRESETS[kind][scene].map((x) => [x.id, x.level]));
    // ① 前金・定例: 今月の実績・月別の実績・現状と課題は必ず。契約の部品は使わない
    expect(lv('prepaid', 'regular')).toMatchObject({ 'review.kpi': 'must', 'review.monthly': 'must', 'review.points': 'must', 'plan.strategy': 'default' });
    expect(lv('prepaid', 'regular')['plan.contract']).toBeUndefined();
    // ② 前金・更新: ご提案プランと日程は必ず
    expect(lv('prepaid', 'renewal')).toMatchObject({ 'review.monthly': 'must', 'plan.contract': 'must', 'renewal.schedule': 'must' });
    expect(lv('prepaid', 'renewal')['renewal.fee']).toBeUndefined();
    // ③ 成果報酬・定例: 数字 + 定型の案内が既定。取り組みは足すもの
    expect(lv('success', 'regular')).toMatchObject({ 'review.scout': 'must', 'review.trend': 'must', 'review.audience': 'must', 'review.jobs': 'must', 'guide.refresh': 'default', 'guide.support': 'default', 'plan.strategy': 'optional' });
    // ④ 成果報酬・更新: 採用状況の確認・契約条件・更新料は必ず。前金のプラン表は使わない
    expect(lv('success', 'renewal')).toMatchObject({ 'review.selection': 'must', 'renewal.terms': 'must', 'renewal.fee': 'must', 'renewal.simulation': 'optional' });
    expect(lv('success', 'renewal')['plan.contract']).toBeUndefined();
  });

  it('テンプレートの名前は、日本語と英語の両方がある。どのテンプレートも、どれかの型で使う', () => {
    const used = new Set(CS_DECK_KINDS.flatMap((k) => CS_DECK_SCENES.flatMap((s) => DECK_PRESETS[k][s].map((x) => x.id))));
    for (const id of CS_DECK_TEMPLATES) {
      expect(TEMPLATE_NAME[id].ja.length, id).toBeGreaterThan(0);
      expect(TEMPLATE_NAME[id].en, id).toMatch(/^[\x20-\x7e]+$/);
      expect(used.has(id), id).toBe(true);
    }
  });

  it('契約体系: 成功報酬だけ成果報酬の型。広告掲載・社内・不明は前金の型', () => {
    expect(kindOfContract('success')).toBe('success');
    for (const k of ['ad', 'internal', 'unknown', '']) expect(kindOfContract(k)).toBe('prepaid');
  });
});

describe('プランの比較と試算（成果報酬。税抜）', () => {
  it('総コスト = 固定の料金 + 想定年収 × 料率 × 採用人数。1 名あたり = 総コスト ÷ 人数', () => {
    expect(simulatePlan({ fixed: 0, ratePct: 25 }, 6_000_000)).toEqual([
      { hires: 1, total: 1_500_000, perHire: 1_500_000 },
      { hires: 2, total: 3_000_000, perHire: 1_500_000 },
      { hires: 3, total: 4_500_000, perHire: 1_500_000 },
    ]);
    expect(simulatePlan({ fixed: 600_000, ratePct: 15 }, 6_000_000)).toEqual([
      { hires: 1, total: 1_500_000, perHire: 1_500_000 },
      { hires: 2, total: 2_400_000, perHire: 1_200_000 },
      { hires: 3, total: 3_300_000, perHire: 1_100_000 },
    ]);
    // 固定だけ（料率 0）のプランは、人数が増えても総コストが変わらない
    expect(simulatePlan({ fixed: 900_000, ratePct: 0 }, 6_000_000).map((c) => c.total)).toEqual([900_000, 900_000, 900_000]);
  });
});

describe('スライドの中の書式（スライドの言語ごと）', () => {
  it('数・月・日付・円・率', () => {
    expect(dNum('ja', 12345)).toBe('12,345');
    expect(dNum('en', 12345.67)).toBe('12,345.7');
    expect([dYm('ja', '2026-11'), dYm('en', '2026-11')]).toEqual(['2026年11月', 'Nov 2026']);
    expect([dMonth('ja', '2026-01'), dMonth('en', '2026-01')]).toEqual(['1月', 'Jan']);
    expect([dYmd('ja', '2027-08-16'), dYmd('en', '2027-08-16')]).toEqual(['2027年8月16日', 'Aug 16, 2027']);
    expect([dYen('ja', 1_500_000), dYen('en', 1_500_000)]).toEqual(['1,500,000 円', '¥1,500,000']);
    expect([dPct(20, 1000), dPct(1, 0)]).toEqual(['2.0%', '–']);
  });
});
