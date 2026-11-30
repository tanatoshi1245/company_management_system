import { afterEach, describe, expect, it } from 'vitest';
import { byLang, getLang, setLang, splitLangPath, withLangPath } from '../../src/shared/i18n/lang';
import { trv } from '../../src/shared/i18n/values';
import { companyTypeLabel, contractPlanLabel, contractStateLabel, reasonShortLabel, selectionCardLabel, statusShortLabel } from '../../src/shared/i18n/labels';
import { fmtMonthJa, fmtMonthShort } from '../../src/shared/calendar/periods';
import { COMPANY_TYPES, CONTRACT_PLANS, CONTRACT_STATES, SCOUT_UNUSED_REASONS, SELECTION_CARD_KEYS, STATUS_KEYS, STATUS_VALUES, contractPlanKey, reasonNo } from '../../src/shared/labels';
import { fmtDaysLeft, fmtMdDow, fmtMdRange } from '../../src/app/lib/format';
import { bucketKey, eachBucket, rangeDays } from '../../src/shared/calendar/buckets';

const JA = /[ぁ-んァ-ヶ一-龥]/;

describe('表示言語（日本語 / 英語）', () => {
  afterEach(() => setLang('ja'));

  it('URL ⇄ 言語: /en で始まるパスは英語。withLangPath は接頭辞を付け外しし、/api・/auth・外部 URL は変えない', () => {
    expect(splitLangPath('/')).toEqual({ lang: 'ja', path: '/' });
    expect(splitLangPath('/en')).toEqual({ lang: 'en', path: '/' });
    expect(splitLangPath('/en/companies/12')).toEqual({ lang: 'en', path: '/companies/12' });
    expect(splitLangPath('/english')).toEqual({ lang: 'ja', path: '/english' });
    expect(withLangPath('/', 'en')).toBe('/en');
    expect(withLangPath('/?month=2026-11', 'en')).toBe('/en?month=2026-11');
    expect(withLangPath('/companies/12?tab=scout', 'en')).toBe('/en/companies/12?tab=scout');
    expect(withLangPath('/en/companies/12?tab=scout', 'en')).toBe('/en/companies/12?tab=scout');
    expect(withLangPath('/en/companies/12?tab=scout', 'ja')).toBe('/companies/12?tab=scout');
    expect(withLangPath('/en', 'ja')).toBe('/');
    expect(withLangPath('/api/board', 'en')).toBe('/api/board');
    expect(withLangPath('/auth/login', 'en')).toBe('/auth/login');
    expect(withLangPath('https://example.com/x', 'en')).toBe('https://example.com/x');
    expect(withLangPath('//evil.example', 'en')).toBe('//evil.example');
  });

  it('既定は日本語。byLang / trv / ラベル関数は言語を切り替えると英語を返し、日本語では元の値のまま', () => {
    expect(getLang()).toBe('ja');
    expect(byLang('あ', 'a')).toBe('あ');
    expect(trv('東京都')).toBe('東京都');
    expect(companyTypeLabel('直接')).toBe('直接');
    expect(contractPlanLabel('success_fee')).toBe('成功報酬（導入金あり）');
    expect(fmtMonthJa('2026-11')).toBe('2026年11月');
    expect(fmtMonthShort('2026-01')).toBe('2026年1月');
    expect(fmtDaysLeft(3)).toBe('残 3 日');
    expect(fmtMdDow('2026-11-30')).toBe('11/30（月）');
    setLang('en');
    expect(byLang('あ', 'a')).toBe('a');
    expect(trv('東京都')).toBe('Tokyo');
    expect(trv('6. ネイティヴ')).toBe('6. Native');
    expect(trv('25-34歳')).toBe('25–34');
    expect(trv('(未入力)')).toBe('(Not entered)');
    expect(trv('株式会社サンプル')).toBe('株式会社サンプル');
    expect(trv(null)).toBeNull();
    expect(fmtMonthJa('2026-11')).toBe('Nov 2026');
    expect(fmtMonthShort('2026-11')).toBe('Nov');
    expect(fmtMonthShort('2026-01')).toBe('Jan 2026');
    expect(fmtDaysLeft(1)).toBe('1 day left');
    expect(fmtDaysLeft(null)).toBe('No end date');
    expect(fmtMdDow('2026-11-30')).toBe('Mon 11/30');
    expect(fmtMdRange('2026-11-23', '2026-11-29')).toBe('11/23–11/29');
  });

  it('英語では、決まった語彙（企業種別・契約プラン・契約状態・選考ステータス・未利用の理由）に日本語が残らない', () => {
    setLang('en');
    for (const t of COMPANY_TYPES) expect(companyTypeLabel(t)).not.toMatch(JA);
    for (const p of CONTRACT_PLANS) expect(contractPlanLabel(p)).not.toMatch(JA);
    for (const s of CONTRACT_STATES) expect(contractStateLabel(s)).not.toMatch(JA);
    for (const k of STATUS_KEYS) {
      expect(statusShortLabel(STATUS_VALUES[k])).not.toMatch(JA);
      expect(trv(STATUS_VALUES[k])).not.toMatch(JA);
    }
    for (const k of SELECTION_CARD_KEYS) expect(selectionCardLabel(k)).not.toMatch(JA);
    for (const r of SCOUT_UNUSED_REASONS) {
      expect(trv(r)).not.toMatch(JA);
      expect(reasonShortLabel(r)).not.toMatch(JA);
      expect(reasonShortLabel(r).startsWith(`${reasonNo(r)}.`)).toBe(true);
    }
    expect(reasonShortLabel(null)).toBe('Not entered');
  });

  it('契約プランのキー、期間のバケツ', () => {
    expect(contractPlanKey('広告掲載型')).toBe('ad');
    expect(contractPlanKey('成果報酬（導入金あり）')).toBe('success_fee');
    expect(contractPlanKey('成果報酬（導入金なし）')).toBe('success_nofee');
    expect(contractPlanKey('社内')).toBe('internal');
    expect(contractPlanKey(null)).toBe('unknown');
    // 2026-11-25（水）〜 2026-12-08（火）: 週は月曜始まり、先頭と末尾は期間で切る
    const w = eachBucket('2026-11-25', '2026-12-08', 'week');
    expect(w).toEqual([{ start: '2026-11-25', end: '2026-11-29' }, { start: '2026-11-30', end: '2026-12-06' }, { start: '2026-12-07', end: '2026-12-08' }]);
    expect(bucketKey('2026-11-25', 'week')).toBe('2026-11-23');
    expect(bucketKey('2026-11-25', 'day')).toBe('2026-11-25');
    expect(eachBucket('2026-11-25', '2026-11-27', 'day')).toHaveLength(3);
    expect(eachBucket('2026-11-27', '2026-11-25', 'day')).toEqual([]);
    expect(rangeDays('2026-11-01', '2026-11-30')).toBe(30);
  });
});
