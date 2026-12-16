import { dNum, dYmd } from '../../../../../shared/csDeck/format';
import type { CsDeckLang } from '../../../../../shared/csDeck/schema';
import type { DeckData } from '../../csDeckModel';

/** 契約の内容（期間・枠）の、スライドでの書き方。前金のご提案プランと、成果報酬の契約条件で同じ言い方にする */
export const CONTRACT_TEXT: Record<CsDeckLang, { rows: { plan: string; period: string; jobs: string; scouts: string; extras: string; price: string }; planNone: string; months: (n: number) => string; scoutMonth: (n: string) => string; scoutContract: (n: string) => string; jobs: (n: string) => string; range: (a: string, b: string) => string; open: (a: string) => string; paren: (s: string) => string }> = {
  ja: {
    rows: { plan: 'プラン', period: 'ご契約期間', jobs: '求人掲載', scouts: 'スカウト', extras: 'オプション・特典', price: '金額' },
    planNone: '（未設定）',
    months: (n) => `${n} か月`,
    scoutMonth: (n) => `${n} 通 / 月`,
    scoutContract: (n) => `${n} 通（契約期間）`,
    jobs: (n) => `${n} 件`,
    range: (a, b) => `${a} 〜 ${b}`,
    open: (a) => `${a} 〜`,
    paren: (s) => `（${s}）`,
  },
  en: {
    rows: { plan: 'Plan', period: 'Contract period', jobs: 'Job postings', scouts: 'Scouts', extras: 'Options / benefits', price: 'Price' },
    planNone: '(Not set)',
    months: (n) => `${n} month${n === 1 ? '' : 's'}`,
    scoutMonth: (n) => `${n} / month`,
    scoutContract: (n) => `${n} (contract period)`,
    jobs: (n) => `${n}`,
    range: (a, b) => `${a} – ${b}`,
    open: (a) => `From ${a}`,
    paren: (s) => ` (${s})`,
  },
};

/** 現在の契約の、スライドに出す値（マートにあるもの） */
export function currentContract(data: DeckData): { plan: string; period: string; term: string; jobs: string; scouts: string } {
  const L = data.lang;
  const T = CONTRACT_TEXT[L];
  const c = data.company;
  const months = data.renewal.plan ? Math.max(1, Math.round(data.renewal.plan.term)) : null;
  return {
    plan: c.plan ?? T.planNone,
    period: c.contract.to ? T.range(dYmd(L, c.contract.from), dYmd(L, c.contract.to)) : T.open(dYmd(L, c.contract.from)),
    term: months ? T.months(months) : '',
    jobs: c.jobLimit === null ? '' : T.jobs(dNum(L, c.jobLimit)),
    scouts: c.scoutLimit === null ? '' : c.scoutLimitPeriod === 'month' ? T.scoutMonth(dNum(L, c.scoutLimit)) : T.scoutContract(dNum(L, c.scoutLimit)),
  };
}
