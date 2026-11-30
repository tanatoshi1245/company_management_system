import type { Ctx } from '../types';
import { splitLangPath, type Lang } from '../../shared/i18n/lang';
import { notAllowedMessage } from './allowlist';

const esc = (t: string) => t.replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]!);

/** パス（クエリ付きでもよい）が英語ページ（`/en` または `/en/...`）か */
const isEnPath = (path: string | null | undefined): boolean => Boolean(path) && splitLangPath(path!.split(/[?#]/)[0]).lang === 'en';

/**
 * ログイン系のページの言語をリクエストごとに決める（Worker は言語の状態を持たない。`getLang()` は使わない）。順に:
 *   1. 行き先のパス（`/auth/login?return=` の値、state Cookie の returnTo、画面のリクエストならそのパス）が `/en` で始まる → 英語
 *   2. 同一オリジンの Referer のパスが `/en` で始まる → 英語
 *   3. それ以外 → 日本語
 * 入力は 2 つの固定の言語のどちらかを選ぶためだけに使い、ページには出さない。
 */
export function pageLang(c: Ctx, target?: string | null): Lang {
  if (isEnPath(target)) return 'en';
  const referer = c.req.header('referer');
  if (referer) {
    try {
      const ref = new URL(referer);
      if (ref.origin === new URL(c.req.url).origin && isEnPath(ref.pathname)) return 'en';
    } catch {
      // 壊れた Referer は無視する
    }
  }
  return 'ja';
}

const ja = {
  appName: '契約企業マネジメント',
  retry: 'Google でログインし直す',
  /** やり直しのリンク先。英語はログイン後に英語のトップへ戻る（固定の値。利用者の入力は入れない） */
  retryHref: '/auth/login',
  notConfigured: { title: 'ログインの設定が完了していません', message: '管理者に連絡してください。' },
  cancelled: { title: 'Google ログインが中断されました', message: (oauthError: string) => `Google から ${oauthError} が返されました。` },
  stateMismatch: { title: 'ログインの状態が一致しません', message: '時間切れ（10 分）か、別のブラウザで開いた可能性があります。もう一度ログインしてください。' },
  failed: { title: 'Google ログインに失敗しました', message: 'もう一度お試しください。繰り返す場合は管理者に連絡してください。' },
  notAllowed: { title: '閲覧できません', message: (email: string) => `${email} ではこのアプリを閲覧できません。${notAllowedMessage()}` },
  /** 画面のパスに返すテキスト応答（HTML ではない 401 / 403 / 503）の文。日本語は呼び出し側の文をそのまま使う */
  plain: {} as Record<string, string>,
};

const en: typeof ja = {
  appName: 'Client Company Management',
  retry: 'Sign in with Google again',
  retryHref: '/auth/login?return=%2Fen',
  notConfigured: { title: 'Sign-in is not fully configured', message: 'Please contact your administrator.' },
  cancelled: { title: 'Google sign-in was interrupted', message: (oauthError) => `Google returned ${oauthError}.` },
  stateMismatch: { title: 'The sign-in state does not match', message: 'It may have timed out (10 minutes) or been opened in a different browser. Please sign in again.' },
  failed: { title: 'Google sign-in failed', message: 'Please try again. If this keeps happening, contact your administrator.' },
  notAllowed: { title: 'You do not have access', message: (email) => `${email} cannot view this app. Sign in again with your company account, or contact your administrator.` },
  plain: {
    authConfig: 'Sign-in is not fully configured. Please contact your administrator',
    noSession: 'Please sign in',
    notAllowed: 'This account cannot view this app. Sign in again with your company account, or contact your administrator',
  },
};

/** ログイン系のページの文言（その言語の辞書）。値を埋め込む文は関数 */
export const authText = (lang: Lang): typeof ja => (lang === 'en' ? en : ja);

/** 画面のパスへのテキスト応答の文（code → その言語の文）。日本語・英語版の無い code は fallback（呼び出し側の日本語の文）のまま */
export const authPlainMessage = (lang: Lang, code: string, fallback: string): string => authText(lang).plain[code] ?? fallback;

/** ログイン系の簡単な HTML ページ（エラー表示とやり直しのリンク）。構成のヒントになる名前（Secret 名・許可ドメイン）は出さない */
export function authPage(c: Ctx, status: 400 | 401 | 403 | 503, lang: Lang, title: string, message: string, retry = true): Response {
  const t = authText(lang);
  const html = `<!doctype html><html lang="${lang === 'en' ? 'en' : 'ja'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)} | ${esc(t.appName)}</title>
<style>body{font-family:system-ui,-apple-system,"Noto Sans JP",sans-serif;background:#F6F3F2;color:#1B1C1C;margin:0;padding:48px 16px}main{max-width:560px;margin:0 auto;background:#fff;border:1px solid #E0E0E0;padding:28px 32px}h1{font-size:18px;margin:0 0 12px;color:#000066}p{line-height:1.6;margin:0 0 12px}a.btn{display:inline-block;margin-top:8px;padding:8px 16px;border:1px solid #000066;color:#000066;text-decoration:none;font-weight:600}</style></head>
<body><main><h1>${esc(title)}</h1><p>${esc(message)}</p>${retry ? `<a class="btn" href="${esc(t.retryHref)}">${esc(t.retry)}</a>` : ''}</main></body></html>`;
  return c.html(html, status);
}
