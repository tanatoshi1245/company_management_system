import { SCOUT_TEXT_MIN_PAIR_SENDS, type ScoutTextOcc, type ScoutTextResponse, type ScoutTextSegment, type ScoutTextTemplate } from './schema/scoutText';
import { SCOUT_LANG_JA, detectScoutLang, scoutLineProse, type ScoutLang } from './scoutTextLang';

/**
 * NotebookLM のチャットに貼る文面を、GET /api/companies/:id/scout-text の応答から組み立てる（1 回に 1 つの文面だけ）。
 *
 * 2026-12-25 に作り直した（ユーザー指示「貼り付けても、文章が長すぎて実行できない」）:
 *  - 添削の指示・出力の形・言語のルールは NotebookLM の側（チャットの設定 = カスタム指示とソース）に置き、貼る文面は 依頼 1 行 + 添削に要る最小限の情報 + 件名 + 本文 にした。
 *    それまでは、本文のほかに約 3,000 字（依頼文 7 行・データの説明・企業の情報・職種別の実績の表・送り先ごとの属性の構成）が付いていた。
 *  - 載せる文面は 1 つだけ（複数を載せると、NotebookLM のチャットで送信できない長さになる）。
 *  - 情報の行は、NotebookLM 側のルールが使うものだけ（取り決め v1.1）: 送信元の業界・主な送り先の職種（1 つ）・元の文面の言語・元の件名の長さ・元の本文の長さ・直し方。
 *    企業種別・受信者の属性・職種別の表は、どのルールも使わないので載せない。
 *
 * **「直し方」（小さく直す / 組み直す）は、ここで判定して書く。** 数字は直近 1 年（応答の templates[].year）・1 組だけ。
 * 画面で選んでいる期間の数字は使わない（短い期間では通数が足りず、同じ文面でも期間の選び方で判定が変わるため）。
 * **判定の定義の正は、NotebookLM 側の文書の「ルール 2・直し方の判定」**（claude_analysis `01_データ分析/スカウト分析/分析結果一覧とコード/20261225_スカウト文面添削_NotebookLM設定とルール/NotebookLM用/00_…`）。
 * 値（30 通・中央値以上・30%・50%）を変えるときは、その文書と、下の定数の両方を直す。
 * 件名・本文の長さの上限（何字までか）は、ここには持たない（NotebookLM 側のルール 3 だけに書く。アプリは長さを数えて書くだけ）。
 *
 * 文面は日本語だけで作る（NotebookLM のソースとカスタム指示が日本語のため。画面の表示言語には従わない）。
 * 数字は応答の値だけを使う（ここで推定・補完しない）。本文は切らない（長いときは、画面が文字数を出し、2 回に分けてコピーできる）。
 */

/**
 * 貼る文面の文字数の目安（これを超えたら画面に注意を出し、2 回に分けてコピーできるようにする。文面は切らない）。
 * NotebookLM のチャットの入力欄の文字数の上限は **未確認**（Google の公開情報に数値が見つからない。2026-12-25 に検索）。
 * 手がかりは 2 つだけ: 第三者の解説の「実用上 1 回の質問は 2,000〜4,000 字程度」（根拠の記載なし。https://fast.io/resources/notebooklm-message-limit/）と、
 * 「長すぎると送信ボタンを押しても何も起きない」という利用者の報告（https://surajkatwal.com.np/note/notebooklm-trick-using-long-prompts-without-hitting-the-query-length-limit/）。
 * 確かめられないので、安全側 = その幅の下限にしている。実機で上限が分かったら、この値と src/shared/README.md・画面の文言（locale.scoutText.ts）を直す。
 */
export const SCOUT_TEXT_CHAT_TARGET_CHARS = 2000;

