import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { STAGED_MARTS, martEnvOf, toStagingScript, toStagingSql } from '../../src/shared/marts';
import { RestBqClient } from '../../src/worker/bq/client';
import { MockBqClient } from '../../src/worker/bq/mockClient';
import { _resetAuthCache } from '../../src/worker/bq/auth';
import { companyMasterQuery } from '../../src/worker/sql/companyMaster';
import { scoutUnusedMergeQuery } from '../../src/worker/sql/scoutUnused';

describe('テスト環境用のマート（cms_stg_*）', () => {
  it('toStagingSql: 許可リストの表だけ cms_stg_* にする。追記表・dim・cms_ 以外の表は変えない', () => {
    const sql = 'SELECT * FROM `bq-hgt.dwh.cms_company_master` m JOIN `bq-hgt.dwh.cms_company_login_daily` l USING (company_id) JOIN `bq-hgt.dwh.cms_dim_industry_alias` a ON TRUE JOIN `bq-hgt.dwh.scout_unused_companies_monthly` s ON TRUE JOIN `bq-hgt.dwh.cms_company_daily_usage` u ON TRUE';
    const out = toStagingSql(sql);
    expect(out).toContain('`bq-hgt.dwh.cms_stg_company_master`');
    expect(out).toContain('`bq-hgt.dwh.cms_stg_company_daily_usage`');
    expect(out).toContain('`bq-hgt.dwh.cms_company_login_daily`');
    expect(out).toContain('`bq-hgt.dwh.cms_dim_industry_alias`');
    expect(out).toContain('`bq-hgt.dwh.scout_unused_companies_monthly`');
    expect(toStagingSql(out)).toBe(out);
    expect(martEnvOf('staging')).toBe('staging');
    expect(martEnvOf('prod')).toBe('prod');
    expect(martEnvOf(undefined)).toBe('prod');
    expect(martEnvOf('anything')).toBe('prod');
  });

  it('本番のスクリプト → テスト用: 追記表・GA4 への書き込みが消え、作る表はすべて cms_stg_*、Worker が読む表はすべて作られる', () => {
    const src = readFileSync(new URL('../../bq/marts/scheduled_query.sql', import.meta.url), 'utf8');
    const out = toStagingScript(src);
    // 書き込み先（CREATE OR REPLACE TABLE / INSERT INTO / DELETE FROM / UPDATE / ALTER TABLE）は cms_stg_* だけ
    const writes = Array.from(out.matchAll(/(?:CREATE OR REPLACE TABLE|CREATE TABLE IF NOT EXISTS|INSERT INTO|DELETE FROM|UPDATE|ALTER TABLE)\s+`bq-hgt\.dwh\.([a-z0-9_]+)`/g), (m) => m[1]);
    expect(writes.length).toBeGreaterThan(10);
    for (const t of writes) expect(t.startsWith('cms_stg_')).toBe(true);
    expect(out).not.toMatch(/events_intraday_\*`/);
    // 目印の行そのものは残らない（ヘッダの説明文に出てくる分は除く）
    expect(out.split('\n').some((l) => l.trim().startsWith('-- @prod-only'))).toBe(false);
    // 本番の SQL に無い表が STAGED_MARTS に紛れていない / 全件差し替えの表がすべて STAGED_MARTS にある
    const created = new Set(Array.from(src.matchAll(/CREATE OR REPLACE TABLE `bq-hgt\.dwh\.(cms_[a-z0-9_]+)`/g), (m) => m[1]));
    for (const t of created) expect((STAGED_MARTS as readonly string[]).includes(t)).toBe(true);
    for (const t of STAGED_MARTS) if (t !== 'cms_refresh_log') expect(created.has(t)).toBe(true);
    // 元の SQL は変えない（目印の対応が取れている）
    const marks = (m: string) => src.split('\n').filter((l) => l.trim().startsWith(m)).length;
    expect(marks('-- @prod-only-begin')).toBe(3);
    expect(marks('-- @prod-only-end')).toBe(3);
    expect(() => toStagingScript('-- @prod-only-begin\nSELECT 1;')).toThrow();
  });

  it('クライアント: MART_ENV=staging は表名を書き換え、BigQuery に書き込まない（skipWrites）。本番は書き換えない', async () => {
    _resetAuthCache();
    const seen: string[] = [];
    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).includes('oauth2.googleapis.com')) return Response.json({ access_token: 't', expires_in: 3600 });
      seen.push(String((JSON.parse(String(init?.body)) as { query: string }).query));
      return Response.json({ jobComplete: true, jobReference: { jobId: 'j', location: 'asia-northeast1' }, rows: [], schema: { fields: [] }, totalBytesProcessed: '0' });
    }) as typeof fetch;
    const pair = (await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify'])) as CryptoKeyPair;
    const der = await crypto.subtle.exportKey('pkcs8', pair.privateKey);
    const pem = `-----BEGIN PRIVATE KEY-----\n${Buffer.from(der).toString('base64').replace(/(.{64})/g, '$1\n')}\n-----END PRIVATE KEY-----\n`;
    const key = JSON.stringify({ type: 'service_account', client_email: 'test@example.iam.gserviceaccount.com', private_key: pem });
    const mk = (martEnv?: 'prod' | 'staging') => new RestBqClient({ project: 'bq-hgt', location: 'asia-northeast1', saKey: key, fetchImpl, martEnv });
    const stg = mk('staging');
    const prod = mk();
    expect(stg.skipWrites).toBe(true);
    expect(stg.martEnv).toBe('staging');
    expect(prod.skipWrites).toBe(false);
    expect(prod.martEnv).toBe('prod');
    expect(new MockBqClient().skipWrites).toBe(true);
    await stg.run(companyMasterQuery());
    await prod.run(companyMasterQuery());
    expect(seen[0]).toContain('`bq-hgt.dwh.cms_stg_company_master`');
    expect(seen[0]).not.toContain('`bq-hgt.dwh.cms_company_master`');
    expect(seen[1]).toContain('`bq-hgt.dwh.cms_company_master`');
    // 書き込み先の表（scout_unused_companies_monthly）は cms_ ではないので書き換えの対象外（そもそもテスト環境では MERGE を実行しない）
    expect(toStagingSql(scoutUnusedMergeQuery({ companyId: '1', month: '2026-10', reason: null, remarks: null, salesRep: null, companyName: null, updatedBy: 'a', deleted: false }).sql)).toContain('`bq-hgt.dwh.scout_unused_companies_monthly`');
    _resetAuthCache();
  });
});
