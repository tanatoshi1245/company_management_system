import { useState, type MouseEvent } from 'react';
import { useWidth } from './useWidth';
import { ChartTooltip, type TipState } from './ChartTooltip';
import { fmtMonthShort } from '../../../shared/calendar/periods';
import { tc } from '../../i18n/common';

export interface LineSeries {
  key: string;
  label: string;
  values: (number | null)[];
  /** CSS 変数（--cat-1 / --cat-2）または色コード（#2a78d6。理由ごとの識別色など） */
  color: string;
}

/** 色の指定 → CSS の値（`--cat-1` → `var(--cat-1)`、色コードはそのまま） */
const paint = (c: string): string => (c.startsWith('--') ? `var(${c})` : c);

const PAD = { l: 44, r: 24, t: 12, b: 22 };

export function niceMax(v: number): number {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  const n = v / p;
  const m = n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10;
  return m * p;
}

/**
 * 0〜max の目盛。件数（整数）の軸で 12.5 のような端数が出ないよう、4 等分できなければ 5 等分 / 2 等分にする（max = 50 → 0, 10, …, 50）。
 * max が 1〜3 のときは 1 刻み（0.5 刻みにすると、整数に丸めた目盛が 1, 2, 2 のように重なる。日別は件数が小さいのでよく起きる）
 */
export function axisTicks(max: number): number[] {
  const parts = Number.isInteger(max) && max >= 1 && max < 4 ? max : max < 4 || Number.isInteger(max / 4) ? 4 : Number.isInteger(max / 5) ? 5 : 2;
  return Array.from({ length: parts + 1 }, (_, i) => (max * i) / parts);
}

/**
 * 折れ線（既定は月次の 2 本。週別 / 日別や 3 本以上にも使う）。凡例 + ホバーのツールチップ（縦線と点）。
 * x 軸のキー（months）は既定で月（YYYY-MM）。週・日のときは formatX / formatTip で目盛とツールチップの表示を渡す。
 * 軸は 1 本（2 本の系列を同じ目盛で描く）。閲覧と応募のように桁が違う組み合わせでも同じ軸にし、2 本の線の縦の差がそのまま件数の差になるようにする
 * （120 と 30 の差は 120 と 60 の差より広く見える。ユーザー指示 2026-11-11。それ以前の 2 軸（右軸 = 左軸 × 比率）は廃止）。
 * 各点の数値は線の上には出さず、カーソルを合わせたときのツールチップだけで見せる
 */
export function DualLineChart({ months, series, format, ariaLabel, partialLast = false, height = 200, formatX = fmtMonthShort, formatTip = formatX }: { months: string[]; series: LineSeries[]; format: (v: number) => string; ariaLabel: string; partialLast?: boolean; height?: number; /** 目盛の表示（既定は月） */ formatX?: (key: string) => string; /** ツールチップの見出し（既定は目盛と同じ） */ formatTip?: (key: string) => string }) {
  const [ref, w] = useWidth<HTMLDivElement>(480);
  const [tip, setTip] = useState<TipState | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  const n = months.length;
  const finite = (vals: (number | null)[]) => vals.filter((v): v is number => v !== null && Number.isFinite(v));
  /** 軸の最大値（全系列で共通） */
  const maxAll = niceMax(Math.max(0, ...finite(series.flatMap((s) => s.values))));
  const iw = Math.max(40, w - PAD.l - PAD.r);
  const ih = height - PAD.t - PAD.b;
  const sx = (i: number) => PAD.l + (n <= 1 ? iw / 2 : (i / (n - 1)) * iw);
  const sy = (v: number) => PAD.t + (1 - v / maxAll) * ih;
  const path = (vals: (number | null)[]) => {
    let d = '';
    let started = false;
    vals.forEach((v, i) => {
      if (v === null) {
        started = false;
        return;
      }
      d += `${started ? 'L' : 'M'}${sx(i).toFixed(1)},${sy(v).toFixed(1)} `;
      started = true;
    });
    return d.trim();
  };
  const ticks = axisTicks(maxAll);
  const step = n > 8 ? Math.ceil(n / 7) : 1;
  const onMove = (e: MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const i = Math.max(0, Math.min(n - 1, Math.round(((x - PAD.l) / iw) * (n - 1))));
    setHover(i);
    setTip({
      x: sx(i),
      y: PAD.t,
      content: (
        <div>
          <b>{formatTip(months[i])}{partialLast && i === n - 1 ? tc().partial : ''}</b>
          {series.map((s) => (
            <div key={s.key}>
              <span className="dot" style={{ background: paint(s.color) }} /> {s.label}: <span className="num">{s.values[i] === null ? '–' : format(s.values[i] as number)}</span>
            </div>
          ))}
        </div>
      ),
    });
  };
  const onLeave = () => {
    setHover(null);
    setTip(null);
  };
  // データが無いときも同じ入れ物（ref）を描く。あとからデータが届いたときに幅の計測（useWidth）が効くようにするため
  if (!n) {
    return (
      <div className="chart dual" ref={ref} style={{ position: 'relative' }}>
        <div className="empty">{tc().noData}</div>
      </div>
    );
  }
  return (
    <div className="chart dual" ref={ref} style={{ position: 'relative' }}>
      <div className="legend" aria-hidden="true">
        {series.map((s) => (
          <span key={s.key}>
            <span className="sw" style={{ background: paint(s.color) }} /> {s.label}
          </span>
        ))}
      </div>
      <svg width={w} height={height} role="img" aria-label={ariaLabel} onMouseMove={onMove} onMouseLeave={onLeave}>
        {ticks.map((t, ti) => (
          <g key={`l${ti}`}>
            <line x1={PAD.l} x2={PAD.l + iw} y1={sy(t)} y2={sy(t)} stroke="var(--grid)" strokeWidth="1" />
            <text x={PAD.l - 6} y={sy(t) + 4} textAnchor="end" className="tick left">
              {format(t)}
            </text>
          </g>
        ))}
        {months.map((m, i) =>
          i % step === 0 || i === n - 1 ? (
            <text key={m} x={sx(i)} y={height - 6} textAnchor="middle" className="tick">
              {formatX(m)}
            </text>
          ) : null,
        )}
        {hover !== null ? <line x1={sx(hover)} x2={sx(hover)} y1={PAD.t} y2={PAD.t + ih} stroke="var(--rule-strong)" strokeWidth="1" /> : null}
        {series.map((s) => (
          <g key={s.key} data-series={s.key}>
            <path d={path(s.values)} fill="none" stroke={paint(s.color)} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
            {hover !== null && s.values[hover] !== null ? <circle cx={sx(hover)} cy={sy(s.values[hover] as number)} r="4" fill={paint(s.color)} stroke="var(--surface)" strokeWidth="2" /> : null}
          </g>
        ))}
      </svg>
      <ChartTooltip tip={tip} width={w} />
    </div>
  );
}