/** 「小さく直す」にする通数の下限（判定に使う 1 組の送信数。NotebookLM 側の「ルール 2・直し方の判定」と同じ値） */
export const DOC_SMALL_FIX_MIN_SENDS = 30;
/** いちばん多い職種が、文面の送信（直近 1 年）のこの割合に届かなければ「特定の職種に偏らない」 */
export const DOC_MIX_MAX_TOP_SHARE = 0.3;
/** 文面の全体の数字で判定するとき: 中央値のある職種あての送信が、文面の送信のこの割合に届かなければ、実績では判定しない */
export const DOC_MIX_MIN_BENCH_SHARE = 0.5;
/** 職種が分からない受信者の区分（マートの occ_l）。「主な送り先の職種」には数えない */
const UNKNOWN_OCCS: ReadonlySet<string> = new Set(['(未入力)', '不明']);

const int = (n: number): string => Math.round(n).toLocaleString('en-US');
/** 率（%）。分母 0 は「–」 */
export const ratePct = (num: number, den: number): string => (den > 0 ? `${((num / den) * 100).toFixed(1)}%` : '–');
const pct = (r: number): string => `${(r * 100).toFixed(1)}%`;
/** 率を、貼る文面に書く値（0.1% 単位）にそろえる。判定は、書いた値どうしで比べる（行の数字と判定が食い違わないように） */
const shown = (r: number): number => Number((r * 100).toFixed(1));

/** 文字数（貼る文面の長さ。サロゲートペアは 1 文字） */
export const scoutTextChars = (s: string): number => Array.from(s).length;

