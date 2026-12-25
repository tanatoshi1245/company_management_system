-- =============================================================================
-- 契約企業マネジメントシステム: NotebookLM 用のスカウト文面データ（1 本のスクリプト）
--   用途: 企業ページ「NotebookLM 用のスカウト文面データ」（GET /api/companies/:id/scout-text）。CS が文面を NotebookLM に貼って添削する
--   スケジュール: 週 1 回（月曜 23:20 UTC = 火曜 08:20 JST。cms_marts 日次更新 07:45 JST の後。cms_company_master を読むため）
--   宛先テーブル: なし（スクリプト内で CREATE OR REPLACE。全件差し替えなので再実行は冪等）
--   作る表: cms_scout_text_templates（企業 × 文面）/ cms_scout_text_segments（企業 × 文面 × 受信者の最終経験職種（大））/ cms_scout_text_company_occ（企業 × 職種（大）+ 職種の中央値）
--           / cms_scout_text_daily（企業 × 文面 × 送信日 × 職種（大）× アカウント種別。企業詳細で選んでいる期間・アカウントで文面を絞るため。2026-12-25〜）
--   スキャン: 約 19.3 GB/回（messages の subject・body を 1 回 = 約 18.9 GB。messages はパーティションが無いので毎回全件）。bq/README.md に記録
--   失敗時: 4 表は最後にまとめて作り直すので、途中で失敗すれば前回の表がそのまま残る（失敗の通知はスケジュールドクエリのメール通知）
--   定義は claude_analysis の 20261223_直接採用_職種別返信率中央値以上企業_新規スカウト（NotebookLM のソース）に合わせる。違いは bq/scout_text/README.md
--   テスト環境: npm run scout-text:staging-sql でテスト用の SQL（cms_stg_scout_text_* に作り、cms_stg_company_master を読む）を作る
-- 変更時の注意: Worker 側の読み取り SQL（src/worker/sql/scoutText.ts）と zod スキーマ（src/shared/schema/scoutText.ts）を合わせ、SCOUT_TEXT_VERSION を +1 する
-- =============================================================================
DECLARE data_date DATE DEFAULT DATE_SUB(CURRENT_DATE('Asia/Tokyo'), INTERVAL 1 DAY);
DECLARE window_start DATE DEFAULT DATE_ADD(DATE_SUB(DATE_SUB(CURRENT_DATE('Asia/Tokyo'), INTERVAL 1 DAY), INTERVAL 1 YEAR), INTERVAL 1 DAY);  -- 直近 1 年（前日まで）
DECLARE min_template_sends INT64 DEFAULT 3;   -- 同じ文面の送信がこれ未満の文面は載せない（個別に書いた文面は受信者の経歴が入りやすい）
DECLARE min_pair_sends INT64 DEFAULT 10;      -- 職種の中央値の母集団: その職種へこれ以上送った企業

