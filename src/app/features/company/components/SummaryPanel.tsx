import type React from 'react';
import { Help } from '../../../components/ui/Help';
import { fmtInt } from '../../../lib/format';

export interface SummaryStat {
  key: string;
  label: string;
  value: number | null;
  /** 件数以外（率など）の表示。あるときは value の代わりにこの文字列を出す（value が null なら「–」） */
  display?: string;
  unit?: string;
  note?: string;
  zero?: boolean;
}

/** 実績の数値タイル（選択期間の累積）。求人関連 / スカウト関連 / 選考状況で 1 枚ずつ。cols = タイルの列数 */
export function SummaryPanel({ title, help, lead, stats, testId, cols = 'four', action }: { title: string; help: string; lead: string; stats: SummaryStat[]; testId: string; cols?: 'four' | 'five' | 'six'; action?: React.ReactNode }) {
  return (
    <section className="card" aria-label={title} data-testid={testId}>
      <div className="card-head">
        <h2>
          {title} <Help text={help} />
        </h2>
        <span className="lead">{lead}</span>
        {action}
      </div>
      <div className={`stat-grid ${cols}`}>
        {stats.map((st) => (
          <div key={st.key} className={`stat${st.zero ? ' zero' : ''}`} data-stat={st.key} title={st.note}>
            <span className="t">{st.label}</span>
            <span className="v num">
              {st.value === null ? '–' : (st.display ?? fmtInt(st.value))}
              {st.unit && st.value !== null ? <span className="u">{st.unit}</span> : null}
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}