const EN_WORD_NOISE_RE = /https?:\/\/\S+|www\.\S+|\[メールアドレス\]|\[電話番号\]|\[会員ID\]/g;
const EN_WORD_RE = /[A-Za-z][A-Za-z'’-]*/g;
/**
 * 英語の語数（URL・伏せ字を除いた、英字で始まる語の数）。
 * NotebookLM 側のルールの根拠を集計したスクリプト（上の文書のフォルダの scripts/textfeat.py の en_words）と同じ数え方。片方だけ変えない
 */
export const enWordCount = (text: string): number => text.replace(EN_WORD_NOISE_RE, ' ').match(EN_WORD_RE)?.length ?? 0;

/** 職種の中央値と比べた判定（一覧の「中央値を下回る職種」用）。送信が少ない・中央値が無い（職種が未入力 / 不明）ときは null */
export function benchVerdict(sends: number, replies: number, o: Pick<ScoutTextOcc, 'benchRate'> | undefined): 'below' | 'aboveOrEqual' | null {
  if (!o || o.benchRate === null || sends < SCOUT_TEXT_MIN_PAIR_SENDS) return null;
  return replies / sends < o.benchRate ? 'below' : 'aboveOrEqual';
}

/** この文面が中央値を下回っている送り先の職種（その職種あて 10 通以上のものだけ） */
export function belowOccupations(t: Pick<ScoutTextTemplate, 'segments'>, occs: Pick<ScoutTextOcc, 'occ' | 'benchRate'>[]): string[] {
  const by = new Map(occs.map((o) => [o.occ, o]));
  return t.segments.filter((s) => benchVerdict(s.sends, s.replies, by.get(s.occ)) === 'below').map((s) => s.occ);
}

/** 送信がいちばん多い職種（受信者の最終経験職種・大）。職種が未入力 / 不明の受信者は数えない。同数は職種名の順。無ければ null */
export function topOccupation(segments: ScoutTextSegment[]): ScoutTextSegment | null {
  const known = segments.filter((s) => !UNKNOWN_OCCS.has(s.occ) && s.sends > 0).sort((a, b) => b.sends - a.sends || (a.occ < b.occ ? -1 : a.occ > b.occ ? 1 : 0));
  return known[0] ?? null;
}

/** 直し方の判定と、その根拠の 1 組の数字（直近 1 年） */
export interface RewritePlan {
  /** focus = 主な送り先の職種が 1 つある / mix = 特定の職種に偏らない / unknown = 送り先の職種が分からない */
  kind: 'focus' | 'mix' | 'unknown';
  /** 主な送り先の職種（focus のときだけ） */
  occ: string | null;
  /** small = 小さく直す / rebuild = 組み直す */
  mode: 'small' | 'rebuild';
  /**
   * 判定に使った 1 組: occ = 主な職種あての数字 × その職種の中央値 / whole = 文面の全体の数字 × 送り先の職種の構成でならした中央値。
   * focus でも、主な職種あてが DOC_SMALL_FIX_MIN_SENDS 通未満で、全体では足りていれば whole（取り決め v1.1）
   */
  basis: 'occ' | 'whole';
  /** 判定に使った送信数・興味あり返信数（basis = occ: 主な職種あて、whole: 文面の全体） */
  sends: number;
  replies: number;
  /** 比べた中央値（basis = occ: その職種の中央値、whole: 送り先の職種の構成でならした中央値）。無ければ null */
  bench: number | null;
  /** 主な職種あての送信数（focus で、全体の数字に切り替えたときだけ。「直し方」の行に理由として書く） */
  occSends: number | null;
  /** 実績で判定できずに「組み直す」に倒した理由。実績で判定したときは null */
  reason: 'fewSends' | 'noBench' | 'fewKnown' | 'noOccupation' | null;
}

/**
 * 直し方の判定（直近 1 年の数字で決める。選んでいる期間に左右されない）。
 *  - 主な送り先の職種 = 直近 1 年の送信がいちばん多い職種。文面の送信に占める割合が DOC_MIX_MAX_TOP_SHARE 以上なら focus、未満なら mix
 *  - focus: その職種あての送信が DOC_SMALL_FIX_MIN_SENDS 通以上 かつ 興味あり返信率 ≧ その職種の中央値 → 小さく直す。それ以外 → 組み直す
 *  - focus で、その職種あてが DOC_SMALL_FIX_MIN_SENDS 通未満のとき（取り決め v1.1。2026-12-25）:
 *      文面の全体の送信が DOC_SMALL_FIX_MIN_SENDS 通以上なら、全体の数字 × ならした中央値で判定する（mix と同じ比べ方。「主な送り先の職種」の行は、その職種のまま）。
 *      全体でも足りなければ、実績では判定しない（組み直す）
 *  - mix: 文面の全体の送信が DOC_SMALL_FIX_MIN_SENDS 通以上 かつ 全体の返信率 ≧ 送り先の職種の構成でならした中央値 → 小さく直す。それ以外 → 組み直す
 *    （ならした中央値 = 中央値のある職種あての送信数で重みを付けた、職種の中央値の平均。中央値のある職種あてが送信の DOC_MIX_MIN_BENCH_SHARE に届かなければ判定しない）
 *  - 通数が足りない・比べる中央値が無い・職種が分からないときは、組み直す（reason に理由）
 * 率は、貼る文面に書く値（0.1% 単位）どうしで比べる
 */
export function rewritePlan(t: Pick<ScoutTextTemplate, 'year'>, occs: Pick<ScoutTextOcc, 'occ' | 'benchRate'>[]): RewritePlan {
  const y = t.year;
  const bench = new Map(occs.map((o) => [o.occ, o.benchRate]));
  const top = topOccupation(y.segments);
  const whole = { sends: y.sends, replies: y.replies };
  if (!top || y.sends <= 0) return { kind: 'unknown', occ: null, mode: 'rebuild', basis: 'whole', ...whole, bench: null, occSends: null, reason: 'noOccupation' };
  const judge = (sends: number, replies: number, b: number): RewritePlan['mode'] => (shown(replies / sends) >= shown(b) ? 'small' : 'rebuild');
  /** 文面の全体の数字 × 送り先の職種の構成でならした中央値（全体の送信が DOC_SMALL_FIX_MIN_SENDS 通以上のときに呼ぶ） */
  const byWhole = (): Pick<RewritePlan, 'basis' | 'sends' | 'replies' | 'bench' | 'mode' | 'reason'> => {
    let w = 0;
    let sum = 0;
    for (const s of y.segments) {
      const b = UNKNOWN_OCCS.has(s.occ) ? null : (bench.get(s.occ) ?? null);
      if (b === null || s.sends <= 0) continue;
      w += s.sends;
      sum += s.sends * b;
    }
    const enough = w > 0 && w / y.sends >= DOC_MIX_MIN_BENCH_SHARE;
    const base = { basis: 'whole' as const, ...whole, bench: enough ? sum / w : null };
    if (y.sends < DOC_SMALL_FIX_MIN_SENDS) return { ...base, mode: 'rebuild', reason: 'fewSends' };
    if (!enough) return { ...base, mode: 'rebuild', reason: 'fewKnown' };
    return { ...base, mode: judge(y.sends, y.replies, sum / w), reason: null };
  };
  if (top.sends / y.sends >= DOC_MIX_MAX_TOP_SHARE) {
    const b = bench.get(top.occ) ?? null;
    const base = { kind: 'focus' as const, occ: top.occ, basis: 'occ' as const, sends: top.sends, replies: top.replies, bench: b, occSends: null };
    if (top.sends < DOC_SMALL_FIX_MIN_SENDS) {
      // 主な職種あてでは足りないが、文面の全体では足りている → 全体の数字で判定する（v1.1）
      if (y.sends >= DOC_SMALL_FIX_MIN_SENDS) return { kind: 'focus', occ: top.occ, occSends: top.sends, ...byWhole() };
      return { ...base, mode: 'rebuild', reason: 'fewSends' };
    }
    if (b === null) return { ...base, mode: 'rebuild', reason: 'noBench' };
    return { ...base, mode: judge(top.sends, top.replies, b), reason: null };
  }
  return { kind: 'mix', occ: null, occSends: null, ...byWhole() };
}

/** 貼る文面の文言（NotebookLM 側のカスタム指示がこの語を読む。変えるときは NotebookLM 側の文書と一緒に） */
export const DOC_MODE_JA = { small: '小さく直す', rebuild: '組み直す' } as const;
export const DOC_OCC_MIX_JA = '特定の職種に偏らない';
export const DOC_OCC_UNKNOWN_JA = '不明';
const REASON_JA: Record<NonNullable<RewritePlan['reason']>, string> = {
  fewSends: `送信 ${DOC_SMALL_FIX_MIN_SENDS} 通未満のため、実績では判定しない`,
  noBench: '比べる中央値が無いため、実績では判定しない',
  fewKnown: '職種の分かる送り先が少ないため、実績では判定しない',
  noOccupation: '送り先の職種が分からないため、実績では判定しない',
};

/** 「主な送り先の職種」の行に書く値 */
export const planOccLabel = (p: RewritePlan): string => (p.kind === 'focus' && p.occ ? p.occ : p.kind === 'mix' ? DOC_OCC_MIX_JA : DOC_OCC_UNKNOWN_JA);

/**
 * 「直し方」の行: 判定 + 根拠の 1 組の数字（直近 1 年）。実績で判定できなかったときは、理由を添える。
 * 主な職種あてが少なくて全体の数字に切り替えたとき（v1.1）は、その旨を先に書く:
 *   `小さく直す（直近 1 年: 営業あては 送信 22 通と少ないため、全体で 送信 86 通・興味あり返信率 12.8%、送り先の職種の構成でならした中央値 6.1% と比べた）`
 */
export function planLine(p: RewritePlan): string {
  const nums = `送信 ${int(p.sends)} 通・興味あり返信率 ${ratePct(p.replies, p.sends)}`;
  const reason = p.reason ? `。${REASON_JA[p.reason]}` : '';
  const wholeBench = p.bench === null ? '比べる中央値なし' : `送り先の職種の構成でならした中央値 ${pct(p.bench)}`;
  let inner: string;
  if (p.basis === 'occ') inner = `${p.occ}あて ${nums}、${p.bench === null ? 'この職種の中央値なし' : `この職種の中央値 ${pct(p.bench)}`}${reason}`;
  else if (p.kind === 'focus' && p.occSends !== null) inner = `${p.occ}あては 送信 ${int(p.occSends)} 通と少ないため、全体で ${nums}、${wholeBench}${p.reason ? reason : ' と比べた'}`;
  else inner = `全体で ${nums}、${wholeBench}${reason}`;
  return `- 直し方: ${DOC_MODE_JA[p.mode]}（直近 1 年: ${inner}）`;
}

/**
 * 本文の空白を詰める（文字は変えない）: 改行をそろえ、行末の空白を落とし、2 行以上続く空行を 1 行にし、前後の空行を落とす。
 * 文・記号・行の並びは変えない
 */
export function tidyBody(body: string): string {
  return body
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((l) => l.replace(/[ \t\u3000]+$/u, ''))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/^\n+|\n+$/g, '');
}

