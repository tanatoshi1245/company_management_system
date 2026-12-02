import { z } from 'zod';
import type { Env } from '../../env';
import {
  SCOUT_BODY_MAX,
  SCOUT_FILTER_KEYS,
  SCOUT_FILTER_LABEL,
  SCOUT_SUBJECT_MAX,
  ScoutDraftSchema,
  ScoutInsightSchema,
  ScoutModelIdSchema,
  ScoutResultSchema,
  type ScoutBasis,
  type ScoutDraft,
  type ScoutInput,
  type ScoutModelId,
  type ScoutResult,
  type ScoutStats,
  type ScoutTarget,
} from '../../../shared/ai/scout';
import { draftIdOf } from '../ids';
import type { ScoutBenchmark, ScoutDigestTemplate, ScoutJobInfo } from './dataSource';
import { scrubText } from './generate';
import { statsTable } from './insight';
import type { ScoutActiveModel } from './repo';

/**
 * ② スカウト文面を **Claude Code のセッションで作る方式**（docs/AI機能.md「セッションで作る方式」。2026-12-02 ユーザー指示）。
 * Worker は Vertex AI を呼ばない。代わりに、依頼ごとに「セッションへ渡す内容」を作って D1 に置き、セッションを発火する。
 * セッションは /hook/ai/jobs/:id/context でその内容を受け取り、返信率の高い文面（BigQuery のマートから Worker が選んだ上位）と
 * 求人の内容を照らし合わせて、3 つのモデルの作り方（プレイブック）ごとに 1 案ずつ作り、/hook/ai/jobs/:id/result へ返す。
 * ここは、その「渡す内容」と「返ってきた内容の検証・結果の組み立て」だけを持つ（D1・発火は service.ts と hook.ts）。
 * セッションへ渡さないもの: 企業名・会員 ID・候補者の情報（会員 ID から作る作り方は、この方式では使えない）。
 */

/** 保存する案の engine 列に入れる名前（Vertex AI の生成モデルの ID の代わり） */
export const SESSION_ENGINE_LABEL = 'claude-code-session';

export type ScoutEngineMode = 'session' | 'vertex';
/** どこで作るか。AI_SCOUT_ENGINE = "session" のときだけセッション（既定は Vertex AI） */
export const scoutEngineOf = (env: Pick<Env, 'AI_SCOUT_ENGINE'>): ScoutEngineMode => ((env.AI_SCOUT_ENGINE ?? '').trim() === 'session' ? 'session' : 'vertex');

export const SESSION_CONFIG_MESSAGE = 'AI 機能の設定（セッションの発火）が完了していません。管理者に連絡してください';
export const SESSION_MEMBER_MESSAGE = 'セッションで作る方式では、会員 ID からの作成は使えません';

/** D1（ai_jobs.context_json）に置く内容。結果を受け取ったら消す */
export interface ScoutSessionStored {
  v: 1;
  input: ScoutInput;
  target: ScoutTarget;
  /** 求人の内容（企業名などを置き換え済み。求人から作るときだけ） */
  job: ScoutJobInfo | null;
  basis: ScoutBasis;
  stats: ScoutStats;
  /** 返信率の高い文面の上位（企業名・URL・連絡先は、マートの時点で置き換え済み） */
  digest: ScoutDigestTemplate[];
  models: { id: ScoutModelId; label: string; version: number; playbook: string }[];
  /** その企業で前に選ばれた案（直近 1 件） */
  previous: { subject: string; body: string } | null;
}

export function buildSessionStored(a: { input: ScoutInput; target: ScoutTarget; job: ScoutJobInfo | null; benchmark: ScoutBenchmark; models: ScoutActiveModel[]; previous: { subject: string; body: string } | null }): ScoutSessionStored {
  return {
    v: 1,
    input: a.input,
    target: a.target,
    job: a.job,
    basis: a.benchmark.basis,
    stats: a.benchmark.stats,
    digest: a.benchmark.digest,
    models: a.models.map((m) => ({ id: m.id as ScoutModelId, label: m.label, version: m.version, playbook: m.playbook })),
    previous: a.previous,
  };
}