-- 件名・本文のマスキング（メールアドレス・電話番号・会員 ID・冒頭の宛名）。本体は bq/scout_text/mask_text.js と同じ（tests/repo/scout-text-mask.test.ts が一致を検証）
-- mask_text:begin
CREATE TEMP FUNCTION mask_text(b STRING) RETURNS STRING LANGUAGE js AS r"""
function maskText(b) {
  if (b === null || b === undefined || b === '') return b;
  var GEN_EN = /^(candidates?|again|everyone|there.*|dear candidate|sir|madam|sir\s*\/\s*madam|applicants?|all|team|job\s*seekers?|daijob(\.com)?\s*(user|member)s?|mr\.?\s*\/\s*ms\.?.*|future colleague|talent|professional|friend|dear|candidate\s*\/.*|.*\[会員ID\].*)[!.]?$/i;
  var GEN_JA = /(登録者|求職者|候補者|貴方|あなた|会員|皆|各位|ユーザー|Daijob|〇〇|○○|◯◯|\[会員ID\]|貴殿|担当者|お客|患者)/;
  b = b.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  // BigQuery の JavaScript は Unicode の文字種指定（p{L} など）が使えないので、文字の範囲で書く（W = 語を作る文字。D = 数字。半角と全角）
  var W = '0-9A-Za-z_\\u00AA\\u00B5\\u00BA\\u00C0-\\u00D6\\u00D8-\\u00F6\\u00F8-\\u02FF\\u0370-\\u03FF\\u0400-\\u052F\\u0E01-\\u0E30\\u0E40-\\u0E46\\u1100-\\u11FF\\u3005-\\u3007\\u3041-\\u3096\\u309D-\\u309F\\u30A1-\\u30FA\\u30FC-\\u30FF\\u3400-\\u4DBF\\u4E00-\\u9FFF\\uAC00-\\uD7A3\\uF900-\\uFAFF\\uFF10-\\uFF19\\uFF21-\\uFF3A\\uFF41-\\uFF5A\\uFF66-\\uFF9F';
  var D = '0-9\\uFF10-\\uFF19';
  b = b.replace(new RegExp('[' + W + '.+-]+@[' + W + '-]+(\\.[' + W + '-]+)+', 'g'), '[メールアドレス]');
  b = b.replace(new RegExp('(?<![' + D + ',.])(\\+81[-\\s]?[' + D + ']{1,4}|[0\\uFF10][' + D + ']{1,4})[-‐－ー−(（\\s][' + D + ']{1,4}[-‐－ー−)）\\s][' + D + ']{3,4}(?![' + D + '])', 'g'), '[電話番号]');
  b = b.replace(new RegExp('(?<![' + D + '])[' + D + ']{6}(?![' + D + '])(?=\\s?(様|さま|さん|-san))', 'g'), '[会員ID]');
  b = b.replace(new RegExp('(candidate|applicant|ID[:：]?)\\s?#?[' + D + ']{5,7}(?![' + D + '])', 'gi'), function (m, g1) { return g1 + ' [会員ID]'; });
  var lines = b.split('\n');
  var first = lines;
  var seen = 0;
  for (var i = 0; i < first.length; i++) {
    var ln = first[i];
    if (ln.trim() === '') continue;
    seen += 1;
    if (seen > 2) break;
    var m = ln.match(/^(\s*(?:dear|hello|hi|hey)\s+)([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ\-'. ]{1,40}?)((?:-san)?\s*[,:!]?\s*)$/i);
    if (m && !GEN_EN.test(m[2].trim()) && m[2].trim().split(/\s+/).length <= 4) {
      var en = m[2].trim();
      lines[i] = m[1] + 'Candidate' + m[3];
      if (Array.from(en).length >= 3) lines = lines.map(function (l) { return l.split(en).join('Candidate'); });
      continue;
    }
    // 宛名の形: 2 語まで（姓 名）。英字の氏名は 4 語まで・1 語 20 字まで（ミドルネームのある氏名・長い姓。2026-12-25 に追加）
    m = ln.match(/^(\s*)([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ\-'.]{0,19}(?:[ 　][A-Za-zÀ-ÿ][A-Za-zÀ-ÿ\-'.]{0,19}){1,3}|[^\s、。,.！!]{1,12}(?:[ 　][^\s、。,.！!]{1,8})?)\s?(様|さま|さん|-san)([、,。\s]*)$/u);
    if (m && !GEN_JA.test(m[2]) && !/^(?:dear|hello|hi|hey)\s/i.test(m[2])) {
      var ja = m[2].trim();
      lines[i] = m[1] + '〇〇' + m[3] + m[4];
      if (Array.from(ja).length >= 2) lines = lines.map(function (l) { return l.split(ja).join('〇〇'); });
    }
  }
  return lines.join('\n').trim();
}
return maskText(b);
""";
-- mask_text:end