/** 件名を 1 行にしたもの（空白の並びは 1 つに、前後の空白は落とす。空なら空文字） */
const subjectText = (s: string | null): string => (s ?? '').replace(/\s+/g, ' ').trim();
/** 件名が無いときの書き方（「件名:」の行と、「元の件名の長さ」の行のかっこの中） */
export const DOC_NO_SUBJECT_JA = '（件名なし）';
/** 貼る文面に出す件名（空なら「（件名なし）」） */
const subjectLine = (s: string | null): string => subjectText(s) || DOC_NO_SUBJECT_JA;

/**
 * 「元の件名の長さ」に書く値: 貼る文面に出す件名（1 行にして前後の空白を除いたもの）の字数。言語によらず字数（NotebookLM 側のルール 3 の件名の数え方と同じ）。
 * 件名が無いときは「0 字（件名なし）」
 */
export function subjectLengthLabel(subject: string | null): string {
  const s = subjectText(subject);
  return s ? `${int(scoutTextChars(s))} 字` : `0 字${DOC_NO_SUBJECT_JA}`;
}

/** 「元の本文の長さ」に書く値: 英語は語数、それ以外（日本語・併記・その他）は字数（空白を詰めた本文 = 貼る本文の字数） */
export function bodyLengthLabel(lang: ScoutLang, tidiedBody: string): string {
  return lang === 'en' ? `${int(enWordCount(tidiedBody))} 語` : `${int(scoutTextChars(tidiedBody))} 字`;
}

