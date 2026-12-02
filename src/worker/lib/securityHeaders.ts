import type { MiddlewareHandler } from 'hono';

/** CSP ほかのセキュリティヘッダ（セキュリティ要件 §2.2）。フォントは @fontsource で同梱するので外部 CDN は許可しない。CORS ヘッダは出さない（同一オリジンのみ） */
export const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  // data: は、小さなフォント（ビルドが CSS に埋め込む）と、PDF の作成（スライドを画像にするとき、使う文字だけのフォントを埋め込む。features/csDeck/pdf・features/ai/report/pdf）のため。外部の CDN は許可しない
  "font-src 'self' data:",
  "connect-src 'self'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self' https://accounts.google.com",
  "object-src 'none'",
].join('; ');

export const SECURITY_HEADERS: Record<string, string> = {
  'Content-Security-Policy': CSP,
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Frame-Options': 'DENY',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
};

export const securityHeaders: MiddlewareHandler = async (c, next) => {
  await next();
  // ASSETS.fetch の応答はヘッダが immutable なので作り直す
  const res = new Response(c.res.body, c.res);
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) res.headers.set(k, v);
  c.res = res;
};
