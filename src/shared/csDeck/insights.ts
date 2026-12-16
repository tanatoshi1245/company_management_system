import type { CsDeckLang, CsDeckStrategy } from './schema';
import { CS_DECK_LIMITS } from './schema';

/**
 * 「現状と課題」「今後の取り組み」の候補を、数値から決まった規則で出す（AI は使わない）。日本語 / 英語。
 * 出すのは CS が直す前の下書き。**事実を作らない**: 文に入れる数値は、その月と前月の実績だけ。目安も、実績の水準（前月の値・契約の枠）だけを使う。
 *   facts  = 現状（数字の変化。良い動きも悪い動きも、事実として並べる）
 *   issues = 課題（下がったもの・使えていないもの）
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
  lang?: CsDeckLang;
}

export interface Insights {
  facts: string[];
  issues: string[];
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
/** スカウト枠の活用: これ以上 = 良い動き、これ未満 = 課題 */
export const SCOUT_USE_GOOD = 0.8;
export const SCOUT_USE_LOW = 0.5;

const pct1 = (r: number) => `${(r * 100).toFixed(1)}%`;
const signed = (r: number) => `${r >= 0 ? '+' : '−'}${Math.abs(Math.round(r * 100))}%`;
const rate = (num: number, den: number, min: number): number | null => (den >= min ? num / den : null);

