import { useState, type KeyboardEvent, type MouseEvent } from 'react';
import type { BoardMeta } from '../../../../shared/schema/board';
import type { ScoredCompany } from '../../../../shared/metrics/score';
import { BOARD_COLUMNS, boardColumnLabel, boardGroupLabel, isNoLogin, type BoardColumn, boardAccountTypes } from '../../../../shared/metrics/board';
import { METRIC_BY_KEY, metricFormula, metricLabel } from '../../../../shared/metrics/definitions';
import { paceLabel } from '../../../../shared/metrics/pace';
import { CONTRACT_STATE_LABEL, surname } from '../../../../shared/labels';
import { companyTypeLabel, contractPlanLabel, contractStateLabel } from '../../../../shared/i18n/labels';
import { tc } from '../../../i18n/common';
import { navigate } from '../../../router';
import { prefetch } from '../../../lib/useResource';
import { CompanyDetailResponseSchema } from '../../../../shared/schema/company';
import { fmtInt, fmtMd, fmtRate } from '../../../lib/format';
import { t as tHome } from '../locale';

export const PAGE_SIZE = 200;

/** 0 件で赤く強調する列 */
const ZERO_HIGHLIGHT = new Set(['jobs', 'views', 'apps', 'sent']);

/** セルの主表示（実数）と副情報 */
function cellText(col: BoardColumn, s: ScoredCompany): { value: string; secondary: string | null } {
  const c = s.c;
  const t = tHome().board;
  switch (col.key) {
    case 'jobs':
      return { value: `${fmtInt(c.m.jobs)} / ${c.limits.job === null ? '–' : fmtInt(c.limits.job)}`, secondary: null };
    case 'views':
      return { value: fmtInt(c.m.views), secondary: null };
    case 'apps':
      return { value: fmtInt(c.m.apps), secondary: null };
    case 'sent':
      return { value: `${fmtInt(c.m.sent)} / ${c.limits.scout === null ? '–' : fmtInt(c.limits.scout)}`, secondary: null };
    case 'intReply':
      return { value: fmtInt(c.m.intReply), secondary: null };
    case 'inSel':
      return { value: fmtInt(c.m.inSel), secondary: null };
    case 'hires':
      return { value: fmtInt(c.m.hires), secondary: null };
    case 'login':
      return { value: c.login.last ? fmtMd(c.login.last) : t.noRecord, secondary: null };
    case 'daysToEnd':
      return { value: c.contract.daysToEnd === null ? t.noEnd : c.contract.daysToEnd < 0 ? (c.state in CONTRACT_STATE_LABEL ? contractStateLabel(c.state) : t.ended) : t.days(c.contract.daysToEnd), secondary: null };
    default:
      return { value: '–', secondary: null };
  }
}

/** 赤く強調するか: 0 件（掲載・閲覧・応募・送信）/ 30 日以上ログインなし */
function isAlert(col: BoardColumn, s: ScoredCompany): boolean {
  const c = s.c;
  if (col.key === 'login') return isNoLogin(c);
  if (!ZERO_HIGHLIGHT.has(col.key)) return false;
  const v = col.key === 'jobs' ? c.m.jobs : col.key === 'views' ? c.m.views : col.key === 'apps' ? c.m.apps : c.m.sent;
  return v === 0;
}

function titleOf(col: BoardColumn, s: ScoredCompany): string {
  const t = tHome().board;
  const { value, secondary } = cellText(col, s);
  const lines = [t.cellTitle(boardColumnLabel(col.key), value, secondary)];
  if (col.key === 'sent') lines.push(t.sentTitle(s.pace.util === null ? '–' : fmtRate(s.pace.util), s.pace.expected === null ? null : fmtInt(s.pace.expected), paceLabel(s.pace.status)));
  if (col.key === 'intReply') lines.push(t.intReplyTitle);
  if (col.key === 'login') lines.push(t.loginTitle(fmtInt(s.c.login.days30)));
  if (col.metric && METRIC_BY_KEY[col.metric]) lines.push(t.metricRefCell(metricLabel(col.metric), metricFormula(col.metric)));
  return lines.join('\n');
}

interface Props {
  rows: ScoredCompany[];
  meta: BoardMeta;
  sort: string;
  onSort: (s: string) => void;
}

