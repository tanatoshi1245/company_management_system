-- 月次レポート（CS が企業へ出すスライド）の入力。企業 × 対象月で 1 行（docs/月次レポート.md）。
-- 数値はマートから画面が組み立てるので、ここには CS が入力した内容（JSON。src/shared/csDeck/schema.ts の CsDeckInput）だけを置く。
-- 番号が 0007 なのは、AI 機能のブランチが 0004〜0006 を使っているため（テスト環境の D1 には適用済み）。
CREATE TABLE IF NOT EXISTS cs_decks (
  company_id INTEGER NOT NULL,
  month TEXT NOT NULL CHECK (month GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]'),
  input_json TEXT NOT NULL,
  updated_by TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (company_id, month)
);

-- audit_log の entity に cs_decks を追加（SQLite は CHECK を変更できないので作り直す。0003 と同じ書き方）。
-- AI 機能の entity（ai_jobs・ai_scout_drafts・ai_scout_models）も並べておく: テスト環境の D1 には、その行がすでにあるため
-- （本番の D1 には無いが、あっても困らない）。AI 機能の 0004・0005 の CHECK にも cs_decks を足してある（後から本番へ適用しても、cs_decks の行が残るように）。
-- company_notebooks（0009）も並べてある: 0009 を先に適用した D1（本番）へ後からこの 0007 を適用しても、その行が残るように（2026-12-24）。
CREATE TABLE audit_log_v7 (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL,
  actor_email TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('create', 'update', 'delete')),
  entity TEXT NOT NULL CHECK (entity IN ('company_targets', 'company_settings', 'plan_target_defaults', 'app_meta', 'scout_unused_entries', 'ai_jobs', 'ai_scout_drafts', 'ai_scout_models', 'cs_decks', 'company_notebooks')),
  entity_id TEXT NOT NULL,
  company_id INTEGER,
  before_json TEXT,
  after_json TEXT,
  request_id TEXT
);
INSERT INTO audit_log_v7 (id, at, actor_email, action, entity, entity_id, company_id, before_json, after_json, request_id)
  SELECT id, at, actor_email, action, entity, entity_id, company_id, before_json, after_json, request_id FROM audit_log;
DROP TABLE audit_log;
ALTER TABLE audit_log_v7 RENAME TO audit_log;
CREATE INDEX IF NOT EXISTS idx_audit_company ON audit_log (company_id, at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_actor ON audit_log (actor_email, at DESC);
