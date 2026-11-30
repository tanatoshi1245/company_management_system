import { z } from 'zod';
import { BoardCompanySchema, BoardMetaSchema, BenchRowSchema } from './board';
import { TargetValuesSchema } from './targets';

export const MonthlyRowSchema = z.object({
  month: z.string(),
  contracted: z.boolean(),
  jobs: z.number(),
  newJobs: z.number(),
  sent: z.number(),
  sentManual: z.number(),
  sentAuto: z.number(),
  int: z.number(),
  intReply: z.number(),
  apps: z.number(),
  views: z.number(),
  hires: z.number(),
  /** 採用のうち応募経由 / スカウト経由（両方に立つことがある） */
  hiresApp: z.number().default(0),
  hiresScout: z.number().default(0),
  inSel: z.number(),
  loginDays: z.number().nullable(),
  /** ステータス別の現在件数（st01_no_response … st12_declined） */
  st: z.record(z.string(), z.number()),
});
export type MonthlyRow = z.infer<typeof MonthlyRowSchema>;

export const DailyPointSchema = z.object({
  date: z.string(),
  month: z.string(),
  day: z.number(),
  sent: z.number(),
  sentCum: z.number(),
  apps: z.number(),
  appsCum: z.number(),
  int: z.number(),
  intCum: z.number(),
  views: z.number(),
  viewsCum: z.number(),
  jobs: z.number(),
  login: z.number(),
});
export type DailyPoint = z.infer<typeof DailyPointSchema>;

export const CohortCellSchema = z.object({ month: z.string(), status: z.string(), count: z.number(), members: z.number() });
export type CohortCell = z.infer<typeof CohortCellSchema>;

/** アカウント種別（プロファイルの 直接 / 紹介 / 派遣）とそのプロファイル */
export const AccountSchema = z.object({ type: z.string(), profiles: z.array(z.object({ id: z.string(), name: z.string().nullable(), lang: z.string().nullable() })) });
export type Account = z.infer<typeof AccountSchema>;

/** アカウント種別ごとの月次（企業ページの種別切替用。全体は monthly） */
export const AccountMonthlyRowSchema = z.object({ account: z.string(), month: z.string(), jobs: z.number(), sent: z.number(), intReply: z.number(), apps: z.number(), views: z.number(), hiresApp: z.number(), hiresScout: z.number(), inSel: z.number(), /** 現ステータス別件数（st06〜st11。応募 + スカウト） */ st: z.record(z.string(), z.number()).default({}) });
export type AccountMonthlyRow = z.infer<typeof AccountMonthlyRowSchema>;

/** 窓に掲載期間が重なる求人（set_id で日英重複排除）。任意の期間・アカウントで数えるための一覧 */
export const JobRangeSchema = z.object({ account: z.string(), key: z.string(), from: z.string(), to: z.string().nullable() });
export type JobRange = z.infer<typeof JobRangeSchema>;

export const ATTRIBUTE_KINDS = ['scout', 'view', 'application'] as const;
/** 属性の内訳 1 行。kind: scout = スカウトを送った会員（count = 送信数、interested = 興味あり返信）/ view = 閲覧した会員（count = 閲覧数）/ application = 応募した会員（count = 応募数） */
export const AttributeRowSchema = z.object({ kind: z.enum(ATTRIBUTE_KINDS), type: z.string(), value: z.string(), count: z.number(), interested: z.number() });
export type AttributeRow = z.infer<typeof AttributeRowSchema>;
/** GET /api/companies/:id/attributes の応答（期間 from〜to・アカウント種別・求人で集約済み。job 指定時は閲覧 / 応募だけ） */
export const AttributesResponseSchema = z.object({ from: z.string(), to: z.string(), account: z.string().nullable(), job: z.string().nullable().default(null), rows: z.array(AttributeRowSchema) });
export type AttributesResponse = z.infer<typeof AttributesResponseSchema>;

/** 求人キー（API の job パラメータ）: 求人の set_id / job_id、または 'direct'（企業への直接応募） */
export const JobKeySchema = z.string().regex(/^(\d{1,12}|direct)$/);
/** 求人 1 件の期間集計（cms_company_job_monthly を job_key で SUM）。st は応募側の現ステータス別件数（st06〜st11） */
/** 求人の条件（掲載した求人の条件の円グラフ用。(direct) は null。occupation は大分類（「営業 - 法人営業」の「営業」）） */
export const JobCondSchema = z.object({ japanese: z.string(), english: z.string(), occupation: z.string(), location: z.string(), salary: z.string() });
export type JobCond = z.infer<typeof JobCondSchema>;
/** ホットジョブ（上位表示）の最新の設定期間。from = 観測の前日（記録開始 2026-11-11 より前の設定は null = 開始日不明）、to = 期限、lastSeen = 最後に観測した日（期限より前に止まっていれば途中終了） */
export const JobHotSchema = z.object({ from: z.string().nullable(), to: z.string(), lastSeen: z.string(), startUnknown: z.boolean() });
export type JobHot = z.infer<typeof JobHotSchema>;
export const JobRowSchema = z.object({ key: z.string(), title: z.string(), account: z.string(), direct: z.boolean(), publishFrom: z.string().nullable(), publishTo: z.string().nullable(), /** 求人の更新日（jobs_all.recruitment_updated_at の日付。直接応募・不明は null） */ updatedOn: z.string().nullable().default(null), /** 今日掲載中（active_jobs にある）か */ live: z.boolean().default(false), views: z.number(), apps: z.number(), hiresApp: z.number(), st: z.record(z.string(), z.number()), cond: JobCondSchema.nullable(), hot: JobHotSchema.nullable() });
export type JobRow = z.infer<typeof JobRowSchema>;
export const JobMonthlyRowSchema = z.object({ month: z.string(), views: z.number(), apps: z.number(), hiresApp: z.number(), st: z.record(z.string(), z.number()) });
export type JobMonthlyRow = z.infer<typeof JobMonthlyRowSchema>;
/** GET /api/companies/:id/jobs の応答。monthly は job 指定時だけ（その求人の月次） */
export const JobsResponseSchema = z.object({ from: z.string(), to: z.string(), account: z.string().nullable(), job: z.string().nullable(), rows: z.array(JobRowSchema), monthly: z.array(JobMonthlyRowSchema) });
export type JobsResponse = z.infer<typeof JobsResponseSchema>;

