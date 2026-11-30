import { useState } from 'react';
import type { JobRow, JobsResponse } from '../../../../shared/schema/company';
import { JOB_CONDITION_TYPES, JOB_LEVEL_ORDER, SALARY_BANDS, type JobConditionType } from '../../../../shared/labels';
import { jobConditionLabel } from '../../../../shared/i18n/labels';
import { trv } from '../../../../shared/i18n/values';
import { PieChart, type PieSlice } from '../../../components/charts/PieChart';
import { Help } from '../../../components/ui/Help';
import { Notice } from '../../../components/ui/Notice';
import { Skeleton } from '../../../components/ui/Skeleton';
import { tc } from '../../../i18n/common';
import { tp } from '../locale.panels';

/** 条件が空のときの値（データのキー。表示するところで trv() を通す） */
const UNSET = '未設定';

/** 求人 1 件 = 1 で数えた内訳。語学レベルは段階の高い順、年収帯は帯の順、他は件数順。未設定は末尾（PieChart の (未入力) 扱い） */
export function jobConditionRows(jobs: JobsResponse | null, type: JobConditionType): PieSlice[] {
  const m = new Map<string, number>();
  for (const r of jobs?.rows ?? []) {
    if (!r.cond) continue;
    const v = r.cond[type] || UNSET;
    m.set(v, (m.get(v) ?? 0) + 1);
  }
  const order: readonly string[] | null = type === 'japanese' || type === 'english' ? JOB_LEVEL_ORDER : type === 'salary' ? SALARY_BANDS : null;
  const idx = (v: string) => (order ? (order.indexOf(v) === -1 ? order.length : order.indexOf(v)) : 0);
  return Array.from(m, ([label, value]) => ({ label, value }))
    .sort((a, b) => (a.label === UNSET ? 1 : b.label === UNSET ? -1 : order ? idx(a.label) - idx(b.label) || b.value - a.value : b.value - a.value))
    .map((r) => ({ label: r.label === UNSET ? '(未入力)' : r.label, value: r.value }));
}

/**
 * 掲載した求人の条件（日本語レベル / 英語レベル / 勤務地 / 職種 / 年収幅）。求人ごとの実績の表と同じ応答（/jobs）から、
 * 未選択なら求人 1 件 = 1 で数えた円グラフ（企業への直接応募の行は数えない）、求人フィルタで 1 件を選んでいればその求人の条件を一覧で出す（2026-11-02〜）
 */
export function JobConditionsPanel({ jobs, state, errorCode, range, selected }: { jobs: JobsResponse | null; state: 'loading' | 'error' | 'ready'; errorCode: string | null; range: string; selected: string }) {
  const t0 = tp().cond;
  const c0 = tc();
  const [type, setType] = useState<JobConditionType>('japanese');
  const rows = jobConditionRows(jobs, type);
  const n = (jobs?.rows ?? []).filter((r) => r.cond).length;
  const one: JobRow | null = selected ? ((jobs?.rows ?? []).find((r) => r.key === selected) ?? null) : null;
  const loading = state === 'loading' && !jobs;
  const failed = state === 'error' && !jobs;
  const lead = selected ? t0.leadJob(range, one ? one.title : selected === 'direct' ? trv('企業への直接応募') : t0.jobNo(selected)) : n ? t0.leadCount(range, n) : c0.ofPeriod(range);
  return (
    <section className="card" aria-label={t0.title} data-testid="job-conditions">
      <div className="card-head">
        <h2>
          {t0.title} <Help text={t0.help} />
        </h2>
        <span className="lead">{lead}</span>
      </div>
      {selected && !loading && !failed ? (
        one?.cond ? (
          <dl className="kv" data-testid="job-cond-one" aria-label={t0.oneAria(one.title)}>
            {JOB_CONDITION_TYPES.map((t) => (
              <div key={t}>
                <dt>{jobConditionLabel(t)}</dt>
                <dd>{trv(one.cond![t] || UNSET)}</dd>
              </div>
            ))}
          </dl>
        ) : one ? (
          <div className="empty">{t0.directNoCond}</div>
        ) : (
          <div className="empty">{t0.jobNoData}</div>
        )
      ) : null}
      {selected && !loading && !failed ? null : (
      <div className="tabs" role="tablist" aria-label={t0.tabsAria}>
        {JOB_CONDITION_TYPES.map((t) => (
          <button key={t} type="button" role="tab" aria-selected={type === t} className={type === t ? 'on' : ''} onClick={() => setType(t)}>
            {jobConditionLabel(t)}
          </button>
        ))}
      </div>
      )}
      {selected && !loading && !failed ? null : loading ? (
        <Skeleton variant="tile" />
      ) : failed ? (
        errorCode === 'bq' ? (
          <Notice tone="warn">{t0.bqPending}</Notice>
        ) : (
          <div className="empty">{t0.loadError}</div>
        )
      ) : rows.length ? (
        <PieChart rows={rows} ariaLabel={t0.chartAria(jobConditionLabel(type))} unit={c0.unit.count} />
      ) : (
        <div className="empty">{t0.empty}</div>
      )}
    </section>
  );
}
