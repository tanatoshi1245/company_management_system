-- 月次レポートの入力を、場面（scene: regular = 定例 / renewal = 更新）ごとに持てるようにする（docs/月次レポート.md。2026-12-16）。
-- それまでは 企業 × 対象月 で 1 行。同じ月に、定例の資料と更新の資料の両方を作れるようにする。
-- SQLite は主キーを変更できないので、作り直す。それまでの行は「定例」として引き継ぐ（中身の読み替えは Worker の migrateCsDeckInput）。
CREATE TABLE cs_decks_v2 (
  company_id INTEGER NOT NULL,
  month TEXT NOT NULL CHECK (month GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]'),
  scene TEXT NOT NULL CHECK (scene IN ('regular', 'renewal')),
  input_json TEXT NOT NULL,
  updated_by TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (company_id, month, scene)
);
INSERT INTO cs_decks_v2 (company_id, month, scene, input_json, updated_by, updated_at)
  SELECT company_id, month, 'regular', input_json, updated_by, updated_at FROM cs_decks;
DROP TABLE cs_decks;
ALTER TABLE cs_decks_v2 RENAME TO cs_decks;
