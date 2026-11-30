import { describe, expect, it, vi } from 'vitest';
import app from '../../src/worker/index';
import { signPayload, STATE_COOKIE, verifyPayload, type StatePayload } from '../../src/worker/auth/google';
import { baseEnv, ctx, googleEnv, SECRET } from '../helpers/env';
import { sessionCookie } from '../helpers/login';

// /auth/callback の 403（許可リスト外）まで進めるため、Google とのやりとりだけ差し替える（state の照合・許可リスト・ページの生成は本物）
const mockIdentity = vi.hoisted(() => ({ email: 'x@gmail.com' }));
vi.mock('../../src/worker/auth/google', async (importOriginal) => {
  const orig = await importOriginal<typeof import('../../src/worker/auth/google')>();
  return { ...orig, exchangeCode: vi.fn(async () => 'id-token'), verifyGoogleIdToken: vi.fn(async () => ({ email: mockIdentity.email, sub: 'sub-1' })) };
});

const JA = /[ぁ-んァ-ヶ一-龠]/;

/** 署名済みの state Cookie（/auth/login を通った状態を作る） */
async function stateCookie(returnTo: string, state = 'st-1'): Promise<string> {
  const payload: StatePayload = { kind: 'state', state, verifier: 'verifier', returnTo, exp: Math.floor(Date.now() / 1000) + 600 };
  return `${STATE_COOKIE}=${await signPayload(payload, SECRET)}`;
}