export interface ScoutTextChatOptions {
  /** 載せる文面の ID（応答の templates[].key）。1 つだけ */
  key: string;
}

/** 貼る文面の 1 行目（依頼） */
export const DOC_REQUEST_LINE = 'このスカウト文面を、ノートブックのルールに沿って添削・書き直してください。';

/**
 * 情報の行（6 行）。上限の判定（「上限以内」など）・業界のグループは書かない（上限の値・業界の対応表は NotebookLM 側だけが持つ）。
 * 「直し方」の行は、必ず「- 直し方: 小さく直す（」か「- 直し方: 組み直す（」で始まる（NotebookLM 側のカスタム指示は、最初の語に従う。かっこの中は読むだけ）
 */
function infoLines(res: ScoutTextResponse, t: ScoutTextTemplate, body: string): string[] {
  const lang = detectScoutLang(t.subject, t.body);
  const plan = rewritePlan(t, res.occupations);
  return [
    `- 送信元の業界: ${res.company.industry?.trim() || '不明'}`,
    `- 主な送り先の職種: ${planOccLabel(plan)}`,
    `- 元の文面の言語: ${SCOUT_LANG_JA[lang]}`,
    `- 元の件名の長さ: ${subjectLengthLabel(t.subject)}`,
    `- 元の本文の長さ: ${bodyLengthLabel(lang, body)}`,
    planLine(plan),
  ];
}