export function parseSessionStored(json: string | null | undefined): ScoutSessionStored | null {
  if (!json) return null;
  try {
    const v = JSON.parse(json) as ScoutSessionStored;
    return v && v.v === 1 && Array.isArray(v.models) && Array.isArray(v.digest) && v.input && v.basis && v.stats ? v : null;
  } catch {
    return null;
  }
}

const PREV_HEAD_CHARS = 200;

/**
 * セッションが GET /hook/ai/jobs/:id/context で受け取る内容。
 * 文面づくりに要るものだけを、読みやすい形に並べる（企業名は入っていない）。手順は、リポジトリの ai/scout/guide.md
 */
export function sessionContextBody(jobId: string, s: ScoutSessionStored) {
  const { input } = s;
  const conditions = SCOUT_FILTER_KEYS.filter((k) => input.filters[k].length > 0).map((k) => ({ label: SCOUT_FILTER_LABEL[k], values: input.filters[k] }));
  return {
    jobId,
    kind: 'scout' as const,
    guide: 'ai/scout/guide.md',
    /** 依頼の条件（データ） */
    request: {
      purpose: input.purpose,
      lang: input.lang,
      industry: input.industry,
      positionName: input.positionName,
      occupations: input.jobOccupations,
      location: input.jobLocation,
      /** 送る相手の条件（指定があるときだけ。分析対象の絞り込みに使った条件 = 文面の向け先） */
      conditions,
      note: input.note,
      /** 添削のときだけ、元の文面 */
      original: input.purpose === 'review' ? { subject: input.subject, body: input.body } : null,
    },
    /** もとにする求人（求人から作るときだけ。企業名は {{企業名}} に置き換え済み） */
    job: s.job
      ? { jobId: s.job.jobId, title: s.job.title, occupation: s.job.occupation, industry: s.job.industry, location: s.job.location, salary: s.job.salary, japaneseLevel: s.job.japaneseLevel, englishLevel: s.job.englishLevel, published: s.job.published, description: s.job.description, requirements: s.job.requirements }
      : null,
    /** 分析対象: 返信率の高い文面（直近 1 年・類似業界）。数値は Worker が BigQuery のマートから集計したもの */
    analysis: {
      scope: s.basis.scopeLabel,
      templatesAnalyzed: s.basis.templates,
      ratePct: s.basis.ratePct,
      overallRatePct: s.basis.overallRatePct,
      statsText: statsTable(s.stats),
      /** 上位の文面（返信率の高い順。本文は長いものは先頭だけ） */
      templates: s.digest.map((t) => ({ rank: t.rank, subject: t.subject, body: t.body, bodyChars: t.bodyChars, sends: t.sends, replies: t.replies, ratePct: t.ratePct, lang: t.lang })),
    },
    /** 3 つのモデル（それぞれの作り方 = playbook に沿って、1 案ずつ作る） */
    models: s.models,
    previous: s.previous ? { subject: s.previous.subject, bodyHead: s.previous.body.slice(0, PREV_HEAD_CHARS) } : null,
    limits: { subjectMax: SCOUT_SUBJECT_MAX, bodyMax: SCOUT_BODY_MAX, rationaleMax: 300, changesMax: 6, changeMax: 160 },
  };
}

/** セッションが POST /hook/ai/jobs/:id/result で返す形（成功のとき）。失敗は { ok: false, error }（shared/ai/common.ts の AiFailureSchema） */
export const ScoutSessionResultSchema = z
  .object({
    ok: z.literal(true).optional(),
    /** 上位の文面から読み取った要点（件名の型・構成・文章量・特徴・避けたいこと） */
    insight: ScoutInsightSchema,
    drafts: z
      .array(
        z
          .object({
            modelId: ScoutModelIdSchema,
            subject: z.string().trim().min(1).max(SCOUT_SUBJECT_MAX),
            body: z.string().trim().min(1).max(SCOUT_BODY_MAX),
            rationale: z.string().trim().min(1).max(300),
            changes: z.array(z.string().trim().min(1).max(160)).max(6).default([]),
          })
          .strict(),
      )
      .min(1)
      .max(3),
  })
  .strict();
export type ScoutSessionResult = z.infer<typeof ScoutSessionResultSchema>;

