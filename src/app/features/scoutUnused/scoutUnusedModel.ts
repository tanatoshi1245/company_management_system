import type { BoardCompany } from '../../../shared/schema/board';
import { addMonths } from '../../../shared/calendar/periods';

export type RegStatus = 'none' | 'done' | 'unsynced';
/** 登録状況の日本語の表示名（画面は locale の statusLabel を使う。テスト・文書用に残す） */
export const REG_STATUS_LABEL: Record<RegStatus, string> = { none: '未登録', done: '登録済み', unsynced: 'BQ 未反映' };

/** 登録の対象外の企業種別（DA・RPO は Daijob 側でスカウトを運用、NW はスカウト枠の無い Network 契約） */
export const SCOUT_UNUSED_EXCLUDED_TYPES: ReadonlySet<string> = new Set(['DA', 'RPO', 'NW']);

/** 登録できる月の数: 前月から 3 か月前まで（2026-12-01 ユーザー指示。それまでは前月だけ） */
export const REGISTER_MONTHS_BACK = 3;

/** 登録できる対象月（新しい順）: 前月・2 か月前・3 か月前。current = 当月（meta.month） */
export function registerMonths(current: string): string[] {
  return Array.from({ length: REGISTER_MONTHS_BACK }, (_, i) => addMonths(current, -(i + 1)));
}

/** URL の month を確定させる。登録できる月（前月〜3 か月前）以外・空は前月 */
export function resolveRegisterMonth(current: string, urlMonth: string): string {
  const months = registerMonths(current);
  return months.includes(urlMonth) ? urlMonth : months[0];
}

/**
 * スカウト未使用の企業 = 対象月（前月〜3 か月前から選ぶ。既定は前月）に 1 日でも求人を掲載し（jobsInMonth > 0）、その月の送信が 0 件で、今日時点で契約中（active / ending_30d）の企業。DA / RPO / NW 以外（2026-10-31〜）。
 * 枠数では絞らない（契約が終わると枠が 0 に戻るため）。`/api/board?month=<対象月>` の m は対象月の値、state は今日時点の契約状態（過去の月を選んでも「今日時点で契約中」で絞る）
 */
export function isScoutUnused(c: BoardCompany): boolean {
  return (c.state === 'active' || c.state === 'ending_30d') && c.m.sent === 0 && c.m.jobsInMonth > 0 && !SCOUT_UNUSED_EXCLUDED_TYPES.has(c.type);
}
