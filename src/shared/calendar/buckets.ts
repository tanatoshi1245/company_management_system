import { addDays, diffDays, startOfWeek } from './periods';

/** 企業ページの期間の粒度: month = 月別（既定）/ week = 週別（月曜始まり）/ day = 日別 */
export const GRAINS = ['month', 'week', 'day'] as const;
export type Grain = (typeof GRAINS)[number];

/** 日別で一度に見られる最大日数（グラフの点数とマートの読み取り量を抑える） */
export const MAX_DAY_RANGE = 93;

export interface Bucket {
  /** バケツの最初の日（期間の開始で切る） */
  start: string;
  /** バケツの最後の日（期間の終了で切る） */
  end: string;
}

/** 日付 → そのバケツのキー（week = その週の月曜日、day = その日） */
export function bucketKey(ymd: string, grain: 'week' | 'day'): string {
  return grain === 'week' ? startOfWeek(ymd) : ymd;
}

/** from〜to を grain で区切った連続のバケツ（古い順）。week の先頭 / 末尾は期間で切る */
export function eachBucket(from: string, to: string, grain: 'week' | 'day'): Bucket[] {
  const out: Bucket[] = [];
  if (from > to) return out;
  if (grain === 'day') {
    for (let d = from; d <= to; d = addDays(d, 1)) out.push({ start: d, end: d });
    return out;
  }
  let s = startOfWeek(from);
  while (s <= to) {
    const e = addDays(s, 6);
    out.push({ start: s < from ? from : s, end: e > to ? to : e });
    s = addDays(s, 7);
  }
  return out;
}

/** 期間の日数（両端を含む） */
export function rangeDays(from: string, to: string): number {
  return diffDays(from, to) + 1;
}
