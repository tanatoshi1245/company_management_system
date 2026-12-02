import type { MeResponse, MetaResponse } from '../../../shared/schema/me';
import { isoToJstDisplay } from '../../../shared/calendar/periods';
import { langHref, navigate, Link, type RouteKey } from '../../router';
import { getLang, LANGS, type Lang } from '../../../shared/i18n/lang';
import { tc } from '../../i18n/common';
import { Icon, type IconName } from './Icon';
import { fmtYmd } from '../../lib/format';
import { BUILD_ID } from '../../../shared/build';

const NAV: { key: RouteKey[]; to: string; label: 'board' | 'scoutUnused' | 'csDeck'; icon: IconName; when?: (meta: MetaResponse | null) => boolean }[] = [
  { key: ['home', 'company'], to: '/', label: 'board', icon: 'home' },
  // 目標（/targets）と 設定（/settings）は 2026-10-27 からメニューに出さない（ページとルートは残す。URL 直打ちで開ける）
  { key: ['scoutUnused'], to: '/scout-unused', label: 'scoutUnused', icon: 'edit' },
  // 月次レポート（スライド作成）は、出している環境だけ（/api/meta の csDeck。2026-12-02〜はテスト環境だけ）
  { key: ['csDeck'], to: '/cs-deck', label: 'csDeck', icon: 'slides', when: (meta) => meta?.csDeck === true },
];
const LANG_LABEL: Record<Lang, string> = { ja: '日本語', en: 'English' };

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

/** 左の固定レール: ブランド・ナビ・表示言語・環境（テスト環境 / サンプルデータ）・データの鮮度・ログイン者 */
export function LeftRail({ me, meta, active }: { me: MeResponse | null; meta: MetaResponse | null; active: RouteKey | null }) {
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
