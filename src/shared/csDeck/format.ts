import { trvIn } from '../i18n/values';
import type { CsDeckLang } from './schema';

/**
 * スライドの中の、数・日付・値の書き方（スライドの言語ごと）。画面の表示言語（getLang）には左右されない:
 * 日本語の画面で、英語のスライドを作ることがあるため。
 */
const NF: Record<CsDeckLang, Intl.NumberFormat> = { ja: new Intl.NumberFormat('ja-JP', { maximumFractionDigits: 1 }), en: new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 }) };
export const dNum = (lang: CsDeckLang, v: number): string => NF[lang].format(v);

const MONTHS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const mon = (ym: string) => Number(ym.slice(5, 7));

/** "2026-11" → "2026年11月" / "Nov 2026" */
export const dYm = (lang: CsDeckLang, ym: string): string => (lang === 'en' ? `${MONTHS_EN[mon(ym) - 1]} ${ym.slice(0, 4)}` : `${ym.slice(0, 4)}年${mon(ym)}月`);
/** "2026-11" → "11月" / "Nov" */
export const dMonth = (lang: CsDeckLang, ym: string): string => (lang === 'en' ? MONTHS_EN[mon(ym) - 1] : `${mon(ym)}月`);
/** "2026-11-05" → "2026年11月5日" / "Nov 5, 2026" */
export const dYmd = (lang: CsDeckLang, ymd: string): string => (lang === 'en' ? `${MONTHS_EN[mon(ymd) - 1]} ${Number(ymd.slice(8, 10))}, ${ymd.slice(0, 4)}` : `${ymd.slice(0, 4)}年${mon(ymd)}月${Number(ymd.slice(8, 10))}日`);
/** "2026-11-05" → "11/5"（表の中の短い日付） */
export const dMd = (ymd: string): string => `${mon(ymd)}/${Number(ymd.slice(8, 10))}`;

/** 率（0.123 → "12.3%"）。分母が無いときは「–」 */
export const dPct = (num: number, den: number, digits = 1): string => (den > 0 ? `${((num / den) * 100).toFixed(digits)}%` : '–');
/** 円（税抜で扱う） */
export const dYen = (lang: CsDeckLang, v: number): string => (lang === 'en' ? `¥${NF.en.format(Math.round(v))}` : `${NF.ja.format(Math.round(v))} 円`);

/** データの値（都道府県・レベル・年代など）を、スライドの言語の表示名にする */
export const dValue = (lang: CsDeckLang, value: string): string => trvIn(value, lang);
