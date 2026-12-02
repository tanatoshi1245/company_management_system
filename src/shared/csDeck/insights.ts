import type { CsDeckStrategy } from './schema';
import { CS_DECK_LIMITS } from './schema';

/**
 * 「良かった点」「改善できる点」「来月の戦略」の候補を、数値から決まった規則で出す（AI は使わない）。
 * 出すのは CS が直す前の下書き。**事実を作らない**: 文に入れる数値は、その月と前月の実績だけ。来月の目安も、実績の水準（前月の値・契約の枠）だけを使う。
 * 規則を変えたら docs/月次レポート.md の「候補の規則」と tests/shared/csDeck.test.ts を合わせる。
 */

/** 1 か月の実績（企業ページの実績カードと同じ値） */
export interface DeckMonth {
  month: string;
  /** その月に掲載期間が重なった求人数（日英は 1 件） */
  jobs: number;
  newJobs: number;
  views: number;
  apps: number;
  sent: number;
  /** 興味あり返信（返信月で数える） */
  intReply: number;
  hires: number;
}

export interface InsightArgs {
  cur: DeckMonth;
  /** 前月（マートの窓に無い・契約前なら null） */
  prev: DeckMonth | null;
  /** 対象月がまだ途中（当月）。途中の月は、件数の前月比を出さない（率だけ比べる） */
  partial: boolean;
  /** 月あたりのスカウト枠（契約期間の合計で持つ企業・枠なしは null） */
  scoutLimit: number | null;
}

export interface Insights {
  good: string[];
  improve: string[];
  strategy: CsDeckStrategy[];
}

/** 件数の増減を「動いた」とみなす幅（前月比） */
export const MOM_THRESHOLD = 0.1;
/** 率を比べるのに要る分母（これ未満は、1 件で大きく振れるので比べない） */
export const MIN_VIEWS_FOR_RATE = 100;
export const MIN_SENT_FOR_RATE = 20;
/** 率の差を「動いた」とみなす幅（ポイント） */
export const CVR_DIFF_PT = 0.3;
export const REPLY_DIFF_PT = 1;
/** スカウト枠の活用: これ以上 = 良かった点、これ未満 = 改善できる点 */
export const SCOUT_USE_GOOD = 0.8;
export const SCOUT_USE_LOW = 0.5;

const nf = new Intl.NumberFormat('ja-JP');
const n = (v: number) => nf.format(v);
const pct1 = (r: number) => `${(r * 100).toFixed(1)}%`;
const signed = (r: number) => `${r >= 0 ? '+' : '−'}${Math.abs(Math.round(r * 100))}%`;
const rate = (num: number, den: number, min: number): number | null => (den >= min ? num / den : null);

