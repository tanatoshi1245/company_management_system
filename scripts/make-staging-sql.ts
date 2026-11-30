/**
 * テスト環境用のマート更新スクリプトを標準出力に出す（元 = bq/marts/scheduled_query.sql）。
 *   実行: npm run marts:staging-sql > /tmp/cms_stg.sql
 * 本番との違い: 全件差し替えの表を bq-hgt.dwh.cms_stg_* に作る。`-- @prod-only-begin` 〜 `-- @prod-only-end`（追記表への書き込み・GA4 取り込み）は外す。
 * 手順は docs/リリースフロー.md。
 */
import { readFileSync } from 'node:fs';
import { toStagingScript } from '../src/shared/marts';

process.stdout.write(toStagingScript(readFileSync(new URL('../bq/marts/scheduled_query.sql', import.meta.url), 'utf8')));
