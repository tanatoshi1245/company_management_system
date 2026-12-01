import { vi } from 'vitest';

/**
 * テストの「今日」を固定する（全テスト共通の setupFiles）。
 * サンプルデータ（src/worker/bq/fixtures）は今日の日付から作るので、実行する日によって中身が変わる
 * （契約期間・掲載中の求人・月ごとの乱数）。月初（当月のデータが 1 日も無い日）や月が変わった日に、
 * 「〜の企業が 1 社はある」といった検証が落ちていた（2026-12-01 に 5 件）。日付を固定して、いつ実行しても同じ結果にする。
 * Date だけを差し替え、時計は進める（setTimeout などのタイマーは本物のまま。waitFor が動く）。
 * 個別に別の日付で試したいテストは、その中で vi.setSystemTime() を呼ぶ
 */
export const TEST_NOW = '2026-11-30T03:00:00.000Z'; // 2026-11-30 12:00 JST

vi.useFakeTimers({ toFake: ['Date'], shouldAdvanceTime: true });
vi.setSystemTime(new Date(TEST_NOW));
