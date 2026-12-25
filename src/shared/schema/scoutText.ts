import { z } from 'zod';

/**
 * NotebookLM 用のスカウト文面データ（GET /api/companies/:id/scout-text?from=&to=&account=）の応答。
 * マート = cms_scout_text_templates（件名・本文）/ cms_scout_text_daily（文面 × 送信日 × 職種 × アカウント種別 の送信・興味あり返信）/ cms_scout_text_company_occ（職種の中央値・集計した期間）
 *（bq/scout_text/scheduled_query.sql。週 1 回 全件差し替え）。
 * 会員 ID・氏名は持たない。本文はマスク済み（メールアドレス・電話番号・会員 ID・冒頭の宛名）。
 * 載せるのは、画面の一覧と NotebookLM に貼る文面（src/shared/scoutTextDoc.ts）が使う項目だけ。
 */

/**
 * この応答の版数。応答の形・集計の定義を変えたら +1（キャッシュのキーに入れる。既存の応答の形は変えないので DATA_VERSION とは別に持つ）。
 * 2 = 期間（from〜to）とアカウント種別で絞る・実績は絞り込んだ範囲の数字・受信者の属性の構成と契約の情報を外した（2026-12-25）
 * 3 = 文面ごとに直近 1 年の数字（year。貼る文面の「直し方」の判定に使う）を足し、使っていない項目（企業名・企業種別・本文の字数・最初 / 最後の送信日・中央値の企業数）を外した（2026-12-25）
 */
export const SCOUT_TEXT_VERSION = 3;

/** 載せる文面の上限（期間の送信の多い順） */
export const SCOUT_TEXT_MAX_TEMPLATES = 50;
/** 同じ文面の送信がこれ未満の文面はマートに載らない（bq/scout_text/scheduled_query.sql の min_template_sends と同じ。直近 1 年の通数で判定） */
export const SCOUT_TEXT_MIN_TEMPLATE_SENDS = 3;
/** 職種の中央値の母集団: その職種へこれ以上送った企業（同 min_pair_sends）。中央値と比べる判定もこの通数以上のときだけ */
export const SCOUT_TEXT_MIN_PAIR_SENDS = 10;

/** 文面 × 受信者の最終経験職種（大）の送信・興味あり返信 */
export const ScoutTextSegmentSchema = z.object({
  occ: z.string(),
  sends: z.number(),
  /** 興味あり返信のあったスカウト数（送信した日で数える） */
  replies: z.number(),
});
export type ScoutTextSegment = z.infer<typeof ScoutTextSegmentSchema>;

/** 文面（企業 × マスク後の件名・本文）。期間に 1 通以上送ったものだけ */
export const ScoutTextTemplateSchema = z.object({
  /** 文面 ID（マートの template_key の先頭 8 桁） */
  key: z.string(),
  /** 一覧の番号（期間の送信の多い順。1 から） */
  rank: z.number(),
  subject: z.string().nullable(),
  body: z.string(),
  /** 期間の送信数 / 興味あり返信のあったスカウト数（一覧に出す） */
  sends: z.number(),
  replies: z.number(),
  /** 送り先の職種ごと（期間の送信の多い順） */
  segments: z.array(ScoutTextSegmentSchema),
  /**
   * 直近 1 年（マートが持っている期間の全体。期間・アカウントの絞り込みに関係なく同じ）の数字。
   * 貼る文面の「主な送り先の職種」「直し方」は、こちらで決める（選んでいる期間で判定が変わらないように）
   */
  year: z.object({ sends: z.number(), replies: z.number(), segments: z.array(ScoutTextSegmentSchema) }),
});
export type ScoutTextTemplate = z.infer<typeof ScoutTextTemplateSchema>;

/** 企業が直近 1 年に送った職種（大）と、その職種の中央値 */
export const ScoutTextOccSchema = z.object({
  occ: z.string(),
  /** 職種の中央値（直接採用でその職種へ 10 通以上送った企業の、直近 1 年の興味あり返信率の中央値）。職種が未入力・不明なら null */
  benchRate: z.number().nullable(),
});
export type ScoutTextOcc = z.infer<typeof ScoutTextOccSchema>;

export const ScoutTextResponseSchema = z.object({
  company: z.object({
    id: z.string(),
    /** 業界（cms_company_master.industry の値のまま） */
    industry: z.string().nullable(),
  }),
  /** マートが持っている期間（送信日。直近 1 年）と更新日時。その期間にスカウトが 1 通も無ければ null */
  window: z.object({ from: z.string(), to: z.string(), refreshedAt: z.string() }).nullable(),
  /** 絞り込んだ期間（送信日。企業詳細で選んでいる期間）。指定なし = マートの期間すべて のときは null */
  period: z.object({ from: z.string(), to: z.string() }).nullable().default(null),
  /** 絞り込んだアカウント種別（直接 / 紹介 / 派遣。企業詳細のアカウントの切替）。指定なし = 企業全体 のときは null */
  account: z.string().nullable().default(null),
  occupations: z.array(ScoutTextOccSchema),
  templates: z.array(ScoutTextTemplateSchema),
  /** 期間に送った文面の総数（上限 SCOUT_TEXT_MAX_TEMPLATES を超えた分は templates に入らない） */
  templatesTotal: z.number(),
});
export type ScoutTextResponse = z.infer<typeof ScoutTextResponseSchema>;
