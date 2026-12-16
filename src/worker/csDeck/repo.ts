import type { D1Like, D1StmtLike } from '../d1/db';
import { migrateCsDeckInput, type CsDeckInput, type CsDeckScene } from '../../shared/csDeck/schema';

interface Row {
  company_id: number;
  month: string;
  scene: string;
  input_json: string;
  updated_by: string;
  updated_at: string;
}

export interface CsDeckSaved {
  input: CsDeckInput;
  updatedBy: string;
  updatedAt: string;
}

/** cs_decks（月次レポートの入力。企業 × 対象月 × 場面で 1 行） */
export class CsDeckRepo {
  constructor(private readonly db: D1Like) {}

  /** 保存した入力。古い版（v1）は読み替える。どの版の形にも合わない行は、無いものとして扱う */
  async get(companyId: string, month: string, scene: CsDeckScene): Promise<CsDeckSaved | null> {
    const r = await this.db.prepare('SELECT company_id, month, scene, input_json, updated_by, updated_at FROM cs_decks WHERE company_id = ?1 AND month = ?2 AND scene = ?3').bind(Number(companyId), month, scene).first<Row>();
    if (!r) return null;
    let raw: unknown;
    try {
      raw = JSON.parse(r.input_json);
    } catch {
      return null;
    }
    const input = migrateCsDeckInput(raw);
    return input ? { input, updatedBy: r.updated_by, updatedAt: r.updated_at } : null;
  }

  upsertStmt(companyId: string, month: string, scene: CsDeckScene, input: CsDeckInput, actor: string, at: string): D1StmtLike {
    return this.db
      .prepare(
        'INSERT INTO cs_decks (company_id, month, scene, input_json, updated_by, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6) ' +
          'ON CONFLICT (company_id, month, scene) DO UPDATE SET input_json = excluded.input_json, updated_by = excluded.updated_by, updated_at = excluded.updated_at',
      )
      .bind(Number(companyId), month, scene, JSON.stringify(input), actor, at);
  }
}
