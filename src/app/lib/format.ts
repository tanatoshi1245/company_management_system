// 複製元: sales_dashboard_IS-FS_ver2 の src/app/lib/format.ts。変更点: 比率・日数・簡略表記を追加、金額系を削除。言葉を含む書式は表示言語（src/shared/i18n/lang.ts）に従う。
import { byLang, getLang } from '../../shared/i18n/lang';
export function fmtInt(n: number | null | undefined): string {
  if (n === null || n === undefined || Number.isNaN(n)) return '–';
  return Math.round(n).toLocaleString('ja-JP');
}

/** 0.812 → "81%"。digits で小数桁 */
export function fmtRate(r: number | null | undefined, digits = 0): string {
  if (r === null || r === undefined || !Number.isFinite(r)) return '–';
  return `${(r * 100).toFixed(digits)}%`;
}

/** 分子 / 分母 → "81%" */
export function fmtPct(num: number, den: number, digits = 0): string {
  if (!den) return '–';
  return fmtRate(num / den, digits);
}

/** 1.17 → "1.17×" */
export function fmtRatio(r: number | null | undefined): string {
  if (r === null || r === undefined || !Number.isFinite(r)) return '–';
  return `${r.toFixed(2)}×`;
}

/** 小数 1 桁（0.5 → "0.5"、12 → "12"） */
export function fmtNum(n: number | null | undefined, digits = 1): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return '–';
  return Number.isInteger(n) ? n.toLocaleString('ja-JP') : n.toLocaleString('ja-JP', { maximumFractionDigits: digits, minimumFractionDigits: 0 });
}

/** 12345 → "1.2万"（狭い場所用） */
export function fmtCompact(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return '–';
  const a = Math.abs(n);
  if (getLang() === 'en') {
    if (a >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
    if (a >= 10_000) return `${(n / 1_000).toFixed(a >= 100_000 ? 0 : 1)}K`;
    return Math.round(n).toLocaleString('en-US');
  }
  if (a >= 100_000_000) return `${(n / 100_000_000).toFixed(1)}億`;
  if (a >= 10_000) return `${(n / 10_000).toFixed(a >= 100_000 ? 0 : 1)}万`;
  return Math.round(n).toLocaleString('ja-JP');
}

/** YYYY-MM-DD → M/D */
export function fmtMd(ymd: string | null | undefined): string {
  if (!ymd) return '';
  const [, m, d] = ymd.split('-');
  return `${Number(m)}/${Number(d)}`;
}

/** YYYY-MM-DD → YYYY/M/D */
export function fmtYmd(ymd: string | null | undefined): string {
  if (!ymd) return '–';
  const [y, m, d] = ymd.split('-');
  return `${y}/${Number(m)}/${Number(d)}`;
}

export function daysBetween(a: string, b: string): number {
  return Math.round((new Date(`${b}T00:00:00Z`).getTime() - new Date(`${a}T00:00:00Z`).getTime()) / 86_400_000);
}

/** "3 日前" / "今日" / "1 日前"。null は "記録なし" */
export function fmtDaysAgo(ymd: string | null | undefined, today: string): string {
  if (!ymd) return byLang('記録なし', 'No record');
  const d = daysBetween(ymd, today);
  if (d <= 0) return byLang('今日', 'Today');
  if (d === 1) return byLang('昨日', 'Yesterday');
  return byLang(`${d} 日前`, `${d} days ago`);
}

/** 残り日数の表示: "残 45 日" / "終了" / "無期限" */
export function fmtDaysLeft(days: number | null | undefined): string {
  if (days === null || days === undefined) return byLang('無期限', 'No end date');
  if (days < 0) return byLang(`終了 ${-days} 日前`, `Ended ${-days} ${-days === 1 ? 'day' : 'days'} ago`);
  if (days === 0) return byLang('本日終了', 'Ends today');
  return byLang(`残 ${days} 日`, `${days} ${days === 1 ? 'day' : 'days'} left`);
}

/** YYYY-MM-DD → "11/23（月）" / "Mon 11/23"（日別の推移の目盛・ツールチップ） */
export function fmtMdDow(ymd: string): string {
  const dow = new Date(`${ymd}T00:00:00Z`).getUTCDay();
  return byLang(`${fmtMd(ymd)}（${'日月火水木金土'[dow]}）`, `${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][dow]} ${fmtMd(ymd)}`);
}

/** 期間 "11/23〜11/29"（同じ日なら 1 つだけ）。英語は "11/23–11/29" */
export function fmtMdRange(from: string, to: string): string {
  return from === to ? fmtMd(from) : `${fmtMd(from)}${byLang('〜', '–')}${fmtMd(to)}`;
}

/** 数 + 単位。日本語は "12 件"、英語は単位を後ろに空白つきで（"12 jobs"）。unit は今の言語の文字列を渡す */
export function withUnit(n: number | null | undefined, unit: string): string {
  return `${fmtInt(n)} ${unit}`;
}
