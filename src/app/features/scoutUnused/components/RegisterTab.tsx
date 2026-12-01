import { useEffect, useMemo, useState, type ReactNode } from 'react';
import type { BoardCompany } from '../../../../shared/schema/board';
import { BoardResponseSchema } from '../../../../shared/schema/board';
import { ScoutUnusedMonthResponseSchema, ScoutUnusedSaveResponseSchema, ScoutUnusedSyncResponseSchema, type ScoutUnusedEntry, type ScoutUnusedSheetRow } from '../../../../shared/schema/scoutUnused';
import { COMPANY_TYPES, CONTRACT_PLANS, RARE_CONTRACT_PLANS, SCOUT_UNUSED_REASONS, surname } from '../../../../shared/labels';
import { companyTypeLabel, contractPlanLabel, reasonLabel } from '../../../../shared/i18n/labels';
import { fmtMonthJa, isoToJstDisplay } from '../../../../shared/calendar/periods';
import { boardAccountTypes, normalizeQuery, ownerKey } from '../../../../shared/metrics/board';
import { Link } from '../../../router';
import { useSession } from '../../../lib/session';
import { invalidate, useResource } from '../../../lib/useResource';
import { apiSend } from '../../../lib/api';
import { PageHeader } from '../../../components/ui/PageHeader';
import { Skeleton } from '../../../components/ui/Skeleton';
import { Notice } from '../../../components/ui/Notice';
import { Chip } from '../../../components/ui/Chip';
import { Button } from '../../../components/ui/Button';
import { Icon } from '../../../components/ui/Icon';
import { Badge } from '../../../components/ui/Badge';
import { Segmented } from '../../../components/ui/Segmented';
import { MultiPick } from '../../home/components/BoardFilterBar';
import { fmtInt } from '../../../lib/format';
import { tc } from '../../../i18n/common';
import { t as tScout } from '../locale';
import { SCOUT_UNUSED_EXCLUDED_TYPES, isScoutUnused, registerMonths, resolveRegisterMonth, type RegStatus } from '../scoutUnusedModel';

export interface RegisterUrl {
  /** 対象月（空 = 前月） */
  month: string;
  mine: '0' | '1';
  owner: string;
  status: '' | 'none' | 'done' | 'unsynced';
  type: string;
  plan: string;
  q: string;
}
type FilterKey = 'mine' | 'owner' | 'status' | 'type' | 'plan' | 'q';
const REG_STATUSES: RegStatus[] = ['none', 'done', 'unsynced'];

type Draft = { reason: string; remarks: string };
/** 入力欄の初期値: アプリの登録（D1）があればそれ、無ければ BQ に既にある記録（シート取込）。どちらも無ければ空 */
const draftOf = (e: ScoutUnusedEntry | null, sh: ScoutUnusedSheetRow | null = null): Draft => ({ reason: e?.reason ?? sh?.reason ?? '', remarks: e?.remarks ?? sh?.remarks ?? '' });
const same = (a: Draft, b: Draft) => a.reason === b.reason && a.remarks.trim() === b.remarks.trim();

/**
 * 登録タブ: スカウト未利用の理由・補足の登録。対象月は前月〜3 か月前から選ぶ（既定は前月。2026-12-01〜。それまでは前月固定）。登録は行ごと（D1 に保存 → BigQuery に反映）。
 * フィルタ（CS 担当 / 登録状況 / 企業種別 / 契約体系）は互いに連動する。見出し（件数・「BQ に再同期」）もこのタブが描く
 */
