import type { MeResponse, MetaResponse } from '../../../shared/schema/me';
import { isoToJstDisplay } from '../../../shared/calendar/periods';
import { langHref, navigate, Link, useLocation, type RouteKey } from '../../router';
import { getLang, LANGS, type Lang } from '../../../shared/i18n/lang';
import { tc } from '../../i18n/common';
import { Icon, type IconName } from './Icon';
import { fmtYmd } from '../../lib/format';
import { AI_KIND_LABEL } from '../../../shared/ai/common';
import { getCompanyView, type CompanyView } from '../../lib/companyView';
import { BUILD_ID } from '../../../shared/build';

const NAV: { key: RouteKey[]; to: string; label: 'board' | 'scoutUnused' | 'csDeck'; icon: IconName; when?: (meta: MetaResponse | null) => boolean }[] = [
  { key: ['home', 'company'], to: '/', label: 'board', icon: 'home' },
  // 目標（/targets）と 設定（/settings）は 2026-10-27 からメニューに出さない（ページとルートは残す。URL 直打ちで開ける）
  { key: ['scoutUnused'], to: '/scout-unused', label: 'scoutUnused', icon: 'edit' },
  // 月次レポート（スライド作成）は、出している環境だけ（/api/meta の csDeck。2026-12-02〜はテスト環境だけ）
  { key: ['csDeck'], to: '/cs-deck', label: 'csDeck', icon: 'slides', when: (meta) => meta?.csDeck === true },
];
const LANG_LABEL: Record<Lang, string> = { ja: '日本語', en: 'English' };

/**
 * AI メニュー（docs/AI機能.md。2026-11-25 ユーザー指示: 左のレールにサブメニューを設ける）。
 * 2026-11-27: まずスカウトだけを出す（「AI 分析とレポート生成」「求人の AI 添削」は後の段階。下の aiNavTarget の /ai/report 用の引き継ぎは、そのときに使う）
 */
const AI_NAV: { key: RouteKey; to: string; label: string; icon: IconName }[] = [{ key: 'aiScout', to: '/ai/scout', label: AI_KIND_LABEL.scout, icon: 'mail' }];

/**
 * AI メニューのリンク先。企業ページ（/companies/:id）を開いているときは、その企業を引き継ぐ。
 * 「AI 分析とレポート生成」には、表示している期間・アカウント種別も引き継ぐ（表示中の内容でレポートを作るため）
 */
export function aiNavTarget(to: string, pathname: string, search: string, view: CompanyView | null = null): string {
  const m = /^\/companies\/(\d{1,12})\/?$/.exec(pathname);
  if (!m) return to;
  const cur = new URLSearchParams(search);
  const q = new URLSearchParams({ company: m[1] });
  if (to === '/ai/report') {
    // 企業ページが解決した期間（URL に無い既定の期間を含む）を優先し、無ければ URL の値
    const shown = view && view.companyId === m[1] ? view : null;
    for (const k of ['from', 'to', 'account'] as const) {
      const v = shown ? shown[k] : cur.get(k);
      if (v) q.set(k, v);
    }
  }
  return `${to}?${q.toString()}`;
}

/** 表示言語の切替（今のページ・クエリのまま `/en` の有無だけ変える） */
export function LangSwitch() {
  const cur = getLang();
  return (
    <div className="rail-lang" role="group" aria-label={tc().rail.language}>
      {LANGS.map((l) => (
        <a
          key={l}
          href={langHref(l)}
          lang={l}
          hrefLang={l}
          aria-current={cur === l ? 'true' : undefined}
          className={cur === l ? 'on' : ''}
          onClick={(e) => {
            if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
            e.preventDefault();
            if (cur !== l) navigate(window.location.pathname + window.location.search, { replace: true, lang: l });
          }}
        >
          {LANG_LABEL[l]}
        </a>
      ))}
    </div>
  );
}

/** 左の固定レール: ブランド・ナビ・AI メニュー・表示言語・環境（テスト環境 / サンプルデータ）・データの鮮度・ログイン者 */
export function LeftRail({ me, meta, active }: { me: MeResponse | null; meta: MetaResponse | null; active: RouteKey | null }) {
  const { pathname, search } = useLocation();
  const t = tc();
  return (
    <>
      <div className="rail-brand">
        <img src="/daijob-logo-transparent.png" alt="Daijob" />
        <div>
          <div className="name">{t.appName}</div>
          <div className="sub">{t.appSub}</div>
        </div>
      </div>
      <nav className="rail-nav" aria-label={t.nav.main}>
        {NAV.filter((n) => !n.when || n.when(meta)).map((n) => (
          <Link key={n.to} to={n.to} aria-current={active && n.key.includes(active) ? 'page' : undefined}>
            <Icon name={n.icon} />
            {t.nav[n.label]}
          </Link>
        ))}
      </nav>
      {meta?.ai ? (
      <nav className="rail-nav rail-sub" aria-label="AI メニュー">
        <div className="rail-sub-title">AI メニュー</div>
        {AI_NAV.map((n) => (
          <Link
            key={n.to}
            to={aiNavTarget(n.to, pathname, search, getCompanyView())}
            aria-current={active === n.key ? 'page' : undefined}
            onClick={(e) => {
              // 表示中の期間は企業ページの描画の後に決まるので、押した時点の内容で行き先を決め直す
              if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
              e.preventDefault();
              navigate(aiNavTarget(n.to, pathname, window.location.search, getCompanyView()));
            }}
          >
            <Icon name={n.icon} />
            {n.label}
          </Link>
        ))}
      </nav>
      ) : null}
      <LangSwitch />
      {meta?.appEnv === 'staging' ? (
        <div>
          <span className="ribbon warn" title={t.rail.stagingTitle} data-testid="env-ribbon">
            {t.rail.staging}
          </span>
          {/* どのコミットが出ているか（push した変更がテスト環境に出たかを確かめる） */}
          <span className="rail-build num" title={t.rail.buildTitle} data-testid="env-build">
            {t.rail.build(BUILD_ID)}
          </span>
        </div>
      ) : null}
      {meta?.mock ? (
        <div>
          <span className="ribbon">{t.rail.sample}</span>
        </div>
      ) : null}
      {meta ? (
        <div className="rail-fresh" aria-label={t.rail.freshness}>
          <div>
            <b>{t.rail.martRefreshed}</b> <span className="num">{isoToJstDisplay(meta.refreshedAt) ?? t.rail.notFetched}</span>
            {meta.refreshStatus === 'error' ? <span className="ribbon bad" style={{ marginLeft: 6 }}>{t.rail.refreshFailed}</span> : null}
          </div>
          <div>
            <b>{t.rail.dataThrough}</b> <span className="num">{fmtYmd(meta.dataDate)}</span>
          </div>
          <div>
            <b>{t.rail.bizDays}</b> <span className="num">{meta.bizDays.elapsed}/{meta.bizDays.total}</span> {t.rail.elapsed(Math.round(meta.bizDays.rate * 100))}
          </div>
        </div>
      ) : null}
      <div className="rail-user">
        <span className="who" title={me?.email ?? ''}>
          {me?.email ?? t.rail.notLoggedIn}
          {me && !me.verified ? t.rail.readOnly : ''}
        </span>
        {me?.logoutUrl ? (
          <a href={me.logoutUrl} title={t.rail.logout}>
            <Icon name="logout" />
          </a>
        ) : null}
      </div>
    </>
  );
}
