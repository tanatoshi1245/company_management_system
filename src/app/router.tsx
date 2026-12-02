import { lazy, useSyncExternalStore, type ComponentType, type LazyExoticComponent, type MouseEvent, type ReactNode } from 'react';
import { splitLangPath, withLangPath, type Lang } from '../shared/i18n/lang';

/**
 * 小さなルータ（History API）。ルートは 8 個だけなのでライブラリは入れない。
 * 画面は React.lazy で分割（ルートごとに 1 チャンク）。
 * 英語ページは同じルートの先頭に `/en` を付けた URL（`/en/companies/123`）。useLocation は `/en` を外したパスと言語を返し、
 * navigate / Link は今の言語の接頭辞を自動で付ける（画面のコードは言語を意識せず `/companies/123` と書く）。
 */
export type RouteKey = 'home' | 'company' | 'targets' | 'targetForm' | 'scoutUnused' | 'csDeck' | 'settings' | 'help' | 'aiScout';

export interface PageProps {
  params: Record<string, string>;
}

interface RouteDef {
  key: RouteKey;
  pattern: RegExp;
  names: string[];
}

function def(key: RouteKey, path: string): RouteDef {
  const names: string[] = [];
  const re = path.replace(/:([a-zA-Z]+)/g, (_m, n: string) => {
    names.push(n);
    return '([^/]+)';
  });
  return { key, pattern: new RegExp(`^${re}/?$`), names };
}

export const ROUTES: RouteDef[] = [def('home', '/'), def('company', '/companies/:id'), def('targets', '/targets'), def('targetForm', '/targets/:id'), def('scoutUnused', '/scout-unused'), def('csDeck', '/cs-deck'), def('settings', '/settings'), def('help', '/help'), def('aiScout', '/ai/scout')];

export const PAGES: Record<RouteKey, LazyExoticComponent<ComponentType<PageProps>>> = {
  home: lazy(() => import('./features/home/HomePage')),
  company: lazy(() => import('./features/company/CompanyPage')),
  targets: lazy(() => import('./features/targets/TargetsListPage')),
  targetForm: lazy(() => import('./features/targets/TargetFormPage')),
  scoutUnused: lazy(() => import('./features/scoutUnused/ScoutUnusedPage')),
  csDeck: lazy(() => import('./features/csDeck/CsDeckPage')),
  settings: lazy(() => import('./features/settings/SettingsPage')),
  help: lazy(() => import('./features/settings/HelpPage')),
  // AI 機能（docs/AI機能.md）。2026-11-27: まずスカウトだけを出す（/ai/report・/ai/job は後の段階。画面のコードは features/ai/{report,job} に残してある）
  aiScout: lazy(() => import('./features/ai/scout/ScoutPage')),
};

export function matchRoute(pathname: string): { key: RouteKey; params: Record<string, string> } | null {
  for (const r of ROUTES) {
    const m = r.pattern.exec(pathname);
    if (!m) continue;
    const params: Record<string, string> = {};
    r.names.forEach((n, i) => (params[n] = decodeURIComponent(m[i + 1] ?? '')));
    return { key: r.key, params };
  }
  return null;
}

const NAV_EVENT = 'cms:navigate';

/**
 * スクロール位置の保存・復元（戻る / 進むで直前の画面の位置に戻る）。
 * 位置は history の state に持つ（scroll 中に間引いて保存 + 遷移の直前にも保存）。popstate で復元を予約し、
 * 画面が描けた（高さが足りた）タイミングで useScrollRestore が戻す。ブラウザ既定の復元は内容が非同期に描かれる SPA では効かないので手動
 */
let pendingScrollY: number | null = null;
let scrollSaveTimer: number | null = null;
function saveScroll(): void {
  if (typeof window === 'undefined') return;
  const st = (window.history.state ?? {}) as Record<string, unknown>;
  const y = window.scrollY;
  if (st.scrollY === y) return;
  window.history.replaceState({ ...st, scrollY: y }, '', window.location.pathname + window.location.search);
}
if (typeof window !== 'undefined') {
  if ('scrollRestoration' in window.history) window.history.scrollRestoration = 'manual';
  window.addEventListener('scroll', () => {
    if (scrollSaveTimer !== null) return;
    scrollSaveTimer = window.setTimeout(() => {
      scrollSaveTimer = null;
      saveScroll();
    }, 150);
  }, { passive: true });
  window.addEventListener('popstate', () => {
    const st = (window.history.state ?? {}) as Record<string, unknown>;
    pendingScrollY = typeof st.scrollY === 'number' ? st.scrollY : 0;
  });
}
/** 復元待ちの位置を取り出す（1 回だけ） */
export function takePendingScroll(): number | null {
  const y = pendingScrollY;
  pendingScrollY = null;
  return y;
}
function subscribe(cb: () => void): () => void {
  window.addEventListener('popstate', cb);
  window.addEventListener(NAV_EVENT, cb);
  return () => {
    window.removeEventListener('popstate', cb);
    window.removeEventListener(NAV_EVENT, cb);
  };
}
function snapshot(): string {
  return window.location.pathname + window.location.search;
}

export interface Location {
  /** アプリ内のパス（英語ページの `/en` は外してある） */
  pathname: string;
  search: string;
  /** URL から決まる表示言語（`/en/...` = en） */
  lang: Lang;
}

export function useLocation(): Location {
  const s = useSyncExternalStore(subscribe, snapshot, snapshot);
  const i = s.indexOf('?');
  const { lang, path } = splitLangPath(i === -1 ? s : s.slice(0, i));
  return { pathname: path, search: i === -1 ? '' : s.slice(i), lang };
}

/** 今の URL の表示言語 */
export function currentLang(): Lang {
  return typeof window === 'undefined' ? 'ja' : splitLangPath(window.location.pathname).lang;
}

/** 今のページの別言語版の URL（パスとクエリはそのまま） */
export function langHref(lang: Lang): string {
  const { path } = splitLangPath(window.location.pathname);
  return withLangPath(path + window.location.search, lang);
}

export function navigate(to: string, opts: { replace?: boolean; lang?: Lang } = {}): void {
  // アプリ内のパスには今の言語（または指定の言語）の接頭辞を付ける
  to = withLangPath(to, opts.lang ?? currentLang());
  if (opts.replace) {
    // 絞り込みの変更など同じ画面内の URL 更新。保存済みのスクロール位置は引き継ぐ
    window.history.replaceState(window.history.state ?? null, '', to);
  } else {
    saveScroll();
    window.history.pushState(null, '', to);
    window.scrollTo(0, 0);
  }
  window.dispatchEvent(new Event(NAV_EVENT));
}

export function Link({ to, children, className, replace, onClick, ...rest }: { to: string; children: ReactNode; className?: string; replace?: boolean; onClick?: (e: MouseEvent<HTMLAnchorElement>) => void; 'aria-current'?: 'page' | undefined; title?: string }) {
  const href = withLangPath(to, currentLang());
  return (
    <a
      href={href}
      className={className}
      {...rest}
      onClick={(e) => {
        onClick?.(e);
        if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        navigate(to, { replace });
      }}
    >
      {children}
    </a>
  );
}
