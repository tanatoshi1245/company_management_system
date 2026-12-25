/**
 * マート表の名前と、テスト環境（ステージング）用の別名。
 *
 * テスト環境は本番と同じデータセット `bq-hgt.dwh` に `cms_stg_*` の名前で別の表を持つ（docs/リリースフロー.md）。
 * 対象は「スクリプトが毎回全件差し替えする表 + 実行記録」。追記表（cms_contract_snapshot_daily / cms_status_snapshot_daily / cms_company_login_daily）と
 * 手動の dim（cms_dim_*）は本番の表をそのまま読む（テスト用 SQL は追記・GA4 取り込みをしない）。
 * 表の名前はこの許可リストだけで決まる（利用者の入力からは作らない）。
 */
export const STAGED_MARTS = [
  'cms_company_master',
  'cms_company_monthly',
  'cms_company_daily',
  'cms_company_job_monthly',
  'cms_company_job_daily',
  'cms_company_daily_usage',
  'cms_scout_cohort_status',
  'cms_application_cohort_status',
  'cms_scout_member_attributes_monthly',
  'cms_member_attributes_daily',
  'cms_scout_unused_monthly',
  'cms_company_login',
  'cms_industry_benchmark_monthly',
  'cms_refresh_log',
] as const;

/**
 * NotebookLM 用のスカウト文面データの表（bq/scout_text/scheduled_query.sql が週 1 回 全件差し替え）。
 * 日次のスクリプトとは別のスクリプトで作るので STAGED_MARTS とは分けて持つ（テスト環境では同じく cms_stg_* を読む）
 */
export const STAGED_SCOUT_TEXT_MARTS = ['cms_scout_text_templates', 'cms_scout_text_segments', 'cms_scout_text_company_occ', 'cms_scout_text_daily'] as const;

export type MartEnv = 'prod' | 'staging';

export function martEnvOf(v: string | undefined | null): MartEnv {
  return v === 'staging' ? 'staging' : 'prod';
}

const PREFIX = '`bq-hgt.dwh.';
const STAGED: ReadonlySet<string> = new Set<string>([...STAGED_MARTS, ...STAGED_SCOUT_TEXT_MARTS]);

/** SQL 中の `bq-hgt.dwh.cms_x`（バッククォート付きの完全名）のうち、STAGED_MARTS の表だけを `bq-hgt.dwh.cms_stg_x` に書き換える */
export function toStagingSql(sql: string): string {
  return sql.replace(/`bq-hgt\.dwh\.(cms_[a-z0-9_]+)`/g, (m, name: string) => (STAGED.has(name) ? `${PREFIX}cms_stg_${name.slice(4)}\`` : m));
}

/** テスト用 SQL から外す範囲の目印（bq/marts/scheduled_query.sql） */
export const PROD_ONLY_BEGIN = '-- @prod-only-begin';
export const PROD_ONLY_END = '-- @prod-only-end';

/** テスト用 SQL の元になるスクリプト（scripts/make-staging-sql.ts の引数。利用者の入力からは選ばない） */
export const STAGING_SOURCES = {
  marts: { path: 'bq/marts/scheduled_query.sql', command: 'npm run marts:staging-sql', refreshLog: true },
  'scout-text': { path: 'bq/scout_text/scheduled_query.sql', command: 'npm run scout-text:staging-sql', refreshLog: false },
} as const;
export type StagingSource = keyof typeof STAGING_SOURCES;

/** 本番のスケジュールドスクリプト → テスト環境用のスクリプト（追記・GA4 取り込みを外し、全件差し替えの表を cms_stg_* に向ける） */
export function toStagingScript(script: string, source: StagingSource = 'marts'): string {
  const src = STAGING_SOURCES[source];
  const out: string[] = [];
  let skipping = false;
  for (const line of script.split('\n')) {
    const t = line.trim();
    if (t.startsWith(PROD_ONLY_BEGIN)) {
      if (skipping) throw new Error('@prod-only-begin が入れ子になっています');
      skipping = true;
      out.push(`${line.slice(0, line.indexOf('--'))}-- （テスト環境では実行しない: 追記表・GA4 取り込み）`);
      continue;
    }
    if (t.startsWith(PROD_ONLY_END)) {
      if (!skipping) throw new Error('@prod-only-end に対応する begin がありません');
      skipping = false;
      continue;
    }
    if (!skipping) out.push(line);
  }
  if (skipping) throw new Error('@prod-only-begin が閉じていません');
  const header = [
    `-- 自動生成: ${src.command}（元 = ${src.path}）。手で編集しない`,
    '-- テスト環境用: 全件差し替えの表を bq-hgt.dwh.cms_stg_* に作る。追記表と dim は本番の表を読むだけ',
    ...(src.refreshLog ? ['CREATE TABLE IF NOT EXISTS `bq-hgt.dwh.cms_stg_refresh_log` LIKE `bq-hgt.dwh.cms_refresh_log`;'] : []),
    '',
  ].join('\n');
  return header + toStagingSql(out.join('\n'));
}
