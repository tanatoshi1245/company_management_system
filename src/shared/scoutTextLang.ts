/**
 * スカウト文面の言語の判定: 日本語 / 英語 / 日本語と英語の併記 / その他。
 * NotebookLM に貼る文面の「元の文面の言語」に書く（書き直した文面を元と同じ言語で出させるため。NotebookLM の側はこの行に従う）。画面の一覧にも同じ結果を出す。
 *
 * 文字の割合ではなく「文として書かれている量」で比べる。日本語の文面にも URL・社名・職種名（Python / AWS など）の英字が入り、
 * 英語の文面にも署名の社名・住所の漢字やカタカナが入るので、文字の割合だけでは分けられない。
 *
 * 規則（tests/shared/scoutTextLang.test.ts が固定する）:
 *  0. **本文で決める。** 件名を使うのは、本文で決まらないときだけ（件名だけ日本語・本文は中国語、件名「Re:」・本文は日本語、のような文面を取り違えないため。2026-12-25）
 *     - 本文に数えられる文字が 1 つも無い → 件名で決める
 *     - 本文の英語の割合が境目（LANG_JA_MAX_SHARE・LANG_EN_MIN_SHARE）から LANG_SUBJECT_TIE_BAND 以内 → 件名 + 本文で数え直す（日本語と英語を併記した文面で、英語の側が箇条書きばかりのとき、本文だけでは境目の少し下になるため）
 *  1. NFKC にそろえ、URL・メールアドレス・伏せ字（[メールアドレス] [電話番号] [会員ID]）を外す
 *  2. 行ごとに数える
 *     - 日本語の文の量 = ひらがなを含む行の、かな・漢字の数（ひらがなの無い行 = 社名・住所・見出しだけの行は数えない）
 *     - 英語の文の量   = ひらがなを含まず、英単語（2 文字以上）が LANG_EN_LINE_MIN_WORDS 語以上あり、文を作る語（the / we / you / is など。EN_FUNCTION_WORDS）を
 *                        1 つ以上含む行の、英字の数（署名の氏名・役職・住所・技術用語の並びの行は数えない）
 *  3. その他（日本語でも英語でもない）とするもの
 *     - かな・漢字・英字以外の文字（タイ文字・アラビア文字・キリル文字・ハングル・デーヴァナーガリーなど）が、かな・漢字・英字のどちらよりも多い
 *     - ひらがなが 1 つも無く、漢字が LANG_OTHER_MIN_HAN 文字以上あって、漢字 × LANG_JA_CHAR_WEIGHT が英字より多い（中国語など）
 *     - 英字が LANG_NON_EN_MIN_LATIN 文字以上あるのに、英語の文の量がその LANG_NON_EN_MAX_EN_SHARE 未満（英字で書く英語以外の言語。スワヒリ語・ベトナム語など）
 *  4. 日本語の文の量 × LANG_JA_CHAR_WEIGHT が、英字の数の LANG_JA_MIN_VS_LATIN 未満なら、日本語の文は無いものとして扱う（英字の文面の中に、日本語が括弧の中の 1 か所だけ、のような文面を日本語にしない）
 *  5. 英語の割合 = 英語の文の量 ÷（英語の文の量 + 日本語の文の量 × LANG_JA_CHAR_WEIGHT）。日本語 1 文字は英字 2 文字ぶんとして比べる
 *     - LANG_EN_MIN_SHARE 以上 → 英語、LANG_JA_MAX_SHARE 以下 → 日本語、その間 → 併記
 *  6. どちらの文も無い短い文面は、文字の数（かな・漢字 × LANG_JA_CHAR_WEIGHT と英字）の多いほう。本文にも件名にも数えられる文字が無ければ その他
 *
 * 分からないこと: 英語の文を作る語（the / to / is など）とつづりが同じ語の多い言語は、英語と判定することがある。
 */
export type ScoutLang = 'ja' | 'en' | 'mixed' | 'other';