/** 情報の行（6 行）+ 件名。本文の手前まで */
const headLines = (res: ScoutTextResponse, t: ScoutTextTemplate, body: string): string[] => [...infoLines(res, t, body), '', `件名: ${subjectLine(t.subject)}`, '', '本文:'];

/**
 * NotebookLM のチャットに貼る文面（取り決め v1.1）: 依頼 1 行 + 情報 6 行 + 件名 + 本文。
 * 指示・ルール・出力の形は書かない（NotebookLM の側に置く）。本文はいちばん最後に置き、切らない。
 * その ID の文面が応答に無ければ空文字（添削するものが無い）
 */
export function buildScoutTextChat(res: ScoutTextResponse, opts: ScoutTextChatOptions): string {
  const t = res.templates.find((x) => x.key === opts.key);
  if (!t) return '';
  const body = tidyBody(t.body);
  return `${[DOC_REQUEST_LINE, '', ...headLines(res, t, body), body].join('\n')}\n`;
}

/**
 * 2 回に分けて貼るときの文言。
 * **分けて貼るのは「次の手」**（2026-12-25。分けて貼ると、添削がうまくいかないことが多かった = NotebookLM 側の検証）。画面は、目安を超えていても、まず分けずに貼ってもらい、送信できなかったときだけ分けてもらう。
 * **NotebookLM 側のカスタム指示が、この文言（「（1/2）」「まだ添削しないでください」「（2/2）」）を読んで、1 回目では添削せずに待つ。変えるときは NotebookLM 側の文書と一緒に**
 */
export const DOC_SPLIT = {
  /** 1 回目の 1 行目（依頼の行の代わり） */
  head1: 'このスカウト文面を、2 回に分けて貼ります（1/2）。',
  /** 1 回目の最後 */
  tail1: '（1/2）続きを次に貼ります。まだ添削しないでください。',
  /** 2 回目の 1 行目 */
  head2: '（2/2）前の続きです。',
  /** 2 回目の、本文の続きの見出し */
  body2: '本文（続き）:',
  /** 2 回目の最後 */
  tail2: '以上です。ノートブックのルールに沿って添削・書き直してください。',
} as const;

/** 併記の文面の「言語の境目」とみなす下限: 日本語の文のこの割合以上が片方に、英語の文のこの割合以上がもう片方に入る位置 */
export const DOC_SPLIT_LANG_MIN_SEP = 0.9;

/**
 * 貼る文面を 2 回ぶんに分ける（[1 回目, 2 回目]）。分けられなければ（本文が 1 行だけ・その ID が無い）null。
 *  - 1 回目 = 「2 回に分けて貼ります（1/2）」+ 情報 6 行 + 件名 + 本文の前半 + 「（1/2）続きを次に貼ります。まだ添削しないでください。」
 *  - 2 回目 = 「（2/2）前の続きです。」+ **情報 6 行（1 回目と同じ行）** + 本文の後半 + 「以上です。ノートブックのルールに沿って添削・書き直してください。」
 *    （2 回目にも情報の行を書くのは、1 回目の言語・直し方を落とさせないため）
 * 切る位置は行の境目だけ（文・行の途中では切らない。本文の文字は変えない）。選び方:
 *   ① 2 回ぶんとも目安（SCOUT_TEXT_CHAT_TARGET_CHARS）に収まる位置
 *   → ② 併記の文面は、言語の境目（日本語の部分と英語の部分の間。DOC_SPLIT_LANG_MIN_SEP。いちばんきれいに分かれる位置）
 *   → ③ 段落の境目（空行の直後）→ ④ 長いほうが短くなる位置（= まん中に近い）の順に優先する。
 *   どの位置でも目安に収まらないときは、長いほうがいちばん短くなる位置（同じなら 言語の境目 → 段落の境目）。
 * 3 回以上には分けない（本文が特に長い文面は、分けても目安を超える。画面がその旨を出す）
 */