/** 契約中の企業 × 実績の表。種別・担当・企業名の 3 列は固定。0 件と 30 日以上ログインなしだけ赤 */
export function CompanyBoard({ rows, meta, sort, onSort }: Props) {
  const [limit, setLimit] = useState(PAGE_SIZE);
  const t = tHome().board;
  const sep = tHome().listSep;
  const c0 = tc();
  /** グループ行のセル。group が空の列は 1 列ずつ（上下統合の列見出しを置く）、それ以外は同じグループ名を横にまとめる。label は判定に使う値（表示は boardGroupLabel） */
  const groups: { label: string; span: number; col?: BoardColumn }[] = [];
  for (const col of BOARD_COLUMNS) {
    const last = groups[groups.length - 1];
    if (col.group === '') groups.push({ label: '', span: 1, col });
    else if (last && !last.col && last.label === col.group) last.span += 1;
    else groups.push({ label: col.group, span: 1 });
  }
  /** 列グループの先頭列（やや濃い区切り線を引く） */
  const groupStart = new Set(BOARD_COLUMNS.filter((col, i) => i === 0 || col.group === '' || BOARD_COLUMNS[i - 1].group !== col.group).map((col) => col.key));
  const open = (id: string) => navigate(`/companies/${id}?month=${meta.month}`);
  const onRowKey = (e: KeyboardEvent<HTMLTableRowElement>, id: string) => {
    if (e.key === 'Enter') open(id);
  };
  const onRowClick = (e: MouseEvent<HTMLTableRowElement>, id: string) => {
    if ((e.target as HTMLElement).closest('a,button')) return;
    open(id);
  };
  const sortKey = sort.replace(/^-/, '');
  const sortDesc = sort.startsWith('-');
  const toggleSort = (k: string, defaultDesc = true) => onSort(sortKey === k ? (sortDesc ? k : `-${k}`) : defaultDesc ? `-${k}` : k);
  const sortInd = (k: string) => (sortKey === k ? <span className="sort-ind">{sortDesc ? '▼' : '▲'}</span> : null);
  /** 実績列の見出し。merged = グループ行に置いて 2 段分（rowSpan）にする（最終ログイン・契約残） */
  const metricTh = (col: BoardColumn, merged: boolean) => {
    const label = boardColumnLabel(col.key);
    const ref = col.metric && METRIC_BY_KEY[col.metric] ? t.metricRefHead(metricLabel(col.metric), metricFormula(col.metric)) : null;
    return (
      <th key={col.key} rowSpan={merged ? 2 : undefined} className={`num sortable${groupStart.has(col.key) ? ' gs' : ''}${col.key === 'login' ? ' note' : ''}${merged ? ' merged' : ''}`} scope="col" aria-sort={ariaSort(col.key)} onClick={() => toggleSort(col.key)} title={col.key === 'login' ? `${label}\n${loginNote}` : ref ? `${label}\n${ref}` : label}>
        {label}
        {sortInd(col.key)}
      </th>
    );
  };
  const ariaSort = (k: string) => (sortKey === k ? (sortDesc ? 'descending' : 'ascending') : undefined);
  const shown = rows.slice(0, limit);
  const loginNote = t.loginNote(meta.loginAvailableFrom);
  return (
    <div className="board-wrap" id="board">
      <table className="board" aria-label={t.tableLabel}>
        <thead>
          <tr className="groups">
            <th className="col-type first" scope="colgroup" colSpan={3}>
              {t.companies(rows.length)}
            </th>
            {groups.map((g, gi) =>
              g.col ? (
                metricTh(g.col, true)
              ) : (
                <th key={`${g.label}-${gi}`} colSpan={g.span} scope="colgroup">
                  {boardGroupLabel(g.label)}
                </th>
              ),
            )}
          </tr>
          <tr className="metrics">
            <th className="col-type sortable" scope="col" aria-sort={ariaSort('type')} onClick={() => toggleSort('type', false)}>
              {t.type}
              {sortInd('type')}
            </th>
            <th className="col-owner sortable" scope="col" aria-sort={ariaSort('owner')} onClick={() => toggleSort('owner', false)}>
              {c0.csOwner}
              {sortInd('owner')}
            </th>
            <th className="company sortable" scope="col" aria-sort={ariaSort('name')} onClick={() => toggleSort('name', false)}>
              {t.name}
              {sortInd('name')}
            </th>
            {BOARD_COLUMNS.filter((col) => col.group !== '').map((col) => metricTh(col, false))}
          </tr>
        </thead>
        <tbody>
          {shown.map((s) => {
            const c = s.c;
            // アカウント種別（値は日本語のまま。表示名だけ言語に従う）
            const accounts = boardAccountTypes(c);
            return (
              <tr key={c.id} tabIndex={0} onClick={(e) => onRowClick(e, c.id)} onKeyDown={(e) => onRowKey(e, c.id)} onMouseEnter={() => prefetch(`/api/companies/${c.id}?month=${meta.month}`, CompanyDetailResponseSchema)} aria-label={t.openDetail(c.name)}>
                <td className="col-type" title={t.typeTitle(companyTypeLabel(c.type), accounts.map(companyTypeLabel))}>
                  <span className="badge neutral">{companyTypeLabel(c.type)}</span>
                  {accounts.length > 1 ? <span className="acct-more">+{accounts.filter((a) => a !== c.type).map(companyTypeLabel).join(sep)}</span> : null}
                </td>
                <td className={`col-owner ${c.isMine ? 'mine' : ''} ${c.owner.name ? '' : 'none'}`} title={c.owner.name ? t.ownerTitle(c.owner.name, c.owner.src === 'override') : t.ownerNone}>
                  {surname(c.owner.name) ?? c0.notSet}
                </td>
                <td className={`company${c.contractKind === 'ad' ? ' ad' : ''}`}>
                  <span className="nm" title={t.nameTitle(c.name, contractPlanLabel(c.contractPlan))}>
                    {c.name}
                  </span>
                </td>
                {BOARD_COLUMNS.map((col) => {
                  const { value, secondary } = cellText(col, s);
                  const alert = isAlert(col, s);
                  const soon = col.key === 'daysToEnd' && c.contract.daysToEnd !== null && c.contract.daysToEnd >= 0 && c.contract.daysToEnd <= 60;
                  return (
                    <td key={col.key} className={`info ${alert ? 'zero' : ''} ${soon ? 'soon' : ''}${groupStart.has(col.key) ? ' gs' : ''}`} title={titleOf(col, s)} data-col={col.key} data-alert={alert ? '1' : undefined}>
                      <div className="heat-in">
                        <span className="heat-v num">{value}</span>
                        {secondary ? <span className="heat-s">{secondary}</span> : null}
                      </div>
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
      {rows.length > limit ? (
        <div className="more-row">
          <button type="button" className="btn" onClick={() => setLimit((l) => l + PAGE_SIZE)}>
            {t.showMore(rows.length - limit)}
          </button>
        </div>
      ) : null}
    </div>
  );
}