-- 01. profile → company（RA 4928 / 14508・RDS 7080 は除外。bq/marts/scheduled_query.sql の 01 と同じ） ------------------
--   account_type = プロファイルの種別（直接 / 紹介 / 派遣。それ以外は 不明）。企業詳細のアカウントの切替と同じ軸（同 01）
CREATE TEMP TABLE pcm AS
SELECT profile_id, company_id,
       CASE company_type WHEN '直接' THEN '直接' WHEN '紹介' THEN '紹介' WHEN '派遣' THEN '派遣' ELSE '不明' END AS account_type
FROM `bq-hgt.dwh.company_profiles_full`
WHERE profile_id IS NOT NULL AND company_id IS NOT NULL AND profile_id NOT IN (4928, 14508, 7080)
QUALIFY ROW_NUMBER() OVER (PARTITION BY profile_id ORDER BY recorded_on DESC NULLS LAST) = 1;

-- 02. 対象企業 = マートに居る企業（Network 契約は除く）。企業種別は cms_company_master.company_type ------------------------
CREATE TEMP TABLE co AS
SELECT company_id, company_type, industry
FROM `bq-hgt.dwh.cms_company_master`
WHERE company_type != 'NW';

-- 03. 会員（最新のスナップショット。退会者は除く）。職種（大）は claude_analysis の「最終経験職種_グルーピング定義」と同じ 12 区分 ----
CREATE TEMP TABLE mem AS
SELECT member_id, nationality, age, country_of_residence, japaniese_level AS japanese_level, english_level,
       IFNULL(NULLIF(TRIM(SPLIT(last_occupation, ' - ')[SAFE_OFFSET(0)]), ''), '(未入力)') AS occ_m,
       CASE
         WHEN last_occupation IS NULL OR last_occupation = '' THEN '(未入力)'
         WHEN last_occupation LIKE '%官公庁/団体%' OR last_occupation LIKE '%その他の職種%' OR last_occupation LIKE '%医療/福祉/介護%' OR last_occupation LIKE '%メディカル/医薬/バイオ/素材/食品%' THEN 'その他の職種'
         WHEN last_occupation LIKE '%建築/土木/設備/不動産%' OR last_occupation LIKE '%その他金融関連職種%' OR last_occupation LIKE '%保険%' OR last_occupation LIKE '%金融/銀行/証券/投資%' OR last_occupation LIKE '%資産/不動産資産/不動産%' THEN '金融/保険/不動産系'
         WHEN last_occupation LIKE '%クリエイティブ%' THEN 'クリエイティブ'
         WHEN last_occupation LIKE '%コンサルティング%' THEN 'コンサルティング'
         WHEN last_occupation LIKE '%企画/マーケティング/PR%' THEN 'マーケティング'
         WHEN last_occupation LIKE '%エグゼクティブ/経営%' THEN 'エグゼクティブ/経営'
         WHEN last_occupation LIKE '%流通・小売/消費財/ファッション%' OR last_occupation LIKE '%ホテル/レジャー/外食系/旅行%' OR last_occupation LIKE '%カスタマーサービス%' THEN 'サービス・リテール系'
         WHEN last_occupation LIKE '%IT関連%' THEN 'IT関連'
         WHEN last_occupation LIKE '%財務/会計%' OR last_occupation LIKE '%事務系%' OR last_occupation LIKE '%総務/人事%' OR last_occupation LIKE '%法務/特許・知財%' THEN 'アドミン系'
         WHEN last_occupation LIKE '%営業%' THEN '営業'
         WHEN last_occupation LIKE '%機械（自動車/プラント/精密機器）%' OR last_occupation LIKE '%電機（電気/電子/半導体）%' THEN '電機・機械'
         WHEN last_occupation LIKE '%教育/トレーニング/語学系%' THEN '教育/トレーニング/語学系'
         ELSE '不明'
       END AS occ_l
FROM (
  SELECT member_id, retired_on, nationality, age, country_of_residence, japaniese_level, english_level, last_occupation
  FROM `bq-hgt.dwh.member_details`
  QUALIFY ROW_NUMBER() OVER (PARTITION BY member_id ORDER BY recorded_on DESC NULLS LAST) = 1
)
WHERE retired_on IS NULL;

