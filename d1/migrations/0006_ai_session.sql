-- ② スカウト文面の作成を Claude Code のセッションで行う方式（docs/AI機能.md「セッションで作る方式」。2026-12-02 ユーザー指示）。
-- Worker が発火（claude.ai のスケジュールタスクの API トリガー）→ セッションが /hook/ai/jobs/:id/context を読んで文面を作り、
-- /hook/ai/jobs/:id/result へ返す。Vertex AI は使わない。
-- ai_jobs の以前のセッション方式の列（session_url・token_hash・token_expires_at・fired_at）を、そのまま使う。
-- context_json = セッションへ渡す内容（依頼の入力・求人の内容・分析対象の数値と上位の文面・3 つのモデルの作り方）。
-- 依頼ごとに一時的に置き、結果を受け取ったとき・失敗したとき・消したときに NULL に戻す（上位の文面を残し続けない）。
ALTER TABLE ai_jobs ADD COLUMN context_json TEXT;