export function RegisterTab({ url, setUrl, title, tabs }: { url: RegisterUrl; setUrl: (patch: Partial<RegisterUrl>) => void; title: string; /** 見出しの下に出すタブ（ページが渡す） */ tabs: ReactNode }) {
  const { meta, me } = useSession();
  const t = tScout().reg;
  const c0 = tc();
  const split = (v: string) => (v ? v.split(',').filter(Boolean) : []);
  const ownerFilter = useMemo(() => split(url.owner), [url.owner]);
  const typeFilter = useMemo(() => split(url.type), [url.type]);
  const planFilter = useMemo(() => split(url.plan), [url.plan]);
  /** 対象月 = 前月〜3 か月前から選ぶ（既定は前月。URL の month。範囲外は前月） */
  const monthOptions = meta ? registerMonths(meta.month) : [];
  const month = meta ? resolveRegisterMonth(meta.month, url.month) : null;
  const board = useResource(month ? `/api/board?month=${month}` : null, BoardResponseSchema, { ttlMs: 5 * 60_000 });
  const reg = useResource(month ? `/api/scout-unused?month=${month}` : null, ScoutUnusedMonthResponseSchema, { ttlMs: 0 });
  // 対象月を切り替えた直後は、取得が終わるまで前の月のデータが残る（useResource は取り直しの間、前の値を持ち続ける）。
  // 別の月の企業・登録を新しい月として見せない（その月の登録として保存されてしまう）ように、対象月と一致するデータだけを使う
  const boardData = board.data && board.data.meta.month === month ? board.data : null;
  const regData = reg.data && reg.data.month === month ? reg.data : null;
  const canEdit = Boolean(me?.canEdit);
  const [drafts, setDrafts] = useState<Map<string, Draft>>(new Map());
  const [saving, setSaving] = useState<Set<string>>(new Set());
  const [errors, setErrors] = useState<Map<string, string>>(new Map());
  const [syncMsg, setSyncMsg] = useState<string | null>(null);
  const entries = useMemo(() => new Map((regData?.entries ?? []).map((e) => [e.companyId, e])), [regData]);
  const sheet = useMemo(() => new Map((regData?.sheet ?? []).map((s) => [s.companyId, s])), [regData]);
  useEffect(() => {
    setDrafts(new Map());
    setErrors(new Map());
  }, [month]);
  /** その月のスカウト未使用の企業（絞り込み前） */
  const unusedAll = useMemo(() => (boardData ? boardData.companies.filter((c) => isScoutUnused(c)) : null), [boardData]);
  /** 登録状況（アプリの登録が BQ 未反映なら unsynced、アプリかシートに登録があれば done） */
  const statusOf = (id: string): RegStatus => {
    const e = entries.get(id);
    if (e) return e.bqSyncedAt === null || e.bqSyncedAt < e.updatedAt ? 'unsynced' : 'done';
    return sheet.has(id) ? 'done' : 'none';
  };
  const q = normalizeQuery(url.q);
  /** 各フィルタの判定。選択肢は「その項目以外のフィルタ」を通った企業から作る（フィルタ同士の連動） */
  const preds: Record<FilterKey, (c: BoardCompany) => boolean> = {
    mine: (c) => (url.mine === '1' ? c.isMine : true),
    owner: (c) => (ownerFilter.length ? ownerFilter.includes(ownerKey(c)) : true),
    status: (c) => (url.status === '' ? true : url.status === 'done' ? statusOf(c.id) !== 'none' : statusOf(c.id) === url.status),
    type: (c) => (typeFilter.length ? boardAccountTypes(c).some((t) => typeFilter.includes(t)) : true),
    plan: (c) => (planFilter.length ? planFilter.includes(c.contractPlan) : true),
    q: (c) => (q ? normalizeQuery(c.name).includes(q) || (c.owner.name ? normalizeQuery(c.owner.name).includes(q) : false) : true),
  };
  const passes = (c: BoardCompany, except?: FilterKey) => (Object.keys(preds) as FilterKey[]).every((k) => k === except || preds[k](c));
  /** CS 担当の選択肢（他のフィルタを通った企業の担当と件数。選択中は 0 件でも残す。未設定は末尾） */
  const owners = useMemo(() => {
    const m = new Map<string, { key: string; label: string; title: string; unset: boolean; count: number }>();
    const info = (c: BoardCompany) => ({ key: ownerKey(c), label: c.owner.name ? (surname(c.owner.name) ?? c.owner.name) : t.notSet, title: c.owner.name ?? t.ownerNotSet, unset: !c.owner.name });
    for (const c of unusedAll ?? []) {
      if (!passes(c, 'owner')) continue;
      const key = ownerKey(c);
      const cur = m.get(key);
      if (cur) cur.count += 1;
      else m.set(key, { ...info(c), count: 1 });
    }
    for (const key of ownerFilter) {
      if (m.has(key)) continue;
      const any = (unusedAll ?? []).find((c) => ownerKey(c) === key);
      m.set(key, any ? { ...info(any), count: 0 } : { key, label: key, title: key, unset: false, count: 0 });
    }
    return Array.from(m.values()).sort((a, b) => (a.unset ? 1 : b.unset ? -1 : b.count - a.count || a.label.localeCompare(b.label, 'ja')));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unusedAll, url.mine, url.status, url.q, typeFilter, planFilter, ownerFilter, entries, sheet]);
  /** 企業種別の選択肢（COMPANY_TYPES の順。不明は 0 件なら出さない。副アカウントの種別も数える） */
  const types = useMemo(() => {
    const m = new Map<string, number>();
    for (const c of unusedAll ?? []) if (passes(c, 'type')) for (const t of boardAccountTypes(c)) m.set(t, (m.get(t) ?? 0) + 1);
    return COMPANY_TYPES.filter((ty) => !SCOUT_UNUSED_EXCLUDED_TYPES.has(ty) && (ty !== '不明' || m.get(ty) || typeFilter.includes(ty))).map((ty) => ({ key: ty as string, label: companyTypeLabel(ty), count: m.get(ty) ?? 0 }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unusedAll, url.mine, url.status, url.q, typeFilter, planFilter, ownerFilter, entries, sheet]);
  /** 契約体系の選択肢（企業種別マスターの契約プラン: 広告掲載 / 成功報酬（導入金あり）/ 成功報酬（導入金なし）。導入金不明・社内・不明は 0 件なら出さない） */
  const plans = useMemo(() => {
    const m = new Map<string, number>();
    for (const c of unusedAll ?? []) if (passes(c, 'plan')) m.set(c.contractPlan, (m.get(c.contractPlan) ?? 0) + 1);
    return CONTRACT_PLANS.filter((k) => !RARE_CONTRACT_PLANS.has(k) || m.get(k) || planFilter.includes(k)).map((k) => ({ key: k as string, label: contractPlanLabel(k), count: m.get(k) ?? 0 }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unusedAll, url.mine, url.status, url.q, typeFilter, planFilter, ownerFilter, entries, sheet]);
  const rows = useMemo(() => {
    if (!unusedAll) return null;
    return unusedAll.filter((c) => passes(c)).sort((a, b) => (a.owner.name ?? '～').localeCompare(b.owner.name ?? '～', 'ja') || a.name.localeCompare(b.name, 'ja'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unusedAll, url.mine, url.status, url.q, typeFilter, planFilter, ownerFilter, entries, sheet]);
  const filtering = Boolean(ownerFilter.length || url.mine === '1' || url.status || typeFilter.length || planFilter.length || url.q);
  const unsynced = (regData?.entries ?? []).filter((e) => e.bqSyncedAt === null || e.bqSyncedAt < e.updatedAt).length;
  // 登録済みの行も同じ欄で編集できる（変更すると登録ボタンが有効になり、PUT で更新する）
  const base = (id: string): Draft => draftOf(entries.get(id) ?? null, sheet.get(id) ?? null);
  const draft = (id: string): Draft => drafts.get(id) ?? base(id);
  const setDraft = (id: string, d: Draft) => setDrafts((m) => new Map(m).set(id, d));
  const save = async (id: string) => {
    if (!month) return;
    const d = draft(id);
    const current = entries.get(id) ?? null;
    // シート取込しか無い行を空にしても消せない（シートの行は触らない）ので何もしない
    if (!current && !d.reason && !d.remarks.trim()) return;
    setSaving((s) => new Set(s).add(id));
    setErrors((m) => {
      const n = new Map(m);
      n.delete(id);
      return n;
    });
    try {
      const empty = !d.reason && !d.remarks.trim();
      if (empty) {
        if (current) await apiSend('DELETE', `/api/scout-unused/${id}/${month}`, undefined, ScoutUnusedSaveResponseSchema);
      } else {
        const res = await apiSend('PUT', `/api/scout-unused/${id}/${month}`, { reason: d.reason || null, remarks: d.remarks.trim() || null }, ScoutUnusedSaveResponseSchema);
        if (!res.bq.synced) setErrors((m) => new Map(m).set(id, t.savedButBq(res.bq.error ?? t.unknownErr)));
      }
      invalidate('/api/scout-unused');
      invalidate(`/api/companies/${id}`);
      setDrafts((m) => {
        const n = new Map(m);
        n.delete(id);
        return n;
      });
      await reg.refetch();
    } catch (e) {
      setErrors((m) => new Map(m).set(id, e instanceof Error ? e.message : String(e)));
    } finally {
      setSaving((s) => {
        const n = new Set(s);
        n.delete(id);
        return n;
      });
    }
  };
  const sync = async () => {
    setSyncMsg(null);
    try {
      const r = await apiSend('POST', '/api/scout-unused/sync', {}, ScoutUnusedSyncResponseSchema);
      setSyncMsg(`${t.syncDone(fmtInt(r.synced))}${r.failed ? t.syncFailed(fmtInt(r.failed), fmtInt(r.pending)) : ''}`);
      invalidate('/api/scout-unused');
      await reg.refetch();
    } catch (e) {
      setSyncMsg(e instanceof Error ? e.message : String(e));
    }
  };
  const bm = boardData?.meta;
  const doneCount = regData && rows ? rows.filter((c) => statusOf(c.id) !== 'none').length : null;
  const context = month ? `${t.context(fmtMonthJa(month))}${rows ? t.nCompanies(fmtInt(rows.length)) : ''}${doneCount !== null ? t.nDone(fmtInt(doneCount)) : ''}` : null;
  return (
    <>
      <PageHeader
        title={title}
        context={context}
        actions={
          unsynced > 0 ? (
            <Button size="sm" disabled={!canEdit} onClick={sync} title={t.resyncTitle}>
              <Icon name="refresh" size={14} /> {t.resync(fmtInt(unsynced))}
            </Button>
          ) : null
        }
      />
      {tabs}
      <div role="tabpanel" id="su-panel-register" aria-labelledby="su-tab-register">
      {board.error ? <Notice tone="error">{board.error.message}</Notice> : null}
      {reg.error ? <Notice tone="error">{reg.error.message}</Notice> : null}
      {!canEdit ? <Notice tone="warn">{t.readOnly}</Notice> : null}
      {meta?.martEnv === 'staging' ? <Notice tone="info">{t.stagingNote}</Notice> : null}
      {syncMsg ? <Notice tone="info">{syncMsg}</Notice> : null}
      <div className="sticky-bar" role="search" aria-label={c0.filter}>
        {month ? (
          <div className="field">
            <span className="lbl">{t.month}</span>
            <Segmented options={monthOptions.map((m, i) => ({ key: m, label: fmtMonthJa(m), title: t.monthTitle(i + 1) }))} value={month} onChange={(m) => setUrl({ month: m === monthOptions[0] ? '' : m })} ariaLabel={t.month} />
          </div>
        ) : null}
        <Chip label={c0.mineOnly} on={url.mine === '1'} onClick={() => setUrl({ mine: url.mine === '1' ? '0' : '1' })} icon={<Icon name="filter" size={14} />} />
        <MultiPick label={c0.csOwner} ariaLabel={c0.csOwner} options={owners} value={ownerFilter} onChange={(owner) => setUrl({ owner: owner.join(',') })} />
        <div className="field">
          <label htmlFor="su-status">{t.status}</label>
          <select id="su-status" className="ctl" value={url.status} onChange={(e) => setUrl({ status: e.target.value as RegisterUrl['status'] })}>
            <option value="">{c0.all}</option>
            {REG_STATUSES.map((k) => (
              <option key={k} value={k}>
                {t.statusLabel[k]}
              </option>
            ))}
          </select>
        </div>
        <MultiPick label={c0.companyType} ariaLabel={c0.companyType} options={types} value={typeFilter} onChange={(type) => setUrl({ type: type.join(',') })} />
        <MultiPick label={c0.contractPlan} ariaLabel={c0.contractPlan} options={plans} value={planFilter} onChange={(plan) => setUrl({ plan: plan.join(',') })} />
        {filtering ? (
          <button type="button" className="btn ghost sm" onClick={() => setUrl({ mine: '0', owner: '', status: '', type: '', plan: '', q: '' })}>
            <Icon name="close" size={14} /> {c0.clear}
          </button>
        ) : null}
        <input type="search" className="ctl" placeholder={t.searchPlaceholder} aria-label={t.searchPlaceholder} value={url.q} onChange={(e) => setUrl({ q: e.target.value })} />
        <span className="spacer" />
        <span className="muted small">
          <span className="ad-mark">{t.adMark}</span> {t.adNote}
        </span>
      </div>
      {!rows || !bm || (!regData && !reg.error) ? (
        <Skeleton variant="row" rows={8} />
      ) : rows.length === 0 ? (
        <div className="empty">
          <b>{t.emptyTitle}</b>
          {unusedAll && unusedAll.length ? t.emptyFiltered : t.emptyNone(fmtMonthJa(bm.month))}
        </div>
      ) : (
        <div className="table-wrap card">
          <table className="data unused-reg" aria-label={t.tableAria}>
            <colgroup>
              <col className="c-type" />
              <col className="c-owner" />
              <col className="c-name" />
              <col className="c-reason" />
              <col className="c-remarks" />
              <col className="c-save" />
            </colgroup>
            <thead>
              <tr>
                <th>{t.col.type}</th>
                <th>{t.col.owner}</th>
                <th>{t.col.name}</th>
                <th>{t.col.reason}</th>
                <th>{t.col.remarks}</th>
                <th>{t.col.save}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((c) => {
                const d = draft(c.id);
                const cur = entries.get(c.id) ?? null;
                const sh = sheet.get(c.id) ?? null;
                const dirty = !same(d, base(c.id));
                const empty = !d.reason && !d.remarks.trim();
                const busy = saving.has(c.id);
                const err = errors.get(c.id);
                const synced = Boolean(cur && cur.bqSyncedAt && cur.bqSyncedAt >= cur.updatedAt);
                return (
                  <tr key={c.id} data-company={c.id} className={dirty ? 'dirty' : ''}>
                    <td>
                      <Badge tone="navy">{companyTypeLabel(c.type)}</Badge>
                    </td>
                    <td className="nowrap owner" title={c.owner.name ?? undefined}>
                      {c.owner.name ? surname(c.owner.name) : <span className="muted">{t.notSet}</span>}
                    </td>
                    <td className={`company${c.contractKind === 'ad' ? ' ad' : ''}`} title={`${c.name}（${contractPlanLabel(c.contractPlan)}）`}>
                      <Link to={`/companies/${c.id}?month=${bm.month}`} className="nm">
                        {c.name}
                      </Link>
                    </td>
                    <td>
                      <select className="ctl" aria-label={t.reasonOf(c.name)} value={d.reason} disabled={!canEdit || busy} onChange={(e) => setDraft(c.id, { ...d, reason: e.target.value })}>
                        <option value="">{t.notSelected}</option>
                        {SCOUT_UNUSED_REASONS.map((r) => (
                          <option key={r} value={r}>
                            {reasonLabel(r)}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <input type="text" className="ctl remarks" aria-label={t.remarksOf(c.name)} maxLength={500} value={d.remarks} disabled={!canEdit || busy} placeholder={t.remarksPlaceholder} onChange={(e) => setDraft(c.id, { ...d, remarks: e.target.value })} />
                    </td>
                    <td className="nowrap">
                      <Button size="sm" variant={dirty ? 'primary' : 'default'} disabled={!canEdit || !dirty || (!cur && empty)} loading={busy} onClick={() => save(c.id)} title={!cur && empty && sh ? t.sheetLocked : undefined}>
                        {cur && empty ? t.remove : t.save}
                      </Button>
                      <div className="status small">
                        {err ? (
                          <span className="warn-text">{err}</span>
                        ) : cur ? (
                          <>
                            <span className={synced ? 'ok' : 'warn-text'}>{synced ? t.bqSynced : t.bqUnsynced}</span>
                            <span className="muted"> ・ {surname(cur.updatedBy.split('@')[0]) ?? cur.updatedBy} {isoToJstDisplay(cur.updatedAt) ?? ''}</span>
                          </>
                        ) : sh ? (
                          <span className="ok">{t.registered}</span>
                        ) : (
                          <span className="muted">{t.unregistered}</span>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      </div>
    </>
  );
}
