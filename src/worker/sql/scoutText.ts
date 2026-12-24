import { p, type BuiltQuery } from '../bq/params';

/**
 * NotebookLM 用のスカウト文面データ（bq/scout_text/scheduled_query.sql が作る 3 表）の読み取り。
 * 企業 ID は INT64 パラメータ、載せる文面の上限も INT64 パラメータで渡す（文字列連結しない）。3 表とも company_id でクラスタ（表全体で 約 25 MB）
 */

/**
 * 文面・文面 × 職種 の照会のスキャン上限。本文を持つ表なので推定量（クラスタリング前の表全体 = 約 11 MB）が既定の予算（各 10 MB。scripts/bq-dryrun.ts）を少し超える。
 * 実際に読むのは 1 社分だけ。表が育っても気づけるよう、クライアントの既定（200 MB）より小さい上限にする
 */
export const SCOUT_TEXT_MAX_BYTES = 64 * 1024 ** 2;

/** 文面（送信の多い順に limit 件）。templates_total = その企業の文面の総数 */
export function scoutTextTemplatesQuery(companyId: string, limit: number): BuiltQuery {
  return {
    label: 'scout_text_templates',
    sql: `
SELECT template_key, rank_in_company, subject, body, body_chars, sends, replies, auto_sends, hires,
       CAST(first_sent_on AS STRING) AS first_sent_on, CAST(last_sent_on AS STRING) AS last_sent_on,
       COUNT(*) OVER () AS templates_total
FROM \`bq-hgt.dwh.cms_scout_text_templates\`
WHERE company_id = @id
QUALIFY rank_in_company <= @limit
ORDER BY rank_in_company`,
    params: [p.int('id', Number(companyId)), p.int('limit', limit)],
    maxBytes: SCOUT_TEXT_MAX_BYTES,
  };
}

/** 文面 × 受信者の最終経験職種（大）。上の limit 件の文面の分だけ */
export function scoutTextSegmentsQuery(companyId: string, limit: number): BuiltQuery {
  return {
    label: 'scout_text_segments',
    sql: `
SELECT s.template_key, s.occ_l, s.sends, s.replies, s.auto_sends, s.hires, s.age_n, s.age_p25, s.age_p50, s.age_p75,
       s.occ_mid_json, s.nationality_json, s.residence_json, s.japanese_json, s.english_json
FROM \`bq-hgt.dwh.cms_scout_text_segments\` s
JOIN \`bq-hgt.dwh.cms_scout_text_templates\` t ON t.company_id = s.company_id AND t.template_key = s.template_key
WHERE s.company_id = @id AND t.company_id = @id AND t.rank_in_company <= @limit
ORDER BY t.rank_in_company, s.sends DESC, s.occ_l`,
    params: [p.int('id', Number(companyId)), p.int('limit', limit)],
    maxBytes: SCOUT_TEXT_MAX_BYTES,
  };
}

/** 企業 × 職種（大）の全体と、職種の中央値。集計した期間とマートの更新日時（JST）もここから取る */
export function scoutTextCompanyOccQuery(companyId: string): BuiltQuery {
  return {
    label: 'scout_text_company_occ',
    sql: `
SELECT occ_l, sends, replies, sends_with_text, bench_median_rate, bench_companies,
       CAST(window_from AS STRING) AS window_from, CAST(window_to AS STRING) AS window_to,
       FORMAT_TIMESTAMP('%Y-%m-%d %H:%M', refreshed_at, 'Asia/Tokyo') AS refreshed_at
FROM \`bq-hgt.dwh.cms_scout_text_company_occ\`
WHERE company_id = @id
ORDER BY sends DESC, occ_l`,
    params: [p.int('id', Number(companyId))],
  };
}