describe('ログイン系のページの言語（/en/... は英語、既定は日本語）', () => {
  it('/auth/login（設定不足の 503）: return が /en で始まれば英語、無ければ日本語', async () => {
    const en = await app.fetch(new Request('https://x/auth/login?return=%2Fen%2Ftargets'), baseEnv, ctx);
    expect(en.status).toBe(503);
    expect(en.headers.get('content-type')).toContain('text/html');
    const enHtml = await en.text();
    expect(enHtml).toContain('<html lang="en">');
    expect(enHtml).toContain('<title>Sign-in is not fully configured | Client Company Management</title>');
    expect(enHtml).toContain('Please contact your administrator.');
    expect(enHtml).not.toMatch(JA);
    expect(enHtml).not.toContain('GOOGLE_CLIENT_ID');

    const ja = await app.fetch(new Request('https://x/auth/login'), baseEnv, ctx);
    expect(ja.status).toBe(503);
    const jaHtml = await ja.text();
    expect(jaHtml).toContain('<html lang="ja">');
    expect(jaHtml).toContain('<title>ログインの設定が完了していません | 契約企業マネジメント</title>');
    expect(jaHtml).toContain('管理者に連絡してください。');

    // /en で始まるだけの別のパス・外部 URL は英語にしない
    for (const ret of ['%2Fenglish', 'https%3A%2F%2Fevil.example%2Fen%2F', '%2F%2Fevil.example%2Fen']) {
      const res = await app.fetch(new Request(`https://x/auth/login?return=${ret}`), baseEnv, ctx);
      expect(await res.text()).toContain('<html lang="ja">');
    }
  });

  it('/auth/callback（Google がエラー）: state の戻り先が /en/... なら英語、やり直しのリンクは英語のトップへ戻る', async () => {
    const en = await app.fetch(new Request('https://x/auth/callback?error=access_denied', { headers: { cookie: await stateCookie('/en/companies/1?month=2026-10') } }), googleEnv, ctx);
    expect(en.status).toBe(401);
    const enHtml = await en.text();
    expect(enHtml).toContain('<html lang="en">');
    expect(enHtml).toContain('<h1>Google sign-in was interrupted</h1>');
    expect(enHtml).toContain('Google returned access_denied.');
    expect(enHtml).toContain('<a class="btn" href="/auth/login?return=%2Fen">Sign in with Google again</a>');
    expect(enHtml).not.toMatch(JA);

    const ja = await app.fetch(new Request('https://x/auth/callback?error=access_denied', { headers: { cookie: await stateCookie('/companies/1') } }), googleEnv, ctx);
    expect(ja.status).toBe(401);
    const jaHtml = await ja.text();
    expect(jaHtml).toContain('<html lang="ja">');
    expect(jaHtml).toContain('<h1>Google ログインが中断されました</h1>');
    expect(jaHtml).toContain('Google から access_denied が返されました。');
    expect(jaHtml).toContain('<a class="btn" href="/auth/login">Google でログインし直す</a>');
  });

  it('/auth/callback（state 不一致の 400）: state が無いときは同一オリジンの Referer で決める。既定は日本語', async () => {
    const en = await app.fetch(new Request('https://x/auth/callback?code=abc&state=zzz', { headers: { referer: 'https://x/en/targets?month=2026-10' } }), googleEnv, ctx);
    expect(en.status).toBe(400);
    const enHtml = await en.text();
    expect(enHtml).toContain('<html lang="en">');
    expect(enHtml).toContain('The sign-in state does not match');
    expect(enHtml).toContain('Please sign in again.');

    for (const headers of [{}, { referer: 'https://evil.example/en/targets' }, { referer: 'https://x/english' }, { referer: 'not a url' }] as Record<string, string>[]) {
      const res = await app.fetch(new Request('https://x/auth/callback?code=abc&state=zzz', { headers }), googleEnv, ctx);
      expect(res.status).toBe(400);
      const html = await res.text();
      expect(html).toContain('<html lang="ja">');
      expect(html).toContain('ログインの状態が一致しません');
    }
  });

  it('/auth/callback（許可リスト外の 403）: 英語 / 日本語。メール・Google のエラー名はエスケープして出す', async () => {
    mockIdentity.email = 'x@gmail.com';
    const en = await app.fetch(new Request('https://x/auth/callback?code=abc&state=st-1', { headers: { cookie: await stateCookie('/en') } }), googleEnv, ctx);
    expect(en.status).toBe(403);
    const enHtml = await en.text();
    expect(enHtml).toContain('<html lang="en">');
    expect(enHtml).toContain('<h1>You do not have access</h1>');
    expect(enHtml).toContain('x@gmail.com cannot view this app. Sign in again with your company account, or contact your administrator.');
    expect(enHtml).not.toMatch(JA);
    expect(enHtml).not.toContain('daijob.com');
    expect(en.headers.get('set-cookie') ?? '').not.toContain('cms_session=');

    const ja = await app.fetch(new Request('https://x/auth/callback?code=abc&state=st-1', { headers: { cookie: await stateCookie('/') } }), googleEnv, ctx);
    expect(ja.status).toBe(403);
    const jaHtml = await ja.text();
    expect(jaHtml).toContain('<html lang="ja">');
    expect(jaHtml).toContain('<h1>閲覧できません</h1>');
    expect(jaHtml).toContain('x@gmail.com ではこのアプリを閲覧できません。このアカウントではこのアプリを閲覧できません。会社のアカウントでログインし直すか、管理者に連絡してください');

    mockIdentity.email = '<b>"x"@gmail.com';
    const escaped = await (await app.fetch(new Request('https://x/auth/callback?code=abc&state=st-1', { headers: { cookie: await stateCookie('/en/') } }), googleEnv, ctx)).text();
    expect(escaped).toContain('&lt;b&gt;&quot;x&quot;@gmail.com cannot view this app.');
    expect(escaped).not.toContain('<b>');
    mockIdentity.email = 'x@gmail.com';
    const oauth = await (await app.fetch(new Request(`https://x/auth/callback?error=${encodeURIComponent('<script>alert(1)</script>')}`, { headers: { cookie: await stateCookie('/en/') } }), googleEnv, ctx)).text();
    expect(oauth).toContain('Google returned &lt;script&gt;alert(1)&lt;/script&gt;.');
    expect(oauth).not.toContain('<script>');
  });

  it('許可リスト内なら /en/... の戻り先へそのまま戻る（ログインの流れは変えない）', async () => {
    // 未ログインで /en/... を開く → /auth/login?return=/en/... → state Cookie の returnTo に入る
    const page = await app.fetch(new Request('https://x/en/targets?month=2026-10', { headers: { accept: 'text/html' } }), googleEnv, ctx);
    expect(page.status).toBe(302);
    expect(page.headers.get('location')).toBe('/auth/login?return=%2Fen%2Ftargets%3Fmonth%3D2026-10');
    const login = await app.fetch(new Request(`https://x${page.headers.get('location')}`), googleEnv, ctx);
    expect(login.status).toBe(302);
    const cookie = login.headers.get('set-cookie')!.split(';')[0];
    const st = await verifyPayload<StatePayload>(cookie.slice(STATE_COOKIE.length + 1), SECRET, 'state');
    expect(st?.returnTo).toBe('/en/targets?month=2026-10');
    // Google から戻る → セッション Cookie を出して /en/... へ
    mockIdentity.email = 'cs@daijob.com';
    const back = await app.fetch(new Request(`https://x/auth/callback?code=abc&state=${st!.state}`, { headers: { cookie } }), googleEnv, ctx);
    mockIdentity.email = 'x@gmail.com';
    expect(back.status).toBe(302);
    expect(back.headers.get('location')).toBe('/en/targets?month=2026-10');
    expect(back.headers.get('set-cookie')).toContain('cms_session=');
  });

  it('画面のパスへのテキスト応答（401 / 403 / 503）: /en/... は英語、既定は日本語。API の応答は日本語のまま', async () => {
    const gmail = await sessionCookie('x@gmail.com');
    const en403 = await app.fetch(new Request('https://x/en/companies/1', { headers: { cookie: gmail, accept: 'text/html' } }), googleEnv, ctx);
    expect(en403.status).toBe(403);
    expect(await en403.text()).toBe('403 Forbidden: This account cannot view this app. Sign in again with your company account, or contact your administrator');
    const ja403 = await app.fetch(new Request('https://x/companies/1', { headers: { cookie: gmail, accept: 'text/html' } }), googleEnv, ctx);
    expect(ja403.status).toBe(403);
    expect(await ja403.text()).toBe('403 Forbidden: このアカウントではこのアプリを閲覧できません。会社のアカウントでログインし直すか、管理者に連絡してください');

    // セッション無し・HTML 以外（アセットなど）: 英語ページから読まれたもの（Referer）は英語
    const en401 = await app.fetch(new Request('https://x/assets/index.js', { headers: { referer: 'https://x/en/' } }), googleEnv, ctx);
    expect(en401.status).toBe(401);
    expect(await en401.text()).toBe('401 Unauthorized: Please sign in');
    const ja401 = await app.fetch(new Request('https://x/assets/index.js'), googleEnv, ctx);
    expect(await ja401.text()).toBe('401 Unauthorized: ログインしてください');

    const none = { ...baseEnv, BQ_MOCK: '0' };
    const en503 = await app.fetch(new Request('https://x/en', { headers: { accept: 'text/html' } }), none, ctx);
    expect(en503.status).toBe(503);
    expect(await en503.text()).toBe('503 Service Unavailable: Sign-in is not fully configured. Please contact your administrator');
    const ja503 = await app.fetch(new Request('https://x/', { headers: { accept: 'text/html' } }), none, ctx);
    expect(await ja503.text()).toBe('503 Service Unavailable: ログインの設定が完了していません。管理者に連絡してください');

    // API は言語を持たない（画面が code から英語にする）
    const api = await app.fetch(new Request('https://x/api/me', { headers: { cookie: gmail, referer: 'https://x/en/' } }), googleEnv, ctx);
    expect(api.status).toBe(403);
    expect(await api.json()).toEqual({ error: 'このアカウントではこのアプリを閲覧できません。会社のアカウントでログインし直すか、管理者に連絡してください', code: 'notAllowed' });
  });
});
