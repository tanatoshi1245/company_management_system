import type { ReactNode } from 'react';

/** 項目名 : 値 の並び（契約の内容・条件）。空の値の行は出さない */
export function KeyRows({ rows }: { rows: [string, string][] }) {
  return (
    <dl className="cd-contract-rows">
      {rows
        .filter(([, v]) => v !== '')
        .map(([k, v]) => (
          <div key={k} className="cd-contract-row">
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
    </dl>
  );
}

/** 番号つきの段階（上 = 何を、下 = いつ・どうする）。gold = 強調する段階（0 始まり） */
export function Steps({ steps, gold = -1, testId }: { steps: [string, ReactNode][]; gold?: number; testId?: string }) {
  return (
    <div className="step-flow cd-contract-steps" style={{ gridAutoFlow: 'row', gridTemplateColumns: `repeat(${steps.length}, 1fr)`, gridTemplateRows: 'auto 1fr', columnGap: 14, rowGap: 8 }} data-testid={testId}>
      {steps.map(([what, body], i) => (
        <div key={what} style={{ display: 'contents' }}>
          <div className="rs-when" style={{ gridColumn: i + 1, gridRow: 1 }}>
            <span className="num rs-when-no">{String(i + 1).padStart(2, '0')}</span>
            <span className="rs-when-text">{what}</span>
          </div>
          <div className={`step-box${i === gold ? ' gold' : ''}`} style={{ gridColumn: i + 1, gridRow: 2 }}>
            <div className="rs-next-what">{body}</div>
          </div>
        </div>
      ))}
    </div>
  );
}

/** 番号つきの 1 文のカードの列（現状・課題・お願い事項） */
export function PointList({ title, tone, items, none }: { title: string; tone: 'good' | 'warn' | 'neutral'; items: string[]; none: string }) {
  return (
    <div className="cd-col" data-col={tone}>
      <div className={`cd-col-head cd-col-head--${tone}`}>{title}</div>
      <div className="cd-col-items">
        {items.length ? (
          items.map((t, i) => (
            <div key={i} className={`card-soft rs-card rs-edge--${tone} cd-point`}>
              <span className="num cd-point-no">{String(i + 1).padStart(2, '0')}</span>
              <span className="cd-point-text">{t}</span>
            </div>
          ))
        ) : (
          <div className="cd-point-none">{none}</div>
        )}
      </div>
    </div>
  );
}