export interface SessionIssue {
  path: string;
  message: string;
}

export type SessionOutcome = { ok: true; result: ScoutResult; drafts: ScoutDraft[] } | { ok: false; details: SessionIssue[] };

/**
 * セッションが返した内容を確かめて、保存する結果（ScoutResult）を組み立てる。
 *   - 形（zod strict）・モデル（渡した 3 つのうち、重複なし）
 *   - 企業名 → {{企業名}}、URL → {{URL}} に置き換える。それでも連絡先などが残る案は受け取らない（直して送り直してもらう）
 * 形が違う・1 案も残らないときは、どこが違うかを返す（セッションが直して送り直せるように）。
 */
export function finishScoutSession(a: { jobId: string; stored: ScoutSessionStored; raw: unknown; companyNames: readonly (string | null | undefined)[]; summaryOf: (input: ScoutInput, r: Pick<ScoutResult, 'basis' | 'drafts'>) => string; elapsedMs: number }): SessionOutcome {
  const parsed = ScoutSessionResultSchema.safeParse(a.raw);
  if (!parsed.success) return { ok: false, details: parsed.error.issues.slice(0, 20).map((i) => ({ path: i.path.join('.'), message: i.message })) };
  const { stored } = a;
  const details: SessionIssue[] = [];
  const seen = new Set<string>();
  const drafts: ScoutDraft[] = [];
  parsed.data.drafts.forEach((d, i) => {
    const m = stored.models.find((x) => x.id === d.modelId);
    if (!m) return void details.push({ path: `drafts.${i}.modelId`, message: `このモデルは依頼に含まれていません（${stored.models.map((x) => x.id).join(' / ')} のどれか）` });
    if (seen.has(d.modelId)) return void details.push({ path: `drafts.${i}.modelId`, message: '同じモデルの案が 2 つあります（モデルごとに 1 案）' });
    seen.add(d.modelId);
    const subject = scrubText(d.subject.replace(/\s*\n\s*/g, ' ').trim(), a.companyNames);
    const body = scrubText(d.body, a.companyNames);
    const rationale = scrubText(d.rationale, a.companyNames);
    const changes = stored.input.purpose === 'review' ? d.changes.map((c) => scrubText(c, a.companyNames)) : [];
    if (!subject || !body || !rationale || changes.some((c) => c === null)) return void details.push({ path: `drafts.${i}`, message: '連絡先（メールアドレス・電話番号）などが入っています。差し込み（{{連絡先}} など）に置き換えてください' });
    const r = ScoutDraftSchema.safeParse({ draftId: draftIdOf(a.jobId, m.id), modelId: m.id, modelLabel: m.label, modelVersion: m.version, subject, body, rationale, changes, feedback: null });
    if (!r.success) return void details.push(...r.error.issues.slice(0, 5).map((x) => ({ path: `drafts.${i}.${x.path.join('.')}`, message: x.message })));
    drafts.push(r.data);
  });
  // 1 案でも受け取れないものがあれば、直して送り直してもらう（セッションは、渡した全部のモデルの案を作る決まり）
  if (details.length || drafts.length === 0) return { ok: false, details: details.length ? details : [{ path: 'drafts', message: '案がありません' }] };
  const order = new Map(stored.models.map((m, i) => [m.id as string, i]));
  drafts.sort((x, y) => (order.get(x.modelId) ?? 0) - (order.get(y.modelId) ?? 0));
  const missing = stored.models.filter((m) => !seen.has(m.id));
  const warnings = missing.map((m) => `${m.label} は案を作れませんでした`).slice(0, 4);
  const result = ScoutResultSchema.safeParse({ ok: true, summary: a.summaryOf(stored.input, { basis: stored.basis, drafts }), basis: stored.basis, stats: stored.stats, insight: parsed.data.insight, target: stored.target, insightCached: false, drafts, warnings, elapsedMs: Math.max(0, Math.round(a.elapsedMs)), tokens: 0 });
  if (!result.success) return { ok: false, details: result.error.issues.slice(0, 20).map((i) => ({ path: i.path.join('.'), message: i.message })) };
  return { ok: true, result: result.data, drafts };
}
