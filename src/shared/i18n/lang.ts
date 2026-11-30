/**
 * 表示言語（日本語 / 英語）。URL の先頭が `/en` のとき英語（`/en/companies/123` など。それ以外は日本語）。
 *
 * 今の言語はモジュールの変数で持ち、文言・書式の関数（`byLang`、`src/app/lib/format.ts`、`fmtMonth*`、各 feature の `locale.ts`）が描画のたびに読む。
 * 言語を切り替えると App が `key={lang}` で全体を描き直すので、コンポーネントは購読しなくてよい。
 * Worker は言語を持たない（API の値は日本語のまま返し、画面側で表示名に直す）。
 */
export const LANGS = ['ja', 'en'] as const;
export type Lang = (typeof LANGS)[number];

let current: Lang = 'ja';

export function getLang(): Lang {
  return current;
}

export function setLang(l: Lang): void {
  current = l;
}

/** 今の言語の値を選ぶ */
export function byLang<T>(ja: T, en: T): T {
  return current === 'en' ? en : ja;
}

const EN_PREFIX = '/en';

/** URL のパス → 言語とアプリ内のパス（`/en/companies/1` → en + `/companies/1`、`/en` → en + `/`） */
export function splitLangPath(pathname: string): { lang: Lang; path: string } {
  if (pathname === EN_PREFIX || pathname.startsWith(`${EN_PREFIX}/`)) return { lang: 'en', path: pathname.slice(EN_PREFIX.length) || '/' };
  return { lang: 'ja', path: pathname || '/' };
}

/** アプリ内のパス（クエリ付きでもよい）→ その言語の URL。英語は先頭に `/en` を付ける。`/auth/*`・`/api/*`・外部 URL はそのまま */
export function withLangPath(to: string, lang: Lang = current): string {
  if (!to.startsWith('/') || to.startsWith('//') || to.startsWith('/auth/') || to.startsWith('/api/')) return to;
  const i = to.search(/[?#]/);
  const path = i === -1 ? to : to.slice(0, i);
  const rest = i === -1 ? '' : to.slice(i);
  const bare = splitLangPath(path).path;
  return lang === 'en' ? `${EN_PREFIX}${bare === '/' ? '' : bare}${rest}` || EN_PREFIX : `${bare}${rest}`;
}
