import { useMemo, useState } from 'react';
import type { JobHot, JobRow, JobsResponse } from '../../../../shared/schema/company';
import { normalizeQuery } from '../../../../shared/metrics/board';
import { HOTJOB_RECORD_START } from '../../../../shared/labels';
import { Help } from '../../../components/ui/Help';
import { Notice } from '../../../components/ui/Notice';
import { Skeleton } from '../../../components/ui/Skeleton';
import { Chip } from '../../../components/ui/Chip';
import { fmtInt, fmtMd, fmtRate, fmtYmd } from '../../../lib/format';
import { tc } from '../../../i18n/common';
import { t as tCompany } from '../locale';
import { cvRate } from '../companyModel';

/** 求人の表示名。「企業への直接応募」（マートの固定の題）は表示言語に合わせる */
export function jobLabelOf(r: JobRow | null | undefined, key: string): string {
  const t = tCompany().jobTable;
  if (r) return r.direct ? t.direct : r.title;
  return key === 'direct' ? t.direct : t.jobN(key);
}

/**
 * Hot Job 期間の表示。開始日が分かれば「MM/DD ~ MM/DD」、分からなければ（記録開始 2026-11-11 より前からの設定）「~MM/DD」。
 * 最後に観測した日が期限より前で止まっていれば終了はその日（期限前に外れた / 求人が非アクティブ化。詳細は title）
 */
export function hotJobLabel(h: JobHot | null, dataDate: string): { text: string; title: string } | null {
  if (!h) return null;
  const t = tCompany().jobTable;
  const endedEarly = h.lastSeen < h.to && h.lastSeen < dataDate;
  const end = endedEarly ? h.lastSeen : h.to;
  const text = h.from ? `${fmtMd(h.from)} ~ ${fmtMd(end)}` : `~${fmtMd(end)}`;
  const title = [h.startUnknown ? t.hotUnknownStart(HOTJOB_RECORD_START) : t.hotStart(h.from ?? ''), t.hotDue(h.to), endedEarly ? t.hotEndedEarly(h.lastSeen) : null].filter(Boolean).join(t.hotSep);
  return { text, title };
}

/** 求人タイトルの部分一致（NFKC・小文字・空白除去）と「掲載中のみ」（今日掲載中 = live）。空の検索は全件 */
export function filterJobRows(rows: JobRow[], q: string, liveOnly = false): JobRow[] {
  const n = normalizeQuery(q);
  return rows.filter((r) => (!liveOnly || r.live) && (!n || normalizeQuery(r.title).includes(n)));
}

/**
 * 求人単位の表（期間中の閲覧件数・応募件数・CV 率（応募 ÷ 閲覧。2026-12-02〜）。閲覧の多い順）と求人フィルタ。
 * 表の上のテキスト検索で入力のたびに表の行とプルダウンの選択肢が絞られる（予測絞り込み。URL には持たない）。
 * 「掲載中のみ」は今日掲載されている求人だけに絞る（URL の live=1）。更新日 = 求人の最終更新日（2026-11-30〜）。
 * 行クリックか上のプルダウンで求人を選ぶと、同じタブのカード・推移・円グラフと選考状況がその求人の分になる
 */