-- 04. スカウト 1 通 = 1 行（直近 1 年・対象企業・退会していない会員）。興味あり返信 = 質問する / 開封のみ → 興味あり ------------
CREATE TEMP TABLE sc AS
WITH first_interest AS (
  SELECT scout_id, MIN(message_sent_at) AS interested_at
  FROM `bq-hgt.dwh.scout_histories`
  WHERE from_status IN ('質問する', '開封のみ') AND to_status = '興味あり'
  GROUP BY 1
),
s0 AS (
  SELECT scout_id, member_id, profile_id, sent_at, is_auto_scout, application_status
  FROM `bq-hgt.dwh.scouts`
  WHERE DATE(sent_at) BETWEEN window_start AND data_date AND profile_id NOT IN (4928, 14508, 7080)
  QUALIFY ROW_NUMBER() OVER (PARTITION BY scout_id ORDER BY recorded_on DESC NULLS LAST) = 1
)
SELECT s0.scout_id, s0.member_id, pcm.company_id, pcm.account_type, co.company_type, co.industry, s0.sent_at, DATE(s0.sent_at) AS sent_date,
       IFNULL(s0.is_auto_scout, FALSE) AS is_auto, fi.scout_id IS NOT NULL AS replied,
       IFNULL(s0.application_status = '11.採用', FALSE) AS hired_status,
       mem.occ_l, mem.occ_m,
       IFNULL(NULLIF(TRIM(mem.nationality), ''), '(未入力)') AS nationality,
       IFNULL(NULLIF(TRIM(mem.country_of_residence), ''), '(未入力)') AS residence,
       IFNULL(NULLIF(TRIM(mem.japanese_level), ''), '(未入力)') AS japanese_level,
       IFNULL(NULLIF(TRIM(mem.english_level), ''), '(未入力)') AS english_level,
       IF(mem.age BETWEEN 15 AND 90, mem.age, NULL) AS age
FROM s0
JOIN pcm USING (profile_id)
JOIN co USING (company_id)
JOIN mem USING (member_id)
LEFT JOIN first_interest fi USING (scout_id);

-- 05. 採用（その企業に採用された会員）: スカウトのステータスが 11.採用 / 送信日以降に同じ企業への応募が 11.採用 / Salesforce の採用決定者に同じ会員 × 同じ企業 ----
CREATE TEMP TABLE hired AS
WITH app AS (
  SELECT ma.member_id, pcm.company_id, MAX(DATE(ma.applicated_at)) AS d
  FROM `bq-hgt.dwh.member_applications` ma
  JOIN pcm USING (profile_id)
  WHERE ma.status = '11.採用'
  GROUP BY 1, 2
),
sfa AS (
  SELECT Id, Daijob_ID__c, Daijob_ID_Others__c, IsDeleted
  FROM `bq-hgt.dwh.sf_accounts`
  QUALIFY ROW_NUMBER() OVER (PARTITION BY Id ORDER BY LastModifiedDate DESC) = 1
),
emp AS (
  SELECT Id, MemberID__c, new_account__c, CreatedDate, IsDeleted
  FROM `bq-hgt.dwh.sf_employees`
  QUALIFY ROW_NUMBER() OVER (PARTITION BY Id ORDER BY LastModifiedDate DESC) = 1
),
sf AS (
  SELECT SAFE_CAST(emp.MemberID__c AS INT64) AS member_id, SAFE_CAST(TRIM(cid) AS INT64) AS company_id, MAX(DATE(emp.CreatedDate, 'Asia/Tokyo')) AS d
  FROM emp
  JOIN sfa ON sfa.Id = emp.new_account__c
  CROSS JOIN UNNEST(SPLIT(CONCAT(IFNULL(sfa.Daijob_ID__c, ''), ',', IFNULL(sfa.Daijob_ID_Others__c, '')), ',')) AS cid
  WHERE NOT IFNULL(emp.IsDeleted, FALSE) AND NOT IFNULL(sfa.IsDeleted, FALSE) AND SAFE_CAST(TRIM(cid) AS INT64) IS NOT NULL AND emp.MemberID__c IS NOT NULL
  GROUP BY 1, 2
)
SELECT sc.scout_id
FROM sc
LEFT JOIN app ON app.member_id = sc.member_id AND app.company_id = sc.company_id AND app.d >= sc.sent_date
LEFT JOIN sf ON sf.member_id = sc.member_id AND sf.company_id = sc.company_id AND sf.d >= sc.sent_date
WHERE sc.hired_status OR app.member_id IS NOT NULL OR sf.member_id IS NOT NULL;