export function splitScoutTextChat(res: ScoutTextResponse, opts: ScoutTextChatOptions): [string, string] | null {
  const t = res.templates.find((x) => x.key === opts.key);
  if (!t) return null;
  const body = tidyBody(t.body);
  const lines = body.split('\n');
  const info = infoLines(res, t, body).join('\n');
  const head = [DOC_SPLIT.head1, '', ...headLines(res, t, body)].join('\n');
  const part = (i: number): [string, string] | null => {
    const a = lines.slice(0, i).join('\n').replace(/\n+$/, '');
    const b = lines.slice(i).join('\n').replace(/^\n+/, '');
    if (!a.trim() || !b.trim()) return null;
    return [`${head}\n${a}\n\n${DOC_SPLIT.tail1}\n`, `${DOC_SPLIT.head2}\n\n${info}\n\n${DOC_SPLIT.body2}\n${b}\n\n${DOC_SPLIT.tail2}\n`];
  };
  const sep = langSeparation(t, lines);
  const bestSep = Math.max(0, ...sep);
  let best: { parts: [string, string]; fits: boolean; lang: boolean; para: boolean; max: number } | null = null;
  for (let i = 1; i < lines.length; i++) {
    // 空行の直前では切らない（空行の直後 = 段落の頭で切る）
    if (lines[i] === '') continue;
    const parts = part(i);
    if (!parts) continue;
    const max = Math.max(scoutTextChars(parts[0]), scoutTextChars(parts[1]));
    const c = { parts, fits: max <= SCOUT_TEXT_CHAT_TARGET_CHARS, lang: bestSep >= DOC_SPLIT_LANG_MIN_SEP && sep[i] === bestSep, para: lines[i - 1] === '', max };
    // どちらも収まる候補どうし: 言語の境目 → 段落の境目 → 長いほうが短い。どちらも収まらない候補どうし: 長いほうが短い → 言語の境目 → 段落の境目
    const better =
      !best ||
      (c.fits !== best.fits
        ? c.fits
        : c.fits
          ? c.lang !== best.lang
            ? c.lang
            : c.para !== best.para
              ? c.para
              : c.max < best.max
          : c.max !== best.max
            ? c.max < best.max
            : c.lang !== best.lang
              ? c.lang
              : c.para && !best.para);
    if (better) best = c;
  }
  return best?.parts ?? null;
}

/**
 * 併記の文面で、行 i の前で切ったときに、2 つの言語がどれだけきれいに分かれるか（0〜1。i ごと）。
 * = max( min(日本語の文のうち前半にある割合, 英語の文のうち後半にある割合), min(英語…前半, 日本語…後半) )。
 * 併記でない文面・どちらかの文が無い文面は、すべて 0（言語の境目は無い）。文の量の数え方は、言語の判定と同じ（scoutLineProse）
 */
function langSeparation(t: Pick<ScoutTextTemplate, 'subject' | 'body'>, lines: string[]): number[] {
  const out = new Array<number>(lines.length + 1).fill(0);
  if (detectScoutLang(t.subject, t.body) !== 'mixed') return out;
  const prose = lines.map(scoutLineProse);
  const jaT = prose.reduce((a, p) => a + p.ja, 0);
  const enT = prose.reduce((a, p) => a + p.en, 0);
  if (jaT === 0 || enT === 0) return out;
  let ja = 0;
  let en = 0;
  for (let i = 1; i < lines.length; i++) {
    ja += prose[i - 1].ja;
    en += prose[i - 1].en;
    out[i] = Math.max(Math.min(ja / jaT, (enT - en) / enT), Math.min(en / enT, (jaT - ja) / jaT));
  }
  return out;
}
