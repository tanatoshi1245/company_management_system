-- NotebookLM のリンクの URL に、ホスト名 notebook.google.com も入るようにする（2026-12-24。それまでは notebooklm.google.com だけ）。
-- SQLite は CHECK を変更できないので、作り直す。それまでの行はそのまま引き継ぐ。受け付ける形の正は src/shared/schema/notebook.ts（NOTEBOOK_HOSTS）。
CREATE TABLE company_notebooks_v2 (
  company_id INTEGER PRIMARY KEY,
  url TEXT NOT NULL CHECK ((url GLOB 'https://notebooklm.google.com/notebook/*' OR url GLOB 'https://notebook.google.com/notebook/*') AND length(url) <= 200),
  updated_by TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
INSERT INTO company_notebooks_v2 (company_id, url, updated_by, updated_at)
  SELECT company_id, url, updated_by, updated_at FROM company_notebooks;
DROP TABLE company_notebooks;
ALTER TABLE company_notebooks_v2 RENAME TO company_notebooks;
