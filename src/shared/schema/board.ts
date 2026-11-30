import { z } from 'zod';
import { TargetValuesSchema } from './targets';

/** 1 企業の生の値（ボード用）。スコア・ヘルスは共用の metrics で計算する（Worker は生の値とベンチマーク表を返すだけ） */
export const BoardCompanySchema = z.object({
  id: z.string(),
  name: z.string(),
  type: z.string(),
  ind: z.string(),
  indSrc: z.string(),
  state: z.string(),
  plan: z.string().nullable(),
  planSrc: z.string(),
  /** 契約体系: ad = 広告掲載 / success = 成功報酬 / internal = 社内 / unknown。企業種別マスター（働くDB の契約）の contract_type_unified が元（2026-11-30〜） */
  contractKind: z.enum(['ad', 'success', 'internal', 'unknown']),
  /** 契約プラン: ad / success_fee（導入金あり）/ success_nofee（導入金なし）/ success（導入金不明）/ internal / unknown。マスターの contract_plan_unified が元 */
  contractPlan: z.enum(['ad', 'success_fee', 'success_nofee', 'success', 'internal', 'unknown']).default('unknown'),
  /** 契約体系・企業種別の出所（master / htdb_contract / master_past / da_name / company_profiles / none）と、マスターを使ったときの集計日 */
  contractSrc: z.string().default('none'),
  contractSrcDate: z.string().nullable().default(null),
  /** 働くDB のサービス（Daijob / WorkingAbroad / Daijob Agent / RPO / CF / その他）。無ければ null */
  service: z.string().nullable().default(null),
  /** アカウント種別（プロファイルの 直接 / 紹介 / 派遣。複数アカウントを運用する企業は 2 つ以上） */
  accountTypes: z.array(z.string()).default([]),
  owner: z.object({ email: z.string().nullable(), name: z.string().nullable(), src: z.string() }),
  sfOwnerName: z.string().nullable(),
  salesStaff: z.string().nullable(),
  contract: z.object({ from: z.string(), to: z.string().nullable(), daysToEnd: z.number().nullable(), daysSinceStart: z.number(), daysTotal: z.number().nullable() }),
  limits: z.object({ scout: z.number().nullable(), job: z.number().nullable(), period: z.enum(['month', 'contract']) }),
  signals: z.object({ dj: z.boolean(), sfActive: z.boolean(), sfWon: z.boolean(), da: z.boolean(), sfLinked: z.boolean(), noticeCheck: z.boolean() }),
  /** 当月（選択月）の実績 */
  m: z.object({
    contracted: z.boolean(),
    jobs: z.number(),
    /** 月内に 1 日でも掲載期間が重なった求人数 */
    jobsInMonth: z.number(),
    newJobs: z.number(),
    sent: z.number(),
    sentManual: z.number(),
    sentAuto: z.number(),
    sentCtd: z.number(),
    int: z.number(),
    intReply: z.number(),
    apps: z.number(),
    views: z.number(),
    hires: z.number(),
    inSel: z.number(),
    noResp: z.number(),
    hired: z.number(),
    loginDays: z.number().nullable(),
  }),
  /** 前月 */
  prev: z.object({ jobs: z.number(), sent: z.number(), int: z.number(), apps: z.number(), views: z.number(), hires: z.number() }),
  login: z.object({ last: z.string().nullable(), daysSince: z.number().nullable(), days30: z.number(), daysMtd: z.number() }),
  /** 13 か月 + 当月（古い順）。KPI タイルのスパークライン用 */
  trend: z.object({ months: z.array(z.string()).optional(), sent: z.array(z.number()), int: z.array(z.number()), apps: z.array(z.number()), views: z.array(z.number()), jobs: z.array(z.number()), hires: z.array(z.number()) }),
  targets: TargetValuesSchema.nullable(),
  isMine: z.boolean(),
});
export type BoardCompany = z.infer<typeof BoardCompanySchema>;

export const BenchRowSchema = z.object({
  industry: z.string(),
  companyType: z.string(),
  metric: z.string(),
  n: z.number(),
  mean: z.number().nullable(),
  p25: z.number().nullable(),
  median: z.number().nullable(),
  p75: z.number().nullable(),
});
export type BenchRow = z.infer<typeof BenchRowSchema>;

export const BoardMetaSchema = z.object({
  month: z.string(),
  isCurrentMonth: z.boolean(),
  asOf: z.string(),
  dataDate: z.string(),
  /** 選択月の営業日。当月は data_date まで、過去月は全営業日（rate = 1） */
  bizDays: z.object({ total: z.number(), elapsed: z.number(), rate: z.number() }),
  months: z.array(z.string()),
  benchMinN: z.number(),
  dataVersion: z.string(),
  generatedAt: z.string(),
  cached: z.boolean().optional(),
  mock: z.boolean(),
  loginAvailableFrom: z.string(),
});
export type BoardMeta = z.infer<typeof BoardMetaSchema>;

export const BoardResponseSchema = z.object({
  meta: BoardMetaSchema,
  companies: z.array(BoardCompanySchema),
  benchmarks: z.array(BenchRowSchema),
});
export type BoardResponse = z.infer<typeof BoardResponseSchema>;