/** 英語の文として数える行の、英単語の数の下限（これ未満の行 = 名前・ラベル・技術用語の並びは数えない） */
export const LANG_EN_LINE_MIN_WORDS = 4;
/** 日本語 1 文字を英字何文字ぶんとして比べるか */
export const LANG_JA_CHAR_WEIGHT = 2;
/** 英語の割合がこれ以上なら英語 */
export const LANG_EN_MIN_SHARE = 0.8;
/** 英語の割合がこれ以下なら日本語 */
export const LANG_JA_MAX_SHARE = 0.2;
/** ひらがなの無い文面を中国語など（その他）とみなす、漢字の数の下限（社名・住所だけの短い文面を その他 にしない） */
export const LANG_OTHER_MIN_HAN = 20;
/** 日本語の文の量 × LANG_JA_CHAR_WEIGHT が、英字の数のこの割合に届かなければ、日本語の文は無いものとして扱う */
export const LANG_JA_MIN_VS_LATIN = 0.2;
/** 英字がこの文字数以上あるのに、英語の文の量が英字の LANG_NON_EN_MAX_EN_SHARE 未満なら、英語以外の言語（その他）とみなす */
export const LANG_NON_EN_MIN_LATIN = 100;
export const LANG_NON_EN_MAX_EN_SHARE = 0.2;
/** 本文の英語の割合が、境目（LANG_JA_MAX_SHARE・LANG_EN_MIN_SHARE）からこの幅の中にあるときは、件名も足して数え直す */
export const LANG_SUBJECT_TIE_BAND = 0.05;