/**
 * 週別 / 日別の実績（GET /api/companies/:id/series）。期間 from〜to（日付）を grain で区切った連続のバケツ（動きの無い日も 0 で埋める）。
 * week は月曜始まりで、先頭と末尾は期間で切る。job 指定時は 閲覧 / 応募 / 採用（応募経由）/ st がその求人の分（スカウトは求人に紐付かないので企業の値のまま）
 */
export const SeriesBucketSchema = z.object({ start: z.string(), end: z.string(), views: z.number(), apps: z.number(), hiresApp: z.number(), sent: z.number(), intReply: z.number(), hiresScout: z.number(), st: z.record(z.string(), z.number()) });
export type SeriesBucket = z.infer<typeof SeriesBucketSchema>;
export const SeriesResponseSchema = z.object({ from: z.string(), to: z.string(), grain: z.enum(['day', 'week']), account: z.string().nullable(), job: z.string().nullable(), buckets: z.array(SeriesBucketSchema) });
export type SeriesResponse = z.infer<typeof SeriesResponseSchema>;

/** スカウト未利用の記録（cms_company_master.scout_unused_json。契約期間に入る月だけ、月の降順） */
export const ScoutUnusedRowSchema = z.object({ month: z.string(), reason: z.string().nullable(), remarks: z.string().nullable(), source: z.enum(['sheet', 'app']).default('sheet') });
export type ScoutUnusedRow = z.infer<typeof ScoutUnusedRowSchema>;

export const BenchSeriesRowSchema = BenchRowSchema.extend({ month: z.string() });
export type BenchSeriesRow = z.infer<typeof BenchSeriesRowSchema>;

export const CompanyExtraSchema = z.object({
  internalName: z.string().nullable(),
  djContractType: z.string().nullable(),
  contractFrom2: z.string().nullable(),
  contractTo2: z.string().nullable(),
  sfAccountName: z.string().nullable(),
  sfContractStatus: z.string().nullable(),
  sfContractStart: z.string().nullable(),
  sfContractEnd: z.string().nullable(),
  sfAccountOwner: z.object({ name: z.string().nullable(), position: z.string().nullable() }),
  sfContractOwner: z.object({ name: z.string().nullable(), position: z.string().nullable() }),
  profileCount: z.number(),
  activeJobsNow: z.number(),
  /** 直近 13 か月 + 当月の窓に掲載期間が重なる求人数（set_id で日英重複排除） */
  jobsWindowDistinct: z.number().nullable(),
  login: z.object({ last: z.string().nullable(), lastAt: z.string().nullable(), daysSince: z.number().nullable(), days30: z.number(), days90: z.number(), daysMtd: z.number(), throughDate: z.string().nullable() }),
});

export const CompanySettingsSchema = z.object({
  csOwnerEmail: z.string().nullable(),
  csOwnerName: z.string().nullable(),
  scoutLimitPeriod: z.enum(['month', 'contract']),
  scoutLimitOverride: z.number().nullable(),
  jobLimitOverride: z.number().nullable(),
  memo: z.string().nullable(),
  updatedBy: z.string().nullable(),
  updatedAt: z.string().nullable(),
});
export type CompanySettings = z.infer<typeof CompanySettingsSchema>;

export const CompanyDetailResponseSchema = z.object({
  meta: BoardMetaSchema,
  company: BoardCompanySchema,
  extra: CompanyExtraSchema,
  monthly: z.array(MonthlyRowSchema),
  daily: z.array(DailyPointSchema),
  cohorts: z.object({ scout: z.array(CohortCellSchema), application: z.array(CohortCellSchema) }),
  /** アカウント種別（複数アカウントを運用する企業は 2 つ以上） */
  accounts: z.array(AccountSchema),
  /** アカウント種別ごとの月次（窓の 14 か月 × 種別） */
  accountMonthly: z.array(AccountMonthlyRowSchema),
  /** 窓に掲載期間が重なる求人の一覧 */
  jobs: z.array(JobRangeSchema),
  /** 企業の群（業種 × 種別と __ALL__ の組み合わせ）の 14 か月分 */
  benchSeries: z.array(BenchSeriesRowSchema),
  /** スカウト未利用の記録（契約期間中。月の降順） */
  scoutUnused: z.array(ScoutUnusedRowSchema),
  settings: CompanySettingsSchema.nullable(),
  targetsByMonth: z.record(z.string(), TargetValuesSchema),
});
export type CompanyDetailResponse = z.infer<typeof CompanyDetailResponseSchema>;
