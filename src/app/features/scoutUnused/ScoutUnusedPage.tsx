import { z } from 'zod';
import type { PageProps } from '../../router';
import { useUrlState } from '../../lib/urlState';
import { PageHeader } from '../../components/ui/PageHeader';
import { t as tScout } from './locale';
import { RegisterTab, type RegisterUrl } from './components/RegisterTab';
import { DashboardTab, type DashboardUrl } from './components/DashboardTab';

export { isScoutUnused, registerMonths, resolveRegisterMonth, REGISTER_MONTHS_BACK, REG_STATUS_LABEL, SCOUT_UNUSED_EXCLUDED_TYPES, type RegStatus } from './scoutUnusedModel';

const Ym = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).or(z.literal('')).default('');
const UrlSchema = z.object({
  /** タブ: 空 = 理由の登録 / dashboard = ダッシュボード */
  tab: z.enum(['', 'dashboard']).default(''),
  // ---- 登録タブ ----
  /** 対象月（YYYY-MM）。空 = 前月。前月〜3 か月前だけ有効（それ以外は前月として扱う） */
  month: Ym,
  mine: z.enum(['0', '1']).default('0'),
  /** CS 担当（ownerKey をカンマ区切り） */
  owner: z.string().max(2000).default(''),
  /** 登録状況: none = 未登録 / done = 登録済み（アプリ or シート）/ unsynced = BQ 未反映 */
  status: z.enum(['', 'none', 'done', 'unsynced']).default(''),
  /** 企業種別（カンマ区切り。空 = すべて） */
  type: z.string().max(200).default(''),
  /** 契約体系（契約プランのキー ad / success_fee / success_nofee … のカンマ区切り。空 = すべて） */
  plan: z.string().max(200).default(''),
  q: z.string().max(100).default(''),
  // ---- ダッシュボードタブ ----
  dfrom: Ym,
  dto: Ym,
  /** CS 担当（カンマ区切り） */
  drep: z.string().max(2000).default(''),
  /** 契約体系（契約プランのキーのカンマ区切り） */
  dplan: z.string().max(200).default(''),
  /** 企業種別（カンマ区切り） */
  dtype: z.string().max(200).default(''),
  /** 登録数の棒グラフの切り口: 空 = 月別 / rep = CS 担当別 */
  dby: z.enum(['', 'rep']).default(''),
});
type Url = z.infer<typeof UrlSchema>;
const URL_DEFAULTS: Url = { tab: '', month: '', mine: '0', owner: '', status: '', type: '', plan: '', q: '', dfrom: '', dto: '', drep: '', dplan: '', dtype: '', dby: '' };

type TabKey = 'register' | 'dashboard';

/**
 * スカウト未利用の理由: 2 タブ（2026-11-30〜）。
 * 理由の登録 = 対象月（前月〜3 か月前。既定は前月）の対象企業の一覧と、行ごとの理由・補足の登録。ダッシュボード = 登録された理由の月別推移・構成比・登録数。
 * タブと各タブの絞り込みは URL に持つ（タブを切り替えても互いの絞り込みは残る）
 */
export default function ScoutUnusedPage(_props: PageProps) {
  const t = tScout();
  const [url, setUrl] = useUrlState(UrlSchema, URL_DEFAULTS);
  const tab: TabKey = url.tab === 'dashboard' ? 'dashboard' : 'register';
  const tabs: { key: TabKey; label: string }[] = [
    { key: 'register', label: t.tabs.register },
    { key: 'dashboard', label: t.tabs.dashboard },
  ];
  const nav = (
    <nav className="co-tabs" role="tablist" aria-label={t.tabs.aria}>
      {tabs.map((x) => (
        <button key={x.key} type="button" role="tab" id={`su-tab-${x.key}`} aria-selected={tab === x.key} aria-controls={`su-panel-${x.key}`} className={tab === x.key ? 'on' : ''} onClick={() => setUrl({ tab: x.key === 'dashboard' ? 'dashboard' : '' })}>
          {x.label}
        </button>
      ))}
    </nav>
  );
  if (tab === 'register') return <RegisterTab url={url as RegisterUrl} setUrl={setUrl as (p: Partial<RegisterUrl>) => void} title={t.title} tabs={nav} />;
  return (
    <>
      <PageHeader title={t.title} context={t.dash.context} />
      {nav}
      <DashboardTab url={url as DashboardUrl} setUrl={setUrl as (p: Partial<DashboardUrl>) => void} />
    </>
  );
}
