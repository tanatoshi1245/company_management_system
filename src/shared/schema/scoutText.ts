import { z } from 'zod';

/**
 * NotebookLM 用のスカウト文面データ（GET /api/companies/:id/scout-text）の応答。
 * マート = cms_scout_text_templates / cms_scout_text_segments / cms_scout_text_company_occ（bq/scout_text/scheduled_query.sql。週 1 回 全件差し替え）。
 * 会員 ID・氏名は持たない（受信者の属性は 文面 × 職種 ごとの構成だけ）。本文はマスク済み（メールアドレス・電話番号・会員 ID・冒頭の宛名）。
 */

/** この応答の版数。応答の形・集計の定義を変えたら +1（キャッシュのキーに入れる。既存の応答の形は変えないので DATA_VERSION とは別に持つ） */
export const SCOUT_TEXT_VERSION = 1;

/** 載せる文面の上限（送信の多い順） */
export const SCOUT_TEXT_MAX_TEMPLATES = 50;
/** 同じ文面の送信がこれ未満の文面はマートに載らない（bq/scout_text/scheduled_query.sql の min_template_sends と同じ） */
export const SCOUT_TEXT_MIN_TEMPLATE_SENDS = 3;
/** 職種の中央値の母集団: その職種へこれ以上送った企業（同 min_pair_sends）。中央値と比べる判定もこの通数以上のときだけ */
export const SCOUT_TEXT_MIN_PAIR_SENDS = 10;

/** 属性の値と通数（多い順の上位 5 つ） */
export const TopValueSchema = z.object({ v: z.string(), n: z.number() });
export type TopValue = z.infer<typeof TopValueSchema>;

/** 文面 × 受信者の最終経験職種（大） */
export const ScoutTextSegmentSchema = z.object({
  occ: z.string(),
  sends: z.number(),
  replies: z.number(),
  autoSends: z.number(),
  /** その企業に採用された会員数（スカウトのステータス・同じ企業への応募・Salesforce の採用決定者） */
  hires: z.number(),
  /** 受信者の年齢（15〜90 歳の値だけ）。値が無ければ null */
  age: z.object({ n: z.number(), p25: z.number(), p50: z.number(), p75: z.number() }).nullable(),
  /** 最終経験職種（中） */
  occMid: z.array(TopValueSchema),
  nationality: z.array(TopValueSchema),
  /** 現住所（member_details.country_of_residence。例 日本 東京都） */
  residence: z.array(TopValueSchema),
  japanese: z.array(TopValueSchema),
  english: z.array(TopValueSchema),
});
export type ScoutTextSegment = z.infer<typeof ScoutTextSegmentSchema>;

/** 文面（企業 × マスク後の件名・本文） */
export const ScoutTextTemplateSchema = z.object({
  /** 文面 ID（マートの template_key の先頭 8 桁） */
  key: z.string(),
  /** 企業の中での順位（送信の多い順） */
  rank: z.number(),
  subject: z.string().nullable(),
  body: z.string(),
  chars: z.number(),
  sends: z.number(),
  replies: z.number(),
  autoSends: z.number(),
  hires: z.number(),
  firstSent: z.string(),
  lastSent: z.string(),
  /** 送り先の職種ごと（送信の多い順） */
  segments: z.array(ScoutTextSegmentSchema),
});
export type ScoutTextTemplate = z.infer<typeof ScoutTextTemplateSchema>;

/** 企業 × 受信者の最終経験職種（大）（文面を載せていないスカウトも含む全体） */
export const ScoutTextOccSchema = z.object({
  occ: z.string(),
  sends: z.number(),
  replies: z.number(),
  /** うち、文面を載せているスカウトの数 */
  sendsWithText: z.number(),
  /** 職種の中央値（直接採用でその職種へ 10 通以上送った企業の興味あり返信率の中央値）。職種が未入力・不明なら null */
  benchRate: z.number().nullable(),
  benchCompanies: z.number().nullable(),
});
export type ScoutTextOcc = z.infer<typeof ScoutTextOccSchema>;

export const ScoutTextResponseSchema = z.object({
  company: z.object({
    id: z.string(),
    name: z.string(),
    industry: z.string().nullable(),
    /** 企業種別（cms_company_master.company_type。直接 / 紹介 / 派遣 / RPO / DA） */
    type: z.string(),
    contractPlan: z.string().nullable(),
    contractFrom: z.string().nullable(),
    contractTo: z.string().nullable(),
  }),
  /** 集計した期間（送信日）とマートの更新日時。期間内にスカウトが 1 通も無ければ null */
  window: z.object({ from: z.string(), to: z.string(), refreshedAt: z.string() }).nullable(),
  occupations: z.array(ScoutTextOccSchema),
  templates: z.array(ScoutTextTemplateSchema),
  /** 文面の総数（上限 SCOUT_TEXT_MAX_TEMPLATES を超えた分は templates に入らない） */
  templatesTotal: z.number(),
});
export type ScoutTextResponse = z.infer<typeof ScoutTextResponseSchema>;
