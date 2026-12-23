-- 企業ごとの NotebookLM のノートブックへのリンク（企業詳細の「NotebookLM で開く」。2026-12-23）。
-- NotebookLM の画面はアプリに埋め込めない（Google ログインが必須で、枠の中での表示を拒否する）ので、URL だけを持ち、別タブで開く。
-- url は Worker が検証した形（https://notebooklm.google.com/notebook/<ID>）だけを入れる。CHECK は二重の守り。
CREATE TABLE IF NOT EXISTS company_notebooks (
  company_id INTEGER PRIMARY KEY,
  url TEXT NOT NULL CHECK (url GLOB 'https://notebooklm.google.com/notebook/*' AND length(url) <= 200),
  updated_by TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- audit_log の entity に company_notebooks を追加（SQLite は CHECK を変更できないので作り直す。0003・0007 と同じ書き方）。
-- AI 機能の entity（ai_jobs・ai_scout_drafts・ai_scout_models）も並べておく: テスト環境の D1 には、その行がすでにあるため。
-- AI 機能の 0004・0005 の CHECK にも company_notebooks を足してある（後から本番へ適用しても、この行が残るように）。
CREATE TABLE audit_log_v9 (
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
INSERT INTO audit_log_v9 (id, at, actor_email, action, entity, entity_id, company_id, before_json, after_json, request_id)
  SELECT id, at, actor_email, action, entity, entity_id, company_id, before_json, after_json, request_id FROM audit_log;
DROP TABLE audit_log;
ALTER TABLE audit_log_v9 RENAME TO audit_log;
CREATE INDEX IF NOT EXISTS idx_audit_company ON audit_log (company_id, at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_actor ON audit_log (actor_email, at DESC);
