import type { Env } from '../env';

/**
 * 月次レポート（/cs-deck）を出すか。
 *   CS_DECK_ENABLED = "1" … 出す / "0" … 出さない
 *   未設定           … テスト環境（APP_ENV = staging）だけ出す（2026-12-02 ユーザー指示「構築し終わったら staging のみ表示」）
 * 本番へ出すときは、本番の Worker の変数に CS_DECK_ENABLED = "1" を足す（docs/月次レポート.md「本番へ出すとき」）。
 */
export function csDeckEnabled(env: Pick<Env, 'CS_DECK_ENABLED' | 'APP_ENV'>): boolean {
  const v = (env.CS_DECK_ENABLED ?? '').trim();
  if (v === '1') return true;
  if (v === '0') return false;
  return (env.APP_ENV ?? '').trim() === 'staging';
}