export function buildInsights({ cur, prev, partial, scoutLimit }: InsightArgs): Insights {
  const good: string[] = [];
  const improve: string[] = [];
  const strategy: CsDeckStrategy[] = [];
  const plan = (s: CsDeckStrategy) => {
    if (!strategy.some((x) => x.title === s.title)) strategy.push(s);
  };

  // 件数の前月比（月が終わってから。前月が 0 のときは比べない）
  const mom = (label: string, unit: string, a: number, b: number | undefined, onDown?: () => void) => {
    if (partial || b === undefined || b <= 0) return;
    const r = (a - b) / b;
    if (Math.abs(r) < MOM_THRESHOLD || Math.abs(a - b) < 2) return;
    const text = `${label}が前月比 ${signed(r)}（${n(b)} → ${n(a)} ${unit}）${r > 0 ? 'に増えました' : 'に減りました'}`;
    if (r > 0) good.push(text);
    else {
      improve.push(text);
      onDown?.();
    }
  };

  if (cur.hires > 0) good.push(`採用が ${n(cur.hires)} 件決まりました`);
  if (cur.newJobs > 0) good.push(`新しく ${n(cur.newJobs)} 件の求人を掲載しました`);

  mom('求人の閲覧件数', '件', cur.views, prev?.views, () =>
    plan({ title: '求人の露出を増やす', action: '閲覧の多い求人のタイトルと冒頭の文を見直し、求人を更新して検索での表示を増やします', goal: prev ? `閲覧 ${n(prev.views)} 件（前月の水準）` : '' }),
  );
  mom('応募件数', '件', cur.apps, prev?.apps, () =>
    plan({ title: '応募数の回復', action: '応募の多かった求人の条件と書き方を参考に、ほかの求人の内容を見直します', goal: prev ? `応募 ${n(prev.apps)} 件（前月の水準）` : '' }),
  );
  // 送信が無い月は、返信の前月比を出さない（下の「スカウトの送信がありませんでした」と同じことの言い換えになる）
  if (cur.sent > 0) mom('スカウトの興味あり返信', '件', cur.intReply, prev?.intReply);

  // CV 率（応募 ÷ 閲覧）
  const cvr = rate(cur.apps, cur.views, MIN_VIEWS_FOR_RATE);
  const cvrPrev = prev ? rate(prev.apps, prev.views, MIN_VIEWS_FOR_RATE) : null;
  if (cvr !== null && cvrPrev !== null) {
    const d = (cvr - cvrPrev) * 100;
    if (d >= CVR_DIFF_PT) good.push(`CV 率（応募 ÷ 閲覧）が ${pct1(cvrPrev)} → ${pct1(cvr)} に上がりました`);
    else if (d <= -CVR_DIFF_PT) {
      improve.push(`CV 率（応募 ÷ 閲覧）が ${pct1(cvrPrev)} → ${pct1(cvr)} に下がりました`);
      plan({ title: '応募につながる求人内容へ', action: '閲覧が多く応募の少ない求人の、仕事内容と応募条件の書き方を見直します', goal: `CV 率 ${pct1(cvrPrev)}（前月の水準）` });
    }
  }

  // スカウトの返信率（興味あり返信 ÷ 送信）
  const rr = rate(cur.intReply, cur.sent, MIN_SENT_FOR_RATE);
  const rrPrev = prev ? rate(prev.intReply, prev.sent, MIN_SENT_FOR_RATE) : null;
  if (rr !== null && rrPrev !== null) {
    const d = (rr - rrPrev) * 100;
    if (d >= REPLY_DIFF_PT) good.push(`スカウトの返信率（興味あり返信 ÷ 送信）が ${pct1(rrPrev)} → ${pct1(rr)} に上がりました`);
    else if (d <= -REPLY_DIFF_PT) {
      improve.push(`スカウトの返信率（興味あり返信 ÷ 送信）が ${pct1(rrPrev)} → ${pct1(rr)} に下がりました`);
      plan({ title: 'スカウト文面の見直し', action: '件名と冒頭で、お声がけした理由が伝わる文面に見直します', goal: `返信率 ${pct1(rrPrev)}（前月の水準）` });
    }
  }

  // スカウト枠の活用（月が終わってから。月あたりの枠がある企業だけ）
  if (!partial) {
    const weekly = scoutLimit && scoutLimit > 0 ? Math.ceil(scoutLimit / 4) : null;
    const scoutPlan = (): CsDeckStrategy =>
      weekly && scoutLimit
        ? { title: 'スカウト送信の強化', action: `月 ${n(scoutLimit)} 通の枠を週ごとに分け、毎週 ${n(weekly)} 通を目安に送信します`, goal: `スカウト送信 ${n(scoutLimit)} 通（枠の上限）` }
        : { title: 'スカウト送信の強化', action: '送る候補者の条件と、週ごとの通数を決めて送信します', goal: '' };
    if (cur.sent === 0) {
      improve.push('スカウトの送信がありませんでした');
      plan(scoutPlan());
    } else if (scoutLimit && scoutLimit > 0) {
      const use = cur.sent / scoutLimit;
      if (use >= SCOUT_USE_GOOD) good.push(`スカウト枠 ${n(scoutLimit)} 通のうち ${n(cur.sent)} 通（${Math.round(use * 100)}%）を活用しました`);
      else if (use < SCOUT_USE_LOW) {
        improve.push(`スカウト枠 ${n(scoutLimit)} 通のうち、送信は ${n(cur.sent)} 通（${Math.round(use * 100)}%）でした`);
        plan(scoutPlan());
      }
    }
    if (cur.jobs === 0) {
      improve.push('掲載した求人がありませんでした');
      plan({ title: '求人の掲載', action: '募集中のポジションを確認し、求人を掲載します', goal: '' });
    }
  }

  const cap = <T,>(a: T[], max: number) => a.slice(0, max);
  return { good: cap(good, CS_DECK_LIMITS.points), improve: cap(improve, CS_DECK_LIMITS.points), strategy: cap(strategy, CS_DECK_LIMITS.strategyRows) };
}