export function JobsTablePanel({ jobs, state, errorCode, selected, onSelect, range, dataDate, liveOnly = false, onLiveOnly }: { jobs: JobsResponse | null; state: 'loading' | 'error' | 'ready'; errorCode: string | null; selected: string; onSelect: (key: string) => void; range: string; dataDate: string; liveOnly?: boolean; onLiveOnly?: (v: boolean) => void }) {
  const t = tCompany().jobTable;
  const c0 = tc();
  const rows = jobs?.rows ?? [];
  const [q, setQ] = useState('');
  const shown = useMemo(() => filterJobRows(rows, q, liveOnly), [rows, q, liveOnly]);
  const current = rows.find((r) => r.key === selected) ?? null;
  const narrowing = normalizeQuery(q).length > 0 || liveOnly;
  const liveCount = useMemo(() => rows.filter((r) => r.live).length, [rows]);
  return (
    <section className="card" aria-label={t.title} data-testid="jobs-table">
      <div className="card-head">
        <h2>
          {t.title} <Help text={t.help} />
        </h2>
        <span className="lead">
          {c0.ofPeriod(range)}
          {rows.length ? (narrowing ? t.countShown(fmtInt(rows.length), fmtInt(shown.length)) : t.countAll(fmtInt(rows.length))) : ''}
        </span>
        <div className="job-filter">
          <Chip label={t.liveOnly} on={liveOnly} onClick={() => onLiveOnly?.(!liveOnly)} count={liveCount} disabled={!rows.length && !liveOnly} title={t.liveOnlyTitle} />
          <input type="search" className="ctl" placeholder={t.searchPlaceholder} aria-label={t.searchPlaceholder} value={q} onChange={(e) => setQ(e.target.value)} disabled={!rows.length} />
          <label htmlFor="job-filter">{t.jobLabel}</label>
          <select id="job-filter" className="ctl" value={selected} onChange={(e) => onSelect(e.target.value)} aria-label={t.filterAria} disabled={!rows.length && !selected}>
            <option value="">{c0.all}</option>
            {shown.map((r) => (
              <option key={r.key} value={r.key}>
                {jobLabelOf(r, r.key)}
              </option>
            ))}
            {current && !shown.includes(current) ? <option value={selected}>{t.outOfSearch(jobLabelOf(current, selected))}</option> : null}
            {selected && !current ? <option value={selected}>{t.noDataInPeriod(jobLabelOf(null, selected))}</option> : null}
          </select>
          {selected ? (
            <button type="button" className="btn ghost sm" onClick={() => onSelect('')}>
              {t.reset}
            </button>
          ) : null}
        </div>
      </div>
      {state === 'error' ? (
        <Notice tone="warn">{errorCode === 'bq' ? t.errBq : t.err}</Notice>
      ) : state === 'loading' && !jobs ? (
        <Skeleton variant="row" rows={4} />
      ) : shown.length ? (
        <div className="table-wrap">
          <table className="data compact jobs" aria-label={t.tableAria}>
            <thead>
              <tr>
                <th>{t.col.title}</th>
                <th>{t.col.period}</th>
                <th>{t.col.updated}</th>
                <th className="num">{t.col.views}</th>
                <th className="num">{t.col.apps}</th>
                <th className="num">{t.col.cvr}</th>
                <th className="hot">{t.col.hot}</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.key} aria-selected={selected === r.key} data-live={r.live ? '1' : '0'} onClick={() => onSelect(selected === r.key ? '' : r.key)} tabIndex={0} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ' ? (e.preventDefault(), onSelect(selected === r.key ? '' : r.key)) : undefined)} title={jobLabelOf(r, r.key)}>
                  <td className="title">{jobLabelOf(r, r.key)}</td>
                  <td className="nowrap muted small">{r.publishFrom ? `${fmtMd(r.publishFrom)}${c0.rangeSep}${r.publishTo ? fmtMd(r.publishTo) : r.live ? t.live : ''}` : r.live ? t.live : c0.none}</td>
                  <td className="nowrap muted small updated">{r.updatedOn ? fmtYmd(r.updatedOn) : c0.none}</td>
                  <td className="num">{r.direct ? <span className="muted">{c0.none}</span> : fmtInt(r.views)}</td>
                  <td className="num">{fmtInt(r.apps)}</td>
                  {/* CV 率 = その求人の 応募件数 ÷ 閲覧件数。閲覧 0 件と「企業への直接応募」（求人の閲覧が無い）は出さない */}
                  <td className="num cvr">{r.direct || cvRate(r.apps, r.views) === null ? <span className="muted">{c0.none}</span> : fmtRate(cvRate(r.apps, r.views), 1)}</td>
                  <td className="nowrap hot">
                    {(() => {
                      const hot = hotJobLabel(r.hot, dataDate);
                      return hot ? (
                        <span title={hot.title}>{hot.text}</span>
                      ) : (
                        <span className="muted">{c0.none}</span>
                      );
                    })()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : rows.length ? (
        <div className="empty">{normalizeQuery(q).length ? t.emptySearch(q) : t.emptyLive}</div>
      ) : (
        <div className="empty">{t.empty}</div>
      )}
    </section>
  );
}
