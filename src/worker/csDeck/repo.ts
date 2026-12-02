import type { D1Like, D1StmtLike } from '../d1/db';
import { CsDeckInputSchema, type CsDeckInput } from '../../shared/csDeck/schema';

interface Row {
  company_id: number;
  month: string;
  input_json: string;
  updated_by: string;
  updated_at: string;
}

export interface CsDeckSaved {
  input: CsDeckInput;
  updatedBy: string;
  updatedAt: string;
}

/** cs_decks（月次レポートの入力。企業 × 対象月で 1 行） */
export class CsDeckRepo {
  constructor(private readonly db: D1Like) {}

  /** 保存した入力。形が今のスキーマに合わない行（古い版）は、無いものとして扱う */
  async get(companyId: string, month: string): Promise<CsDeckSaved | null> {
    const r = await this.db.prepare('SELECT company_id, month, input_json, updated_by, updated_at FROM cs_decks WHERE company_id = ?1 AND month = ?2').bind(Number(companyId), month).first<Row>();
    if (!r) return null;
    let raw: unknown;
    try {
      raw = JSON.parse(r.input_json);
    } catch {
      return null;
    }
    const parsed = CsDeckInputSchema.safeParse(raw);
    return parsed.success ? { input: parsed.data, updatedBy: r.updated_by, updatedAt: r.updated_at } : null;
  }

  upsertStmt(companyId: string, month: string, input: CsDeckInput, actor: string, at: string): D1StmtLike {
    return this.db
      .prepare(
        'INSERT INTO cs_decks (company_id, month, input_json, updated_by, updated_at) VALUES (?1, ?2, ?3, ?4, ?5) ' +
          'ON CONFLICT (company_id, month) DO UPDATE SET input_json = excluded.input_json, updated_by = excluded.updated_by, updated_at = excluded.updated_at',
      )
      .bind(Number(companyId), month, JSON.stringify(input), actor, at);
  }
}