/** 文（日本語 / 英語）。数値は引数だけ */
const TEXT = {
  ja: {
    hires: (n: string) => `採用が ${n} 件決まりました`,
    newJobs: (n: string) => `新しく ${n} 件の求人を掲載しました`,
    mom: (label: string, r: string, b: string, a: string, unit: string, up: boolean) => `${label}が前月比 ${r}（${b} → ${a} ${unit}）${up ? 'に増えました' : 'に減りました'}`,
    labels: { views: '求人の閲覧件数', apps: '応募件数', replies: 'スカウトの興味あり返信' },
    units: { count: '件' },
    cvr: (b: string, a: string, up: boolean) => `応募率（応募 ÷ 閲覧）が ${b} → ${a} ${up ? 'に上がりました' : 'に下がりました'}`,
    reply: (b: string, a: string, up: boolean) => `スカウトの返信率（興味あり返信 ÷ 送信）が ${b} → ${a} ${up ? 'に上がりました' : 'に下がりました'}`,
    scoutUsed: (limit: string, sent: string, p: number) => `スカウト枠 ${limit} 通のうち ${sent} 通（${p}%）を活用しました`,
    scoutLow: (limit: string, sent: string, p: number) => `スカウト枠 ${limit} 通のうち、送信は ${sent} 通（${p}%）でした`,
    noScout: 'スカウトの送信がありませんでした',
    noJobs: '掲載した求人がありませんでした',
    plans: {
      exposure: (goal: string) => ({ title: '求人の露出を増やす', action: '閲覧の多い求人のタイトルと冒頭の文を見直し、求人をリフレッシュして検索での表示を増やします', when: '月 2 回', goal }),
      apps: (goal: string) => ({ title: '応募数の回復', action: '応募の多かった求人の条件と書き方を参考に、ほかの求人の内容を見直します', when: '', goal }),
      cvr: (goal: string) => ({ title: '応募につながる求人内容へ', action: '閲覧が多く応募の少ない求人の、仕事内容と応募条件の書き方を見直します', when: '', goal }),
      reply: (goal: string) => ({ title: 'スカウト文面の見直し', action: '件名と冒頭で、お声がけした理由が伝わる文面に見直します', when: '', goal }),
      scout: (limit: string, weekly: string) => ({ title: 'スカウト送信の強化', action: `月 ${limit} 通の枠を週ごとに分け、毎週 ${weekly} 通を目安に送信します`, when: '毎週', goal: `スカウト送信 ${limit} 通（枠の上限）` }),
      scoutNoLimit: () => ({ title: 'スカウト送信の強化', action: '送る候補者の条件と、週ごとの通数を決めて送信します', when: '毎週', goal: '' }),
      jobs: () => ({ title: '求人の掲載', action: '募集中のポジションを確認し、求人を掲載します', when: '', goal: '' }),
    },
    goalViews: (v: string) => `閲覧 ${v} 件（前月の水準）`,
    goalApps: (v: string) => `応募 ${v} 件（前月の水準）`,
    goalCvr: (v: string) => `応募率 ${v}（前月の水準）`,
    goalReply: (v: string) => `返信率 ${v}（前月の水準）`,
  },
  en: {
    hires: (n: string) => `${n} hire(s) were confirmed`,
    newJobs: (n: string) => `${n} new job(s) were posted`,
    mom: (label: string, r: string, b: string, a: string, _unit: string, up: boolean) => `${label} ${up ? 'rose' : 'fell'} ${r} month over month (${b} → ${a})`,
    labels: { views: 'Job views', apps: 'Applications', replies: '"Interested" scout replies' },
    units: { count: '' },
    cvr: (b: string, a: string, up: boolean) => `Application rate (applications ÷ views) ${up ? 'rose' : 'fell'} from ${b} to ${a}`,
    reply: (b: string, a: string, up: boolean) => `Scout reply rate ("interested" replies ÷ sent) ${up ? 'rose' : 'fell'} from ${b} to ${a}`,
    scoutUsed: (limit: string, sent: string, p: number) => `${sent} of the ${limit} monthly scouts (${p}%) were used`,
    scoutLow: (limit: string, sent: string, p: number) => `Only ${sent} of the ${limit} monthly scouts (${p}%) were sent`,
    noScout: 'No scouts were sent',
    noJobs: 'No jobs were posted',
    plans: {
      exposure: (goal: string) => ({ title: 'Increase job exposure', action: 'Revise the titles and opening lines of the most-viewed jobs, and refresh postings regularly', when: 'Twice a month', goal }),
      apps: (goal: string) => ({ title: 'Recover applications', action: 'Apply the conditions and wording of the jobs that drew applications to the other postings', when: '', goal }),
      cvr: (goal: string) => ({ title: 'Turn views into applications', action: 'Rewrite the duties and requirements of jobs with many views but few applications', when: '', goal }),
      reply: (goal: string) => ({ title: 'Revise scout messages', action: 'Make the subject and opening say why this candidate was contacted', when: '', goal }),
      scout: (limit: string, weekly: string) => ({ title: 'Send scouts steadily', action: `Split the ${limit} monthly scouts by week and send about ${weekly} every week`, when: 'Weekly', goal: `${limit} scouts sent (monthly limit)` }),
      scoutNoLimit: () => ({ title: 'Send scouts steadily', action: 'Decide the target conditions and a weekly number, then send every week', when: 'Weekly', goal: '' }),
      jobs: () => ({ title: 'Post jobs', action: 'Confirm the open positions and post them', when: '', goal: '' }),
    },
    goalViews: (v: string) => `${v} views (last month's level)`,
    goalApps: (v: string) => `${v} applications (last month's level)`,
    goalCvr: (v: string) => `Application rate ${v} (last month's level)`,
    goalReply: (v: string) => `Reply rate ${v} (last month's level)`,
  },
} as const;

