import { Suspense, useEffect } from 'react';
import { ApiError } from './lib/api';
import { SessionProvider, useSession } from './lib/session';
import { matchRoute, PAGES, takePendingScroll, useLocation } from './router';
import { AppShell } from './components/ui/AppShell';
import { LeftRail } from './components/ui/LeftRail';
import { Skeleton } from './components/ui/Skeleton';
import { Notice } from './components/ui/Notice';
import { EmptyState } from './components/ui/EmptyState';
import { Link } from './router';
import { setLang } from '../shared/i18n/lang';
import { tc } from './i18n/common';

/** 戻る / 進むのあと、画面の高さが足りた時点で保存していた位置へ戻す（最大 2 秒待つ） */
function useScrollRestore(key: string): void {
  useEffect(() => {
    const y = takePendingScroll();
    if (y === null) return;
    let frames = 0;
    let raf = 0;
    const tick = () => {
      const h = document.documentElement.scrollHeight;
      if (y === 0 || h >= y + window.innerHeight || frames > 120) {
        window.scrollTo(0, y);
        return;
      }
      frames += 1;
      raf = window.requestAnimationFrame(tick);
    };
    raf = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(raf);
  }, [key]);
}

function Shell() {
  const { me, meta, loading, error, reload } = useSession();
  const { pathname, search } = useLocation();
  const route = matchRoute(pathname);
  const t = tc();
  useScrollRestore(pathname + search);

  if (error instanceof ApiError && error.status === 401) {
    return (
      <div className="screen-center login-screen">
        <h1>{t.shell.loginTitle}</h1>
        <p className="muted" style={{ marginTop: 8 }}>
          {t.shell.loginBody}
        </p>
        <a className="btn primary" href={error.login ?? '/auth/login'}>
          {t.shell.loginButton}
        </a>
      </div>
    );
  }

  const Page = route ? PAGES[route.key] : null;
  return (
    <AppShell rail={<LeftRail me={me} meta={meta} active={route?.key ?? null} />}>
      {error ? (
        <Notice tone="error" action={<button type="button" className="btn sm" onClick={reload}>{t.retry}</button>}>
          {error.message}
        </Notice>
      ) : null}
      {loading && !meta ? (
        <Skeleton variant="text" rows={3} w="40%" />
      ) : Page ? (
        <Suspense fallback={<Skeleton variant="row" rows={6} />}>
          <Page params={route?.params ?? {}} />
        </Suspense>
      ) : (
        <EmptyState title={t.shell.notFound} body={<Link to="/">{t.shell.backToBoard}</Link>} />
      )}
    </AppShell>
  );
}

/**
 * 表示言語は URL（`/en/...` = 英語）で決まる。描画の前に setLang し、言語が変わったら `key` で Shell 全体を描き直す
 * （文言・書式の関数はモジュールの言語を読むだけで、コンポーネントは購読しない。セッションは保つ）
 */
function LangRoot() {
  const { lang } = useLocation();
  setLang(lang);
  useEffect(() => {
    document.documentElement.lang = lang;
    document.title = tc().docTitle;
  }, [lang]);
  return <Shell key={lang} />;
}

export default function App() {
  return (
    <SessionProvider>
      <LangRoot />
    </SessionProvider>
  );
}
