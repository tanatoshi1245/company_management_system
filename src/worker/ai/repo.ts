import type { D1Like, D1StmtLike } from '../d1/db';
import { AI_HISTORY_LIST_MAX, type AiKind, type AiStatus } from '../../shared/ai/common';

export interface AiJobRow {
  id: string;
  kind: AiKind;
  company_id: number;
  status: AiStatus;
  title: string;
  input_json: string;
  result_json: string | null;
  edited_json: string | null;
  summary: string | null;
  error: string | null;
  sample: number;
  session_url: string | null;
  token_hash: string | null;
  token_expires_at: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
  fired_at: string | null;
  /** セッションへ渡す内容（セッションで作る方式のときだけ。結果を受け取ったら NULL）。一覧の取得では読まない */
  context_json?: string | null;
  completed_at: string | null;
  deleted_at: string | null;
}

const COLS = 'id, kind, company_id, status, title, input_json, result_json, edited_json, summary, error, sample, session_url, token_hash, token_expires_at, created_by, created_at, updated_at, fired_at, completed_at, deleted_at'
/** セッションの入口（hook）だけが読む列を足したもの */
const COLS_WITH_CONTEXT = `${COLS}, context_json`;;
/** 一覧は結果の本体を読まない（edited は有無だけ） */
const LIST_COLS = "id, kind, company_id, status, title, '' AS input_json, NULL AS result_json, CASE WHEN edited_json IS NULL THEN NULL ELSE '1' END AS edited_json, summary, error, sample, NULL AS session_url, NULL AS token_hash, token_expires_at, created_by, created_at, updated_at, fired_at, completed_at, deleted_at";

/** ai_jobs（AI 機能の依頼と結果。docs/AI機能.md）。session_url・token_hash・token_expires_at・fired_at・context_json は、セッションで作る方式（AI_SCOUT_ENGINE = session）のときだけ書く。すべて prepare().bind()。更新は監査ログと同じ batch() に入れて使う */
export class AiJobsRepo {
  constructor(private readonly db: D1Like) {}

  /** 1 件（削除済みは返さない） */
  async get(id: string): Promise<AiJobRow | null> {
    return this.db.prepare(`SELECT ${COLS} FROM ai_jobs WHERE id = ?1 AND deleted_at IS NULL`).bind(id).first<AiJobRow>();
  }

  /** 企業 × 機能の履歴（新しい順。結果の本体は含めない） */
  async listByCompany(companyId: string, kind: AiKind, limit = AI_HISTORY_LIST_MAX): Promise<AiJobRow[]> {
    const n = Math.min(Math.max(1, limit), AI_HISTORY_LIST_MAX);
    const { results } = await this.db.prepare(`SELECT ${LIST_COLS} FROM ai_jobs WHERE company_id = ?1 AND kind = ?2 AND deleted_at IS NULL ORDER BY created_at DESC, id DESC LIMIT ?3`).bind(Number(companyId), kind, n).all<AiJobRow>();
    return results;
  }

  /** 依頼の保存（done = 作成できた / failed = 作れなかった。理由は error） */
  insertStmt(r: Pick<AiJobRow, 'id' | 'kind' | 'status' | 'title' | 'input_json' | 'result_json' | 'summary' | 'created_by'> & { companyId: string; sample: boolean; at: string; error?: string | null }): D1StmtLike {
    const done = r.status === 'done' || r.status === 'failed' ? r.at : null;
    return this.db
      .prepare(
        `INSERT INTO ai_jobs (id, kind, company_id, status, title, input_json, result_json, summary, sample, created_by, created_at, updated_at, completed_at, error)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?11, ?12, ?13)`,
      )
      .bind(r.id, r.kind, Number(r.companyId), r.status, r.title, r.input_json, r.result_json, r.summary, r.sample ? 1 : 0, r.created_by, r.at, done, r.error ? r.error.slice(0, 500) : null);
  }

  /** セッションの入口（hook）用: context_json も読む */
  async getWithContext(id: string): Promise<AiJobRow | null> {
    return this.db.prepare(`SELECT ${COLS_WITH_CONTEXT} FROM ai_jobs WHERE id = ?1 AND deleted_at IS NULL`).bind(id).first<AiJobRow>();
  }

  /** セッションで作る依頼の保存（queued。合言葉はハッシュだけ。context_json = セッションへ渡す内容） */
  insertSessionStmt(r: Pick<AiJobRow, 'id' | 'kind' | 'title' | 'input_json' | 'created_by'> & { companyId: string; at: string; tokenHash: string; tokenExpiresAt: string; contextJson: string }): D1StmtLike {
    return this.db
      .prepare(
        `INSERT INTO ai_jobs (id, kind, company_id, status, title, input_json, sample, created_by, created_at, updated_at, token_hash, token_expires_at, context_json)
         VALUES (?1, ?2, ?3, 'queued', ?4, ?5, 0, ?6, ?7, ?7, ?8, ?9, ?10)`,
      )
      .bind(r.id, r.kind, Number(r.companyId), r.title, r.input_json, r.created_by, r.at, r.tokenHash, r.tokenExpiresAt, r.contextJson);
  }

  /** 発火できた: running に（セッションの URL を残す） */
  markFiredStmt(id: string, sessionUrl: string, at: string): D1StmtLike {
    return this.db.prepare(`UPDATE ai_jobs SET status = 'running', session_url = ?2, fired_at = ?3, updated_at = ?3 WHERE id = ?1 AND status = 'queued' AND deleted_at IS NULL`).bind(id, sessionUrl, at);
  }

  /** 失敗（発火できなかった・セッションが失敗を返した）: 合言葉とセッションへ渡す内容を消す */
  failStmt(id: string, error: string, at: string): D1StmtLike {
    return this.db
      .prepare(`UPDATE ai_jobs SET status = 'failed', error = ?2, completed_at = ?3, updated_at = ?3, token_hash = NULL, token_expires_at = NULL, context_json = NULL WHERE id = ?1 AND status IN ('queued', 'running') AND deleted_at IS NULL`)
      .bind(id, error.slice(0, 500), at);
  }

  /** 結果を受け取った: done に。合言葉とセッションへ渡す内容を消す（running のときだけ = 2 度受け取らない） */
  completeStmt(id: string, resultJson: string, summary: string, at: string): D1StmtLike {
    return this.db
      .prepare(`UPDATE ai_jobs SET status = 'done', result_json = ?2, summary = ?3, completed_at = ?4, updated_at = ?4, token_hash = NULL, token_expires_at = NULL, context_json = NULL WHERE id = ?1 AND status = 'running' AND deleted_at IS NULL`)
      .bind(id, resultJson, summary, at);
  }

  /** 画面で直した版の保存（null = 取り消し） */
  setEditedStmt(id: string, editedJson: string | null, at: string): D1StmtLike {
    return this.db.prepare(`UPDATE ai_jobs SET edited_json = ?2, updated_at = ?3 WHERE id = ?1 AND deleted_at IS NULL`).bind(id, editedJson, at);
  }

  /** 履歴から消す（行は残す） */
  softDeleteStmt(id: string, at: string): D1StmtLike {
    return this.db.prepare(`UPDATE ai_jobs SET deleted_at = ?2, updated_at = ?2, token_hash = NULL, token_expires_at = NULL, context_json = NULL WHERE id = ?1 AND deleted_at IS NULL`).bind(id, at);
  }
}