export function buildInsights({ cur, prev, partial, scoutLimit, lang = 'ja' }: InsightArgs): Insights {
  const T = TEXT[lang];
  const nf = new Intl.NumberFormat(lang === 'en' ? 'en-US' : 'ja-JP');
  const n = (v: number) => nf.format(v);
  const facts: string[] = [];
  const issues: string[] = [];
  const strategy: CsDeckStrategy[] = [];
  const plan = (s: CsDeckStrategy) => {
    if (!strategy.some((x) => x.title === s.title)) strategy.push(s);
  };

  // 件数の前月比（月が終わってから。前月が 0 のときは比べない）。上がったもの = 現状、下がったもの = 課題
  const mom = (label: string, a: number, b: number | undefined, onDown?: () => void) => {
    if (partial || b === undefined || b <= 0) return;
    const r = (a - b) / b;
    if (Math.abs(r) < MOM_THRESHOLD || Math.abs(a - b) < 2) return;
    const text = T.mom(label, signed(r), n(b), n(a), T.units.count, r > 0);
    if (r > 0) facts.push(text);
    else {
      issues.push(text);
      onDown?.();
    }
  };

  if (cur.hires > 0) facts.push(T.hires(n(cur.hires)));
  if (cur.newJobs > 0) facts.push(T.newJobs(n(cur.newJobs)));

  mom(T.labels.views, cur.views, prev?.views, () => plan(T.plans.exposure(prev ? T.goalViews(n(prev.views)) : '')));
  mom(T.labels.apps, cur.apps, prev?.apps, () => plan(T.plans.apps(prev ? T.goalApps(n(prev.apps)) : '')));
  // 送信が無い月は、返信の前月比を出さない（下の「スカウトの送信がありませんでした」と同じことの言い換えになる）
  if (cur.sent > 0) mom(T.labels.replies, cur.intReply, prev?.intReply);

  // 応募率（応募 ÷ 閲覧）
  const cvr = rate(cur.apps, cur.views, MIN_VIEWS_FOR_RATE);
  const cvrPrev = prev ? rate(prev.apps, prev.views, MIN_VIEWS_FOR_RATE) : null;
  if (cvr !== null && cvrPrev !== null) {
    const diff = (cvr - cvrPrev) * 100;
    if (diff >= CVR_DIFF_PT) facts.push(T.cvr(pct1(cvrPrev), pct1(cvr), true));
    else if (diff <= -CVR_DIFF_PT) {
      issues.push(T.cvr(pct1(cvrPrev), pct1(cvr), false));
      plan(T.plans.cvr(T.goalCvr(pct1(cvrPrev))));
    }
  }

  // スカウトの返信率（興味あり返信 ÷ 送信）
  const rr = rate(cur.intReply, cur.sent, MIN_SENT_FOR_RATE);
  const rrPrev = prev ? rate(prev.intReply, prev.sent, MIN_SENT_FOR_RATE) : null;
  if (rr !== null && rrPrev !== null) {
    const diff = (rr - rrPrev) * 100;
    if (diff >= REPLY_DIFF_PT) facts.push(T.reply(pct1(rrPrev), pct1(rr), true));
    else if (diff <= -REPLY_DIFF_PT) {
      issues.push(T.reply(pct1(rrPrev), pct1(rr), false));
      plan(T.plans.reply(T.goalReply(pct1(rrPrev))));
    }
  }

  // スカウト枠の活用（月が終わってから。月あたりの枠がある企業だけ）
  if (!partial) {
    const weekly = scoutLimit && scoutLimit > 0 ? Math.ceil(scoutLimit / 4) : null;
    const scoutPlan = (): CsDeckStrategy => (weekly && scoutLimit ? T.plans.scout(n(scoutLimit), n(weekly)) : T.plans.scoutNoLimit());
    if (cur.sent === 0) {
      issues.push(T.noScout);
      plan(scoutPlan());
    } else if (scoutLimit && scoutLimit > 0) {
      const use = cur.sent / scoutLimit;
      if (use >= SCOUT_USE_GOOD) facts.push(T.scoutUsed(n(scoutLimit), n(cur.sent), Math.round(use * 100)));
      else if (use < SCOUT_USE_LOW) {
        issues.push(T.scoutLow(n(scoutLimit), n(cur.sent), Math.round(use * 100)));
        plan(scoutPlan());
      }
    }
    if (cur.jobs === 0) {
      issues.push(T.noJobs);
      plan(T.plans.jobs());
    }
  }

  const cap = <X,>(a: X[], max: number) => a.slice(0, max);
  return { facts: cap(facts, CS_DECK_LIMITS.points), issues: cap(issues, CS_DECK_LIMITS.points), strategy: cap(strategy, CS_DECK_LIMITS.strategyRows) };
}
