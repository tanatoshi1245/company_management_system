/**
 * テスト環境用のマート更新スクリプトを標準出力に出す。
 *   日次のマート（元 = bq/marts/scheduled_query.sql）:           npm run marts:staging-sql > /tmp/cms_stg.sql
 *   NotebookLM 用のスカウト文面データ（元 = bq/scout_text/scheduled_query.sql）: npm run scout-text:staging-sql > /tmp/cms_stg_scout_text.sql
 * 本番との違い: 全件差し替えの表を bq-hgt.dwh.cms_stg_* に作る。`-- @prod-only-begin` 〜 `-- @prod-only-end`（追記表への書き込み・GA4 取り込み）は外す。
 * 手順は docs/リリースフロー.md。
 */
import { readFileSync } from 'node:fs';
import { STAGING_SOURCES, toStagingScript, type StagingSource } from '../src/shared/marts';

const arg = process.argv[2] ?? 'marts';
if (!(arg in STAGING_SOURCES)) {
  console.error(`元のスクリプトは ${Object.keys(STAGING_SOURCES).join(' / ')} のどれかで指定してください`);
  process.exit(2);
}
const source = arg as StagingSource;
process.stdout.write(toStagingScript(readFileSync(new URL(`../${STAGING_SOURCES[source].path}`, import.meta.url), 'utf8'), source));
