import { useLayoutEffect, useRef, useState } from 'react';

/**
 * スライド用のチャート（インライン SVG）。複製元: AI 機能のレポート（features/ai/report/slides/charts.tsx。slide_creator の規約）。
 * 月次レポートでは、**指標ごとに 1 枚の小さな折れ線**（1 系列・1 軸）にする。閲覧（数千）と応募（数十）のように桁の違う指標を
 * 1 つの軸に重ねない（小さい方が平らに見えるため。dataviz の規約「軸は 1 つ・桁の違う指標は小さなグラフを並べる」）。
 * 色は 1 系列なので 1 色（ネイビー系）。配色の検証の記録は components/charts/README.md。
 * スライドは PDF（画像）にして渡すので、ホバーの仕組みは持たない（点に乗せたときの値だけ、ブラウザ標準のツールチップで出す）。
 */

/** 線と点の色（slide_creator の系列 1 番目と同じ） */
export const DECK_LINE = '#3f43b0';

/** グラフの文字（SVG の 1 = スライドの 1px）。目盛 11pt・点の値 12pt。PDF の画像化でも同じ大きさになるよう、属性でも書く */
const TICK = { fontSize: 22, fill: '#767c96' } as const;
const VALUE = { fontSize: 24, fontWeight: 700, fill: '#15182d' } as const;

const nf = new Intl.NumberFormat('ja-JP', { maximumFractionDigits: 1 });
export const fmtNum = (v: number): string => nf.format(v);

const MONTHS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** "2026-01" → "1月" / "Jan"（先頭と 1 月だけ年を付ける） */
export function monthLabel(ym: string, withYear: boolean, lang: 'ja' | 'en' = 'ja'): string {
  const [y, m] = ym.split('-');
  const year = withYear || Number(m) === 1;
  if (lang === 'en') return year ? `${MONTHS_EN[Number(m) - 1]} ${y}` : MONTHS_EN[Number(m) - 1];
  return year ? `${y}年${Number(m)}月` : `${Number(m)}月`;
}

/** 軸の目盛（きりのよい数。0 を含む。3〜5 本） */
export function niceTicks(max: number): number[] {
  const hi = Math.max(1, max);
  const raw = hi / 3;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const step = Math.max(1, [1, 2, 2.5, 5, 10].map((k) => k * pow).find((s) => s >= raw) ?? 10 * pow);
  const out: number[] = [];
  for (let v = 0; v < hi + step * 0.999; v += step) out.push(Number(v.toPrecision(12)));
  return out;
}

/** 置き場所が測れないとき（テストの jsdom など）の大きさ */
const FALLBACK = { w: 820, h: 300 };
const M = { l: 92, r: 40, t: 46, b: 52 };
/** 最初と最後の点を、軸の目盛の文字・枠から離す幅（点の上の値が、目盛の文字に重ならないように） */
const PAD = 56;

/**
 * グラフを描く箱の大きさを、スライド上の px（1920×1080 の座標）で返す。
 * 本文は SlideFrame が倍率 --z で拡大・縮小するので、箱の大きさ（拡大前）× --z がスライド上の大きさになる。
 * viewBox をこの大きさにすると SVG の 1 = スライドの 1px になり、文字の大きさが倍率に左右されない。
 */
function useSlideBox(): [React.RefObject<HTMLDivElement | null>, { w: number; h: number }] {
  const ref = useRef<HTMLDivElement | null>(null);
  const [box, setBox] = useState(FALLBACK);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const z = parseFloat(getComputedStyle(el).getPropertyValue('--z')) || 1;
      const w = Math.round(el.clientWidth * z);
      const h = Math.round(el.clientHeight * z);
      if (w > 200 && h > 120) setBox((b) => (b.w === w && b.h === h ? b : { w, h }));
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, box];
}

export interface TrendPoint {
  month: string;
  value: number;
}

/** 1 つの指標の月次の推移（折れ線・1 系列）。すべての点に値を出す（月は多くて 6 つ） */
export function MetricTrend({ name, unit, points, lang = 'ja' }: { name: string; unit: string; points: TrendPoint[]; lang?: 'ja' | 'en' }) {
  const [boxRef, { w: W, h: H }] = useSlideBox();
  const ticks = niceTicks(Math.max(...points.map((p) => p.value), 0));
  const top = ticks[ticks.length - 1] || 1;
  const pw = W - M.l - M.r;
  const ph = H - M.t - M.b;
  const xOf = (i: number) => M.l + (points.length > 1 ? PAD + (i / (points.length - 1)) * (pw - PAD * 2) : pw / 2);
  const yOf = (v: number) => M.t + ph - (v / top) * ph;
  const range = `${monthLabel(points[0]?.month ?? '', true, lang)}${lang === 'en' ? ' – ' : '〜'}${monthLabel(points[points.length - 1]?.month ?? '', true, lang)}`;
  const label = lang === 'en' ? `${name} by month (${range})` : `${name}の月次の推移（${range}）`;
  // 点が多いとき（7 つ以上）は、値と月のラベルが重なるので間引く: 値は最初・最後・最大だけ、月は 1 つおき（最後の月は必ず出す）
  const dense = points.length > 6;
  const maxAt = points.reduce((best, p, i) => (p.value > points[best].value ? i : best), 0);
  const showValue = (i: number) => !dense || i === 0 || i === points.length - 1 || i === maxAt;
  const showMonth = (i: number) => !dense || (points.length - 1 - i) % 2 === 0;
  return (
    <div ref={boxRef} className="rs-chart-box" data-testid="metric-trend" data-metric={name}>
      <svg className="chart-svg rs-chart-svg" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} preserveAspectRatio="xMidYMid meet">
        {ticks.map((t) => (
          <g key={t}>
            <line className={t === 0 ? 'axis' : 'grid-line'} x1={M.l} x2={W - M.r} y1={yOf(t)} y2={yOf(t)} />
            <text className="rs-tick" {...TICK} x={M.l - 14} y={yOf(t)} textAnchor="end" dominantBaseline="central">
              {fmtNum(t)}
            </text>
          </g>
        ))}
        {points.map((p, i) =>
          showMonth(i) ? (
            <text key={p.month} className="rs-tick" {...TICK} x={xOf(i)} y={H - M.b + 36} textAnchor="middle">
              {monthLabel(p.month, i === 0, lang)}
            </text>
          ) : null,
        )}
        <polyline points={points.map((p, i) => `${xOf(i)},${yOf(p.value)}`).join(' ')} fill="none" stroke={DECK_LINE} strokeWidth={4} strokeLinejoin="round" strokeLinecap="round" />
        {points.map((p, i) => (
          <g key={p.month}>
            {/* 白い縁（2px）で、線と重なっても読めるようにする */}
            <circle cx={xOf(i)} cy={yOf(p.value)} r={8} fill={DECK_LINE} stroke="#ffffff" strokeWidth={2.5} />
            {showValue(i) ? (
              <text className="rs-end" {...VALUE} x={xOf(i)} y={yOf(p.value) - 20} textAnchor="middle">
                {fmtNum(p.value)}
              </text>
            ) : null}
            <circle cx={xOf(i)} cy={yOf(p.value)} r={20} fill="transparent">
              <title>{`${name} ${monthLabel(p.month, true, lang)}: ${fmtNum(p.value)}${unit}`}</title>
            </circle>
          </g>
        ))}
      </svg>
    </div>
  );
}
