import { getLang } from './i18n/lang';
import type { Caveat } from './schema/me';

/** 画面に出すデータの注記。id を指標・パネルから参照する（docs/指標定義.md と対応） */
export const CAVEATS: readonly Caveat[] = [
  { id: 'login_from', text: '企業ログイン（CT 画面）は 2026-05-15 以降のデータのみ。直接・紹介・派遣の企業では社内メンバー（@daijob.com のアカウント）のログインを数えない（DA / RPO は数える）。前日分は GA4 の速報表から取り込み（確定表は翌朝に届く）、3 日以内に確定値で取り直す', doc: '00_セマンティックレイヤー/既知の課題.md' },
  { id: 'status_current_only', text: '選考ステータスは現在値のみ（履歴なし）。過去月コホートの面接・採用数は今日時点の値', doc: '02_データエンジニアリング/dm_sales_company/README.md' },
  { id: 'hire_month', text: '採用月は応募月／興味あり返信月で代替している（採用日が存在しない）', doc: 'docs/指標定義.md' },
  { id: 'scout_quota_period', text: 'スカウト枠（resume_bank_scout_limit）は「月間枠」として扱う。企業設定で契約期間に切替可', doc: 'docs/指標定義.md' },
  { id: 'set_id_dedup', text: '求人数は set_id（日英セット）で重複排除した件数', doc: 'CLAUDE.md §4' },
  { id: 'contract_history', text: 'companies の契約期間は最新契約のみ。過去月の契約中判定は稼働開始日以降のスナップショットで補う', doc: '00_セマンティックレイヤー/既知の課題.md' },
  { id: 'scout_lag', text: 'スカウトは毎朝 05:00 更新のため当日分は含まない。予約中は含まれない', doc: '00_セマンティックレイヤー/既知の課題.md' },
  { id: 'sf_draft', text: 'Salesforce の契約は 49% がドラフト。契約中の判定は Daijob 側の契約期間を正とし、SF のシグナルは参考表示', doc: '00_セマンティックレイヤー/用語集.md' },
  { id: 'member_attr_current', text: 'スカウト対象の会員属性は送信時点ではなく現在のプロフィール', doc: '00_セマンティックレイヤー/既知の課題.md' },
  { id: 'industry_fallback', text: '業種は company_profiles.industry を優先し、無ければ Salesforce の業種（表記ゆれは alias で吸収）', doc: 'docs/指標定義.md' },
  { id: 'owner_source', text: 'CS 担当の既定は企業管理ツール（active_companies.sales_staff）の担当。「担当=自分」の判定メールは「名の頭文字-姓@daijob.com」の規則で導出。DA（企業名に DaijobAGENT）の担当は「DA」固定。画面での上書きが優先する', doc: 'docs/指標定義.md' },
  { id: 'benchmark_small_n', text: '同業種・同種別の企業が 5 社未満のときは上位の群（業種全体／全体）の中央値で代替', doc: 'docs/指標定義.md' },
];

/** 注記の英語版（id で対応）。Worker は日本語の `CAVEATS` を `/api/meta` で返し、画面が表示するところで `caveatText` を通す */
const CAVEAT_EN: Record<string, string> = {
  login_from: 'Company logins (CT screens) are available only from 2026-05-15. For direct, agency and staffing companies, logins by internal members (@daijob.com accounts) are not counted (they are counted for DA / RPO). The previous day is loaded from the GA4 intraday table (the finalized table arrives the next morning) and replaced with finalized values within 3 days',
  status_current_only: 'Selection status is the current value only (no history). Interview and hire counts for past-month cohorts are as of today',
  hire_month: 'The hire month is approximated by the application month / "interested" reply month (there is no hire date)',
  scout_quota_period: 'The scout quota (resume_bank_scout_limit) is treated as a monthly quota. It can be switched to the contract period in the company settings',
  set_id_dedup: 'Job posting counts are deduplicated by set_id (Japanese / English pairs)',
  contract_history: 'The contract period in companies covers only the latest contract. Whether a company was under contract in a past month is filled in from snapshots taken since this app went live',
  scout_lag: "Scouts are refreshed every morning at 05:00, so today's scouts are not included. Scheduled scouts are not included",
  sf_draft: '49% of Salesforce contracts are drafts. Whether a company is under contract is decided from the contract period on the Daijob side; Salesforce signals are shown for reference only',
  member_attr_current: 'Member attributes of scout recipients come from the current profile, not from the time of sending',
  industry_fallback: 'Industry uses company_profiles.industry first and falls back to the Salesforce industry (spelling variants are absorbed by aliases)',
  owner_source: 'The default CS owner is the owner in the company admin tool (active_companies.sales_staff). The email used for "My accounts" is derived by the rule "first-name initial-surname@daijob.com". For DA (company name contains DaijobAGENT) the owner is fixed to "DA". Overrides made in this app take precedence',
  benchmark_small_n: 'When fewer than 5 companies share the same industry and company type, the median of a broader group (whole industry / all companies) is used instead',
};

/** 注記の文（今の言語）。日本語のとき・英語版が無い id は fallback（API が返した文。省略時は `CAVEATS` の文）をそのまま返す */
export function caveatText(id: string, fallback?: string): string {
  const ja = fallback ?? CAVEATS.find((c) => c.id === id)?.text ?? '';
  return getLang() === 'en' ? (CAVEAT_EN[id] ?? ja) : ja;
}
