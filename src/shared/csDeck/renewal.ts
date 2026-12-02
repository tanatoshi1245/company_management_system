import { addDays, isWeekendDay, isYmd } from '../calendar/periods';

/**
 * 契約更新のご提案の時期と内容（月次レポートの「ご契約内容のご提案」）。
 *
 * **Salesforce の「商談成立時の契約更新商談 自動作成」（SF-20261104-01。Flow `Opp_CreateRenewalOnWon`）と同じロジック**
 * （claude_analysis の 02_データエンジニアリング/SFMCP/リリース記録/SF-20261104-01_実装まとめ.md §2〜§4）。
 *   - 対象: 前金（広告掲載型）の DJ / RPO / WA。成果報酬・ネットワーク・CF などは対象外
 *   - 内容: 元の契約を引き継ぐ（サービス・契約期間の長さ・枠）。契約種別は更新（Ex）
 *   - 時期: 契約終了日と Term（契約期間の月数）から決める
 *       Term < 2.5        … N = 0, K = 0
 *       2.5 ≦ Term < 9    … N = 2, K = 1
 *       Term ≧ 9          … N = 3, K = 2
 *     ① ご提案の開始（SF の Original Date）   = 終了日から N か月前の月の 1 日。土日なら月曜
 *     ② お申込みの目安（SF の Fix date = 完了予定日）= 終了日から K か月前の月の 15 日。土日なら月曜
 *     祝日は考えない（SF と同じ）
 * SF 側のロジックを変えたら、ここと tests/shared/csDeck.test.ts の例（実装まとめ §4 の表）も合わせる。
 */

/** SF のサービス名（DJ / WA / RPO）に当たる、働くDB のサービス（cms_company_master.htdb_service） */
export const RENEWAL_SERVICES = ['Daijob', 'WorkingAbroad', 'RPO'] as const;

export type RenewalReason = 'ok' | 'noEnd' | 'notPrepaid' | 'service';

export interface RenewalContract {
  /** 契約体系（ad = 広告掲載型 = 前金） */
  contractKind: string;
  /** 働くDB のサービス。無ければ null */
  service: string | null;
  from: string;
  to: string | null;
}

/** 自動のご提案の対象か（SF の Flow が動く条件と同じ） */
export function renewalEligibility(c: RenewalContract): RenewalReason {
  if (!isYmd(c.to) || !isYmd(c.from) || c.to < c.from) return 'noEnd';
  if (c.contractKind !== 'ad') return 'notPrepaid';
  // サービスが分からない企業（働くDB の契約に当たらない）は、広告掲載型なら対象にする（多くは Daijob の求人掲載）
  if (c.service !== null && !(RENEWAL_SERVICES as readonly string[]).includes(c.service)) return 'service';
  return 'ok';
}

const parts = (ymd: string) => ({ y: Number(ymd.slice(0, 4)), m: Number(ymd.slice(5, 7)), d: Number(ymd.slice(8, 10)) });
const pad = (n: number) => String(n).padStart(2, '0');
/** 年・月（1 始まり。範囲外は繰り上げ・繰り下げ）・日 → YYYY-MM-DD */
function ymdOf(y: number, m: number, d: number): string {
  const t = new Date(Date.UTC(y, m - 1, d));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

/** 契約期間の長さ（月。小数 1 桁）。開始日〜終了日（両端を含む） */
export function termMonths(from: string, to: string): number {
  const a = parts(from);
  const e = parts(addDays(to, 1));
  const months = (e.y - a.y) * 12 + (e.m - a.m) + (e.d - a.d) / 30;
  return Math.round(months * 10) / 10;
}

/** Term → 戻す月数（N = ご提案の開始、K = お申込みの目安） */
export function termGroup(term: number): { n: number; k: number } {
  if (term < 2.5) return { n: 0, k: 0 };
  if (term < 9) return { n: 2, k: 1 };
  return { n: 3, k: 2 };
}

/** 土日なら次の月曜へ */
export function shiftWeekend(ymd: string): string {
  let d = ymd;
  while (isWeekendDay(d)) d = addDays(d, 1);
  return d;
}

export interface RenewalPlan {
  /** 契約期間の長さ（月） */
  term: number;
  n: number;
  k: number;
  /** ① ご提案の開始（SF の Original Date） */
  proposalFrom: string;
  /** ② お申込みの目安（SF の Fix date = 完了予定日） */
  applyBy: string;
  /** SF の商談名（契約更新：YYYY/MM） */
  opportunityName: string;
  /** 更新後の契約期間（今の契約の翌日から、同じ長さ） */
  nextFrom: string;
  nextTo: string;
}

/** 契約の開始日・終了日から、更新のご提案の時期と、更新後の契約期間を決める */
export function renewalPlan(from: string, to: string): RenewalPlan {
  const term = termMonths(from, to);
  const { n, k } = termGroup(term);
  const e = parts(to);
  const proposalFrom = shiftWeekend(ymdOf(e.y, e.m - n, 1));
  const applyBy = shiftWeekend(ymdOf(e.y, e.m - k, 15));
  const nextFrom = addDays(to, 1);
  const s = parts(nextFrom);
  const whole = Math.max(1, Math.round(term));
  // 月の長さが違っても日がずれないよう、「同じ日の whole か月後」の前日を終了日にする（1/31 開始 → 月末で止める）
  const lastOfTarget = parts(ymdOf(s.y, s.m + whole + 1, 0)).d;
  const nextTo = addDays(ymdOf(s.y, s.m + whole, Math.min(s.d, lastOfTarget)), -1);
  return { term, n, k, proposalFrom, applyBy, opportunityName: `契約更新：${applyBy.slice(0, 4)}/${applyBy.slice(5, 7)}`, nextFrom, nextTo };
}

/** ご提案の時期に入っているか（今日が ① 以降で、契約がまだ終わっていない） */
export const renewalDue = (plan: RenewalPlan, to: string, asOf: string): boolean => asOf >= plan.proposalFrom && asOf <= to;