-- 06. 新規スカウトの文面 = スカウトごとに企業が最初に送ったメッセージ 1 通（再送・返信後のやり取りは含めない）。messages を読むのはここだけ ----
CREATE TEMP TABLE fm AS
SELECT m.scout_id, m.subject, m.body, FARM_FINGERPRINT(CONCAT(IFNULL(m.subject, ''), '\x1f', m.body)) AS raw_key
FROM `bq-hgt.dwh.messages` m
WHERE m.is_from_company = 1 AND m.scout_id IN (SELECT scout_id FROM sc)
  AND m.created_at >= TIMESTAMP(DATE_SUB(window_start, INTERVAL 2 DAY))
QUALIFY ROW_NUMBER() OVER (PARTITION BY m.scout_id ORDER BY m.created_at, m.id) = 1;

-- 07. マスキング（同じ件名・本文は 1 回だけ通す） ---------------------------------------------------------------------------
CREATE TEMP TABLE txt AS
SELECT raw_key, mask_text(subject) AS subject_m, mask_text(body) AS body_m
FROM (
  SELECT raw_key, ANY_VALUE(subject) AS subject, ANY_VALUE(body) AS body
  FROM fm
  WHERE body IS NOT NULL AND TRIM(body) != ''
  GROUP BY 1
);

-- 08. スカウト → 文面のキー（企業 × マスク後の件名 × 空白をそろえたマスク後の本文）。宛名だけ違う文面は同じ文面になる ----------------
CREATE TEMP TABLE sc_t AS
SELECT sc.*, h.scout_id IS NOT NULL AS hired, t.subject_m, t.body_m,
       TO_HEX(MD5(CONCAT(CAST(sc.company_id AS STRING), '\x1f', IFNULL(t.subject_m, ''), '\x1f',
                         REGEXP_REPLACE(t.body_m, r'[\s\v\x{00a0}\x{2000}-\x{200a}\x{2028}\x{2029}\x{202f}\x{205f}\x{3000}]+', ' ')))) AS template_key
FROM sc
LEFT JOIN hired h USING (scout_id)
LEFT JOIN fm USING (scout_id)
LEFT JOIN txt t USING (raw_key);

-- 09. 文面（送信 min_template_sends 通以上だけ）。件名・本文は最初に送った 1 通のもの ---------------------------------------------
CREATE TEMP TABLE tpl AS
SELECT company_id, template_key,
       ARRAY_AGG(STRUCT(subject_m, body_m) ORDER BY sent_at, scout_id LIMIT 1)[OFFSET(0)] AS t,
       COUNT(*) AS sends, COUNTIF(replied) AS replies, COUNTIF(is_auto) AS auto_sends,
       COUNT(DISTINCT IF(hired, member_id, NULL)) AS hires, MIN(sent_date) AS first_sent_on, MAX(sent_date) AS last_sent_on
FROM sc_t
WHERE template_key IS NOT NULL
GROUP BY 1, 2
HAVING COUNT(*) >= min_template_sends;

