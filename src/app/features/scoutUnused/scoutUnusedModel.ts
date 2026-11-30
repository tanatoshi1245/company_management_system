import type { BoardCompany } from '../../../shared/schema/board';

export type RegStatus = 'none' | 'done' | 'unsynced';
/** 登録状況の日本語の表示名（画面は locale の statusLabel を使う。テスト・文書用に残す） */
export const REG_STATUS_LABEL: Record<RegStatus, string> = { none: '未登録', done: '登録済み', unsynced: 'BQ 未反映' };

/** 登録の対象外の企業種別（DA・RPO は Daijob 側でスカウトを運用、NW はスカウト枠の無い Network 契約） */
export const SCOUT_UNUSED_EXCLUDED_TYPES: ReadonlySet<string> = new Set(['DA', 'RPO', 'NW']);

/**
 * スカウト未使用の企業 = 前月に 1 日でも求人を掲載し（jobsInMonth > 0）、前月の送信が 0 件で、今日時点で契約中（active / ending_30d）の企業。DA / RPO / NW 以外（2026-10-31〜）。
 * 枠数では絞らない（契約が終わると枠が 0 に戻るため）。`/api/board?month=<前月>` の m は前月の値、state は今日時点の契約状態
 */
export function isScoutUnused(c: BoardCompany): boolean {
  return (c.state === 'active' || c.state === 'ending_30d') && c.m.sent === 0 && c.m.jobsInMonth > 0 && !SCOUT_UNUSED_EXCLUDED_TYPES.has(c.type);
}
