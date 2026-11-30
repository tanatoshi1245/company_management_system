import { fmtMonthShort } from '../../../../shared/calendar/periods';
import { fmtMd, fmtMdDow, fmtMdRange } from '../../../lib/format';
import type { CompanyModel } from '../companyModel';

/**
 * 推移グラフ・表の x 軸の表示。月別 = 月（「11月」）、週別 = 週の最初の日（目盛「11/23」、ツールチップ「11/23〜11/29」）、日別 = 日（目盛「11/23」、ツールチップ「11/23（月）」）
 */
export function trendAxis(m: Pick<CompanyModel, 'grain' | 'bucketEnd'>): { tick: (key: string) => string; tip: (key: string) => string } {
  if (m.grain === 'week') return { tick: fmtMd, tip: (k) => fmtMdRange(k, m.bucketEnd[k] ?? k) };
  if (m.grain === 'day') return { tick: fmtMd, tip: fmtMdDow };
  return { tick: fmtMonthShort, tip: fmtMonthShort };
}

/** 推移の見出し横の期間（「9月〜11月」/「9/1〜11/29」） */
export function trendRange(m: Pick<CompanyModel, 'grain' | 'bucketEnd'>, keys: string[], sep: string): string {
  if (!keys.length) return '';
  const first = keys[0];
  const last = keys[keys.length - 1];
  if (m.grain === 'month') return `${fmtMonthShort(first)}${sep}${fmtMonthShort(last)}`;
  return `${fmtMd(first)}${sep}${fmtMd(m.bucketEnd[last] ?? last)}`;
}
