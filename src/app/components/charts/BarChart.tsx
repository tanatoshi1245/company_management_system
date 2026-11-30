import { useState, type MouseEvent } from 'react';
import { useWidth } from './useWidth';
import { ChartTooltip, type TipState } from './ChartTooltip';
import { tc } from '../../i18n/common';
import { axisTicks, niceMax } from './DualLineChart';

export interface BarDatum {
  key: string;
  /** 軸の表示名 */
  label: string;
  /** ツールチップの見出し（無ければ label） */
  tip?: string;
  value: number;
}

const PAD = { l: 44, r: 12, t: 16, b: 22 };

/**
 * 縦棒（時系列の量。1 系列・1 色）。棒は最大 24px、上端だけ 4px の角丸、基線から伸ばす。値は棒の上（棒が細いときはホバーのツールチップだけ）。
 * 色は量の 1 色（--seq-4）。良し悪しの意味は持たせない
 */
export function ColumnChart({ data, format, ariaLabel, height = 200, color = '--seq-4' }: { data: BarDatum[]; format: (v: number) => string; ariaLabel: string; height?: number; color?: string }) {
  const [ref, w] = useWidth<HTMLDivElement>(480);
  const [tip, setTip] = useState<TipState | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  const n = data.length;
  // データが無いときも同じ入れ物（ref）を描く（あとからデータが届いたときに幅の計測が効くように）
  if (!n) {
    return (
      <div className="chart" ref={ref} style={{ position: 'relative' }}>
        <div className="empty">{tc().noData}</div>
      </div>
    );
  }
  const max = niceMax(Math.max(0, ...data.map((d) => d.value)));
  const iw = Math.max(40, w - PAD.l - PAD.r);
  const ih = height - PAD.t - PAD.b;
  const band = iw / n;
  const bw = Math.max(2, Math.min(24, band - 4));
  const cx = (i: number) => PAD.l + band * (i + 0.5);
  const sy = (v: number) => PAD.t + (1 - v / max) * ih;
  const ticks = axisTicks(max);
  const step = n > 8 ? Math.ceil(n / 7) : 1;
  const showValues = band >= 30;
  const onMove = (e: MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const i = Math.max(0, Math.min(n - 1, Math.floor((e.clientX - rect.left - PAD.l) / band)));
    setHover(i);
    setTip({ x: cx(i), y: PAD.t, content: (<div><b>{data[i].tip ?? data[i].label}</b><div><span className="num">{format(data[i].value)}</span></div></div>) });
  };
  const onLeave = () => {
    setHover(null);
    setTip(null);
  };
  /** 上端だけ角丸の棒 */
  const bar = (x: number, y: number, bw2: number, h: number): string => {
    const r = Math.min(4, bw2 / 2, h);
    return `M${x},${y + h} L${x},${y + r} Q${x},${y} ${x + r},${y} L${x + bw2 - r},${y} Q${x + bw2},${y} ${x + bw2},${y + r} L${x + bw2},${y + h} Z`;
  };
  return (
    <div className="chart" ref={ref} style={{ position: 'relative' }}>
      <svg width={w} height={height} role="img" aria-label={ariaLabel} onMouseMove={onMove} onMouseLeave={onLeave}>
        {ticks.map((t, ti) => (
          <g key={`t${ti}`}>
            <line x1={PAD.l} x2={PAD.l + iw} y1={sy(t)} y2={sy(t)} stroke="var(--grid)" strokeWidth="1" />
            <text x={PAD.l - 6} y={sy(t) + 4} textAnchor="end" className="tick">
              {format(t)}
            </text>
          </g>
        ))}
        {data.map((d, i) => {
          const h = Math.max(0, PAD.t + ih - sy(d.value));
          return (
            <g key={d.key} data-bar={d.key} opacity={hover === null || hover === i ? 1 : 0.55}>
              {h > 0 ? <path d={bar(cx(i) - bw / 2, sy(d.value), bw, h)} fill={`var(${color})`} /> : null}
              {showValues ? (
                <text x={cx(i)} y={sy(d.value) - 4} textAnchor="middle" className="value">
                  {format(d.value)}
                </text>
              ) : null}
              {i % step === 0 || i === n - 1 ? (
                <text x={cx(i)} y={height - 6} textAnchor="middle" className="tick">
                  {d.label}
                </text>
              ) : null}
            </g>
          );
        })}
      </svg>
      <ChartTooltip tip={tip} width={w} />
    </div>
  );
}

/**
 * 横棒の一覧（項目どうしの比較・順位。大きい順に渡す）。棒は 1 色、値は棒の先に出す。項目が多いときは上位だけ渡す。
 * HTML で組む（長い項目名を折り返さず省略し、title で全文を出す）
 */
export function HBarList({ data, format, ariaLabel, color = '--seq-4' }: { data: BarDatum[]; format: (v: number) => string; ariaLabel: string; color?: string }) {
  if (!data.length) return <div className="empty">{tc().noData}</div>;
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <ul className="hbar-list" role="list" aria-label={ariaLabel}>
      {data.map((d) => (
        <li key={d.key} data-bar={d.key} title={`${d.tip ?? d.label}: ${format(d.value)}`}>
          <span className="lbl">{d.label}</span>
          <span className="track">
            <span className="fill" style={{ width: `${(d.value / max) * 100}%`, background: `var(${color})` }} />
          </span>
          <span className="num val">{format(d.value)}</span>
        </li>
      ))}
    </ul>
  );
}
