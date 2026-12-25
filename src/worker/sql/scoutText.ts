import { p, type BuiltQuery } from '../bq/params';

/**
 * NotebookLM 用のスカウト文面データ（bq/scout_text/scheduled_query.sql が作る表）の読み取り。
 * 企業 ID・期間（送信日）・載せる文面の上限は、すべてパラメータで渡す（文字列連結しない）。表は company_id でクラスタ
 */

/**
 * 文面の照会のスキャン上限。本文を持つ表なので推定量（クラスタリング前の表全体 = 約 11 MB）が既定の予算（各 10 MB。scripts/bq-dryrun.ts）を少し超える。
 * 実際に読むのは 1 社分だけ。表が育っても気づけるよう、クライアントの既定（200 MB）より小さい上限にする
 */
export const SCOUT_TEXT_MAX_BYTES = 64 * 1024 ** 2;

/** 期間の指定が無いとき（= マートが持っている期間すべて）に渡す日付 */
export const SCOUT_TEXT_ALL_FROM = '0001-01-01';
export const SCOUT_TEXT_ALL_TO = '9999-12-31';

/**
 * 期間（送信日 from〜to）に 1 通以上送った文面。期間の送信の多い順に limit 件。account（直接 / 紹介 / 派遣）を渡すと、そのアカウント種別のプロファイルが送った分だけ。
 * sends / replies は期間の数字、occ_json = 送り先の職種（大）ごとの期間の送信・興味あり返信（[{"occ","sends","replies"}]。送信の多い順）。
 * year_sends / year_replies / year_occ_json = 同じものの直近 1 年（表が持っている期間の全体。期間・アカウント種別で絞らない。貼る文面の「直し方」の判定用）。
 *   cms_scout_text_segments も同じ数字を持つが、もう 1 表読まずに済むよう、同じ表（_daily）の企業の行から足す（表どうしの突合は bq/scout_text/README.md）
 * templates_total = 期間に送った文面の総数（limit で切る前）。件名・本文は cms_scout_text_templates（直近 1 年で同じ文面 3 通以上のものだけ）
 */
export function scoutTextTemplatesQuery(companyId: string, from: string, to: string, account: string | null, limit: number): BuiltQuery {
  return {
    label: 'scout_text_templates',
    sql: `
WITH a AS (
  SELECT template_key, sent_on, occ_l, account_type, sends, replies
  FROM \`bq-hgt.dwh.cms_scout_text_daily\`
  WHERE company_id = @id
),
d AS (
  SELECT template_key, occ_l, SUM(sends) AS sends, SUM(replies) AS replies
  FROM a
  WHERE sent_on BETWEEN @from AND @to AND (@account IS NULL OR account_type = @account)
  GROUP BY template_key, occ_l
),
pd AS (
  SELECT template_key, SUM(sends) AS sends, SUM(replies) AS replies,
         TO_JSON_STRING(ARRAY_AGG(STRUCT(occ_l AS occ, sends, replies) ORDER BY sends DESC, occ_l)) AS occ_json
  FROM d
  GROUP BY template_key
),
y AS (
  SELECT template_key, occ_l, SUM(sends) AS sends, SUM(replies) AS replies
  FROM a
  GROUP BY template_key, occ_l
),
yd AS (
  SELECT template_key, SUM(sends) AS year_sends, SUM(replies) AS year_replies,
         TO_JSON_STRING(ARRAY_AGG(STRUCT(occ_l AS occ, sends, replies) ORDER BY sends DESC, occ_l)) AS year_occ_json
  FROM y
  GROUP BY template_key
)
SELECT t.template_key, ROW_NUMBER() OVER (ORDER BY pd.sends DESC, t.rank_in_company) AS rank_in_period,
       t.subject, t.body, pd.sends, pd.replies, pd.occ_json,
       yd.year_sends, yd.year_replies, yd.year_occ_json,
       COUNT(*) OVER () AS templates_total
FROM pd
JOIN yd USING (template_key)
JOIN \`bq-hgt.dwh.cms_scout_text_templates\` t ON t.template_key = pd.template_key
WHERE t.company_id = @id
QUALIFY rank_in_period <= @limit
ORDER BY rank_in_period`,
    params: [p.int('id', Number(companyId)), p.date('from', from), p.date('to', to), p.nullableStr('account', account), p.int('limit', limit)],
    maxBytes: SCOUT_TEXT_MAX_BYTES,
  };
}

/** 企業が直近 1 年に送った職種（大）と、職種の中央値。マートが持っている期間と更新日時（JST）もここから取る */
export function scoutTextCompanyOccQuery(companyId: string): BuiltQuery {
  return {
    label: 'scout_text_company_occ',
    sql: `
SELECT occ_l, sends, bench_median_rate,
       CAST(window_from AS STRING) AS window_from, CAST(window_to AS STRING) AS window_to,
       FORMAT_TIMESTAMP('%Y-%m-%d %H:%M', refreshed_at, 'Asia/Tokyo') AS refreshed_at
FROM \`bq-hgt.dwh.cms_scout_text_company_occ\`
WHERE company_id = @id
ORDER BY sends DESC, occ_l`,
    params: [p.int('id', Number(companyId))],
  };
}