-- 10. 文面 × 職種（大）ごとの受信者の属性（上位 5 つ。JSON の配列 [{"v":値,"n":通数}]） ----------------------------------------------
CREATE TEMP TABLE seg_attr AS
WITH k AS (
  SELECT s.company_id, s.template_key, s.occ_l, s.occ_m, s.nationality, s.residence, s.japanese_level, s.english_level
  FROM sc_t s
  JOIN tpl USING (company_id, template_key)
),
long AS (
  SELECT company_id, template_key, occ_l, 'occ_m' AS a, occ_m AS v FROM k
  UNION ALL SELECT company_id, template_key, occ_l, 'nationality', nationality FROM k
  UNION ALL SELECT company_id, template_key, occ_l, 'residence', residence FROM k
  UNION ALL SELECT company_id, template_key, occ_l, 'japanese', japanese_level FROM k
  UNION ALL SELECT company_id, template_key, occ_l, 'english', english_level FROM k
),
cnt AS (
  SELECT company_id, template_key, occ_l, a, v, COUNT(*) AS n FROM long GROUP BY 1, 2, 3, 4, 5
)
SELECT company_id, template_key, occ_l, a, TO_JSON_STRING(ARRAY_AGG(STRUCT(v, n) ORDER BY n DESC, v LIMIT 5)) AS j
FROM cnt
GROUP BY 1, 2, 3, 4;

-- 11. 職種の中央値: 直接採用の企業（業界が人材紹介会社の企業は除く）で、その職種へ min_pair_sends 通以上送った企業の返信率の中央値 ----
CREATE TEMP TABLE pair AS
SELECT s.company_id, ANY_VALUE(s.company_type) AS company_type, ANY_VALUE(s.industry) AS industry, s.occ_l,
       COUNT(*) AS sends, COUNTIF(s.replied) AS replies, COUNTIF(t.template_key IS NOT NULL) AS sends_with_text
FROM sc_t s
LEFT JOIN tpl t USING (company_id, template_key)
GROUP BY s.company_id, s.occ_l;

CREATE TEMP TABLE bench AS
SELECT DISTINCT occ_l, PERCENTILE_CONT(SAFE_DIVIDE(replies, sends), 0.5) OVER (PARTITION BY occ_l) AS median_rate, COUNT(*) OVER (PARTITION BY occ_l) AS companies
FROM pair
WHERE company_type = '直接' AND IFNULL(industry, '') != '人材紹介会社' AND sends >= min_pair_sends AND occ_l NOT IN ('(未入力)', '不明');

-- 12. 表を作り直す（4 表とも全件差し替え） -----------------------------------------------------------------------------------
CREATE OR REPLACE TABLE `bq-hgt.dwh.cms_scout_text_templates`
CLUSTER BY company_id
OPTIONS (description = '契約企業マネジメントシステム: NotebookLM 用のスカウト文面データ。企業 × 文面（新規スカウトの件名・本文。メールアドレス・電話番号・会員 ID・宛名はマスク済み。同じ文面の送信 3 通以上だけ）と直近 1 年の実績。週 1 回 全件差し替え（bq/scout_text/scheduled_query.sql）') AS
SELECT company_id, template_key,
       ROW_NUMBER() OVER (PARTITION BY company_id ORDER BY sends DESC, first_sent_on, template_key) AS rank_in_company,
       t.subject_m AS subject, t.body_m AS body, CHAR_LENGTH(t.body_m) AS body_chars,
       sends, replies, auto_sends, hires, first_sent_on, last_sent_on,
       window_start AS window_from, data_date AS window_to, CURRENT_TIMESTAMP() AS refreshed_at
FROM tpl;

