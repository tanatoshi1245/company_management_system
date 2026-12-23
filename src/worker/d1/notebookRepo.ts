import type { D1Like, D1StmtLike } from './db';
import { normalizeNotebookUrl } from '../../shared/schema/notebook';

interface Row {
  company_id: number;
  url: string;
  updated_by: string;
  updated_at: string;
}

export interface NotebookSaved {
  url: string;
  updatedBy: string;
  updatedAt: string;
}

/** company_notebooks（企業ごとの NotebookLM のノートブックへのリンク。企業で 1 行） */
export class NotebookRepo {
  constructor(private readonly db: D1Like) {}

  /** 保存した URL。ノートブックの URL の形でない行は、無いものとして扱う（画面にリンクとして出すため、読むときにも確かめる） */
  async get(companyId: string): Promise<NotebookSaved | null> {
    const r = await this.db.prepare('SELECT company_id, url, updated_by, updated_at FROM company_notebooks WHERE company_id = ?1').bind(Number(companyId)).first<Row>();
    if (!r) return null;
    const url = normalizeNotebookUrl(r.url);
    return url ? { url, updatedBy: r.updated_by, updatedAt: r.updated_at } : null;
  }

  upsertStmt(companyId: string, url: string, actor: string, at: string): D1StmtLike {
    return this.db
      .prepare('INSERT INTO company_notebooks (company_id, url, updated_by, updated_at) VALUES (?1, ?2, ?3, ?4) ON CONFLICT (company_id) DO UPDATE SET url = excluded.url, updated_by = excluded.updated_by, updated_at = excluded.updated_at')
      .bind(Number(companyId), url, actor, at);
  }

  deleteStmt(companyId: string): D1StmtLike {
    return this.db.prepare('DELETE FROM company_notebooks WHERE company_id = ?1').bind(Number(companyId));
  }
}