const URL_RE = /(?:https?:\/\/|www\.)[^\s<>"'）)」』】]+/gi;
const MAIL_RE = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
const MASK_RE = /\[(?:メールアドレス|電話番号|会員ID)\]/g;
const HIRAGANA_RE = /[\u3041-\u3096]/g;
const KANA_RE = /[\u3041-\u3096\u30A1-\u30FA\u30FC]/g;
const HAN_RE = /[\u3400-\u4DBF\u4E00-\u9FFF\u3005]/g;
/** かな・漢字・英字以外の文字（タイ文字・アラビア文字・キリル文字・ハングルなど。長音記号などの共通の記号は入らない） */
const FOREIGN_RE = /[^\p{Script=Latin}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}\p{Script=Common}\p{Script=Inherited}\P{L}]/gu;
const LATIN_RE = /[A-Za-z]/g;
const WORD_RE = /[A-Za-z][A-Za-z'’-]+/g;
/** 英語の文を作る語（冠詞・代名詞・be 動詞・助動詞など）。社名・住所・役職に出やすい前置詞（of / in / at など）は入れない */
const EN_FUNCTION_WORDS = new Set(['the', 'a', 'an', 'to', 'is', 'are', 'be', 'am', 'we', 'you', 'our', 'your', 'my', 'this', 'that', 'will', 'would', 'can', 'have', 'has', 'with', 'for', 'and', 'or', 'if', 'as', 'it', 'us', 'please', 'not']);

const count = (s: string, re: RegExp): number => s.match(re)?.length ?? 0;

/** 英語の文の行か（英単語が LANG_EN_LINE_MIN_WORDS 語以上 + 文を作る語が 1 つ以上）。"I" は 1 文字なので単語の数には入らない */
function isEnglishSentence(line: string): boolean {
  const words = line.match(WORD_RE) ?? [];
  return words.length >= LANG_EN_LINE_MIN_WORDS && (words.some((w) => EN_FUNCTION_WORDS.has(w.toLowerCase())) || /\b(?:a|I)\b/.test(line));
}

export interface ScoutLangStats {
  lang: ScoutLang;
  /** 日本語の文の量（ひらがなを含む行のかな・漢字の数） */
  jaProse: number;
  /** 英語の文の量（英語の文の行の英字の数） */
  enProse: number;
  /** 英語の割合（0〜1）。どちらの文も無ければ null */
  enShare: number | null;
}

interface Counts { jaProse: number; enProse: number; kana: number; hiragana: number; han: number; latin: number; foreign: number }

/** 数える前の下ごしらえ: 全角の英字を半角にし、URL・メールアドレス・伏せ字を外す */
const cleanText = (raw: string): string => raw.normalize('NFKC').replace(URL_RE, ' ').replace(MAIL_RE, ' ').replace(MASK_RE, ' ');
/** 下ごしらえ済みの 1 行の、文の量: ひらがなを含む行 = 日本語の文（かな・漢字の数）、英語の文の行 = 英字の数 */
const lineProse = (line: string): { ja: number; en: number } =>
  count(line, HIRAGANA_RE) > 0 ? { ja: count(line, KANA_RE) + count(line, HAN_RE), en: 0 } : isEnglishSentence(line) ? { ja: 0, en: count(line, LATIN_RE) } : { ja: 0, en: 0 };

/**
 * 1 行ぶんの文の量（言語の判定と同じ数え方）。併記の文面を、言語の境目で 2 回に分けるときに使う（scoutTextDoc.ts の splitScoutTextChat）
 */
export const scoutLineProse = (rawLine: string): { ja: number; en: number } => lineProse(cleanText(rawLine));

function countText(raw: string): Counts {
  const text = cleanText(raw);
  let jaProse = 0;
  let enProse = 0;
  for (const line of text.split('\n')) {
    const p = lineProse(line);
    jaProse += p.ja;
    enProse += p.en;
  }
  return { jaProse, enProse, kana: count(text, KANA_RE), hiragana: count(text, HIRAGANA_RE), han: count(text, HAN_RE), latin: count(text, LATIN_RE), foreign: count(text, FOREIGN_RE) };
}

/** 数えた結果 → 判定。数えられる文字が 1 つも無ければ null（決まらない） */
function decide(c: Counts): Pick<ScoutLangStats, 'lang' | 'enShare'> | null {
  const jk = c.kana + c.han;
  if (jk === 0 && c.latin === 0 && c.foreign === 0) return null;
  const other = { lang: 'other' as const, enShare: null };
  // タイ文字・アラビア文字・キリル文字・ハングルなどが、かな・漢字・英字のどちらよりも多い
  if (c.foreign * LANG_JA_CHAR_WEIGHT > Math.max(c.latin, jk * LANG_JA_CHAR_WEIGHT)) return other;
  // 中国語など（ひらがなが無く漢字が多い）
  if (c.hiragana === 0 && c.han >= LANG_OTHER_MIN_HAN && c.han * LANG_JA_CHAR_WEIGHT > c.latin) return other;
  // 英字の文面: 英語の文がほとんど無ければ、英語以外の言語
  const latinText = (): Pick<ScoutLangStats, 'lang' | 'enShare'> => (c.latin >= LANG_NON_EN_MIN_LATIN && c.enProse < c.latin * LANG_NON_EN_MAX_EN_SHARE ? other : { lang: 'en', enShare: c.enProse > 0 ? 1 : null });
  // 日本語の文が、英字に比べてごく少ないときは、無いものとして扱う
  const jaWeak = c.jaProse * LANG_JA_CHAR_WEIGHT < c.latin * LANG_JA_MIN_VS_LATIN;
  const jaProse = jaWeak ? 0 : c.jaProse;
  if (jaProse === 0 && c.enProse === 0) {
    const ja = c.kana > 0 ? jk * LANG_JA_CHAR_WEIGHT : 0;
    return ja > 0 && ja >= c.latin ? { lang: 'ja', enShare: null } : c.latin > 0 ? latinText() : jk > 0 ? { lang: 'ja', enShare: null } : other;
  }
  if (jaProse === 0) return latinText();
  const enShare = c.enProse / (c.enProse + jaProse * LANG_JA_CHAR_WEIGHT);
  return { lang: enShare >= LANG_EN_MIN_SHARE ? 'en' : enShare <= LANG_JA_MAX_SHARE ? 'ja' : 'mixed', enShare };
}

/** 判定と、その根拠の数（テスト・検証用）。本文で決め、本文で決まらないとき（文字が無い / 境目の近く）だけ件名を使う */
export function scoutLangStats(subject: string | null | undefined, body: string): ScoutLangStats {
  const b = countText(body);
  const fromBody = decide(b);
  if (!fromBody) {
    const s = countText(subject ?? '');
    return { ...(decide(s) ?? { lang: 'other', enShare: null }), jaProse: s.jaProse, enProse: s.enProse };
  }
  const sh = fromBody.enShare;
  const nearEdge = sh !== null && sh > 0 && sh < 1 && Math.min(Math.abs(sh - LANG_JA_MAX_SHARE), Math.abs(sh - LANG_EN_MIN_SHARE)) <= LANG_SUBJECT_TIE_BAND;
  if (nearEdge && subject?.trim()) {
    const all = countText(`${subject}\n${body}`);
    const r = decide(all);
    if (r && r.lang !== 'other' && r.enShare !== null) return { ...r, jaProse: all.jaProse, enProse: all.enProse };
  }
  return { ...fromBody, jaProse: b.jaProse, enProse: b.enProse };
}

/** 件名・本文 → 言語 */
export function detectScoutLang(subject: string | null | undefined, body: string): ScoutLang {
  return scoutLangStats(subject, body).lang;
}

/** NotebookLM に貼る文面に書く言語の名前（日本語だけ。NotebookLM のソースが日本語のため） */
export const SCOUT_LANG_JA: Record<ScoutLang, string> = { ja: '日本語', en: '英語', mixed: '日本語と英語の併記', other: 'その他（日本語・英語以外）' };