CREATE OR REPLACE TABLE `bq-hgt.dwh.cms_scout_text_segments`
CLUSTER BY company_id
OPTIONS (description = '契約企業マネジメントシステム: NotebookLM 用のスカウト文面データ。企業 × 文面 × 受信者の最終経験職種（大）ごとの実績と受信者の属性の構成（上位 5 つ。会員 ID は持たない）。週 1 回 全件差し替え（bq/scout_text/scheduled_query.sql）') AS
SELECT s.company_id, s.template_key, s.occ_l,
       COUNT(*) AS sends, COUNTIF(s.replied) AS replies, COUNTIF(s.is_auto) AS auto_sends, COUNT(DISTINCT IF(s.hired, s.member_id, NULL)) AS hires,
       COUNT(s.age) AS age_n,
       APPROX_QUANTILES(s.age, 4 IGNORE NULLS)[SAFE_OFFSET(1)] AS age_p25, APPROX_QUANTILES(s.age, 4 IGNORE NULLS)[SAFE_OFFSET(2)] AS age_p50, APPROX_QUANTILES(s.age, 4 IGNORE NULLS)[SAFE_OFFSET(3)] AS age_p75,
       ANY_VALUE(a.occ_mid_json) AS occ_mid_json, ANY_VALUE(a.nationality_json) AS nationality_json, ANY_VALUE(a.residence_json) AS residence_json,
       ANY_VALUE(a.japanese_json) AS japanese_json, ANY_VALUE(a.english_json) AS english_json,
       CURRENT_TIMESTAMP() AS refreshed_at
FROM sc_t s
JOIN tpl USING (company_id, template_key)
LEFT JOIN (
  SELECT company_id, template_key, occ_l,
         MAX(IF(a = 'occ_m', j, NULL)) AS occ_mid_json, MAX(IF(a = 'nationality', j, NULL)) AS nationality_json, MAX(IF(a = 'residence', j, NULL)) AS residence_json,
         MAX(IF(a = 'japanese', j, NULL)) AS japanese_json, MAX(IF(a = 'english', j, NULL)) AS english_json
  FROM seg_attr
  GROUP BY 1, 2, 3
) a USING (company_id, template_key, occ_l)
GROUP BY s.company_id, s.template_key, s.occ_l;

CREATE OR REPLACE TABLE `bq-hgt.dwh.cms_scout_text_company_occ`
CLUSTER BY company_id
OPTIONS (description = '契約企業マネジメントシステム: NotebookLM 用のスカウト文面データ。企業 × 受信者の最終経験職種（大）ごとの新規スカウトの実績（直近 1 年）と、職種の中央値（直接採用でその職種へ 10 通以上送った企業の興味あり返信率の中央値）。週 1 回 全件差し替え（bq/scout_text/scheduled_query.sql）') AS
SELECT p.company_id, p.occ_l, p.sends, p.replies, p.sends_with_text,
       b.median_rate AS bench_median_rate, b.companies AS bench_companies,
       window_start AS window_from, data_date AS window_to, CURRENT_TIMESTAMP() AS refreshed_at
FROM pair p
LEFT JOIN bench b USING (occ_l);

-- 文面 × 送信日 × 職種（大）× アカウント種別。企業詳細で選んでいる期間（月別 / 週別 / 日別）・アカウントで送った文面だけを一覧に出し、その期間の送信・興味あり返信を出すための表。
-- 載せるのは cms_scout_text_templates にある文面だけ（直近 1 年で同じ文面 3 通以上）。文面ごとに全部足すと templates の sends / replies、文面 × 職種 で足すと segments に一致する。
-- replies は「その日に送ったスカウトのうち、興味あり返信のあったもの」（送信日で数える。返信日ではない）
CREATE OR REPLACE TABLE `bq-hgt.dwh.cms_scout_text_daily`
CLUSTER BY company_id
OPTIONS (description = '契約企業マネジメントシステム: NotebookLM 用のスカウト文面データ。企業 × 文面 × 送信日 × 受信者の最終経験職種（大）× アカウント種別（直接 / 紹介 / 派遣 / 不明）ごとの送信数と興味あり返信のあったスカウト数（送信日で数える。直近 1 年・cms_scout_text_templates にある文面だけ。会員 ID は持たない）。週 1 回 全件差し替え（bq/scout_text/scheduled_query.sql）') AS
SELECT s.company_id, s.template_key, s.sent_date AS sent_on, s.occ_l, s.account_type,
       COUNT(*) AS sends, COUNTIF(s.replied) AS replies,
       CURRENT_TIMESTAMP() AS refreshed_at
FROM sc_t s
JOIN tpl USING (company_id, template_key)
GROUP BY s.company_id, s.template_key, s.sent_date, s.occ_l, s.account_type;
