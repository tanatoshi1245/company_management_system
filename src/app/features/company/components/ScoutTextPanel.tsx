import { useEffect, useMemo, useRef, useState } from 'react';
import { ScoutTextResponseSchema, type ScoutTextResponse } from '../../../../shared/schema/scoutText';
import { belowOccupations, buildScoutTextChat, ratePct, scoutTextNos } from '../../../../shared/scoutTextDoc';
import { trv } from '../../../../shared/i18n/values';
import { useResource } from '../../../lib/useResource';
import { ApiError } from '../../../lib/api';
import { fmtInt } from '../../../lib/format';
import { Help } from '../../../components/ui/Help';
import { Skeleton } from '../../../components/ui/Skeleton';
import { ts } from '../locale.scoutText';
import { NotebookLink } from './NotebookLink';

/** 既定で選んでおく文面の数（送信の多い順） */
export const SCOUT_TEXT_DEFAULT_PICK = 5;

/** クリップボードへコピー。Clipboard API が使えなければ欄を選択して execCommand で写す。できなければ false */
async function copyText(text: string, fallback: HTMLTextAreaElement | null): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* 下の代替へ */
  }
  if (!fallback) return false;
  try {
    fallback.focus();
    fallback.select();
    return document.execCommand('copy');
  } catch {
    return false;
  }
}

/**
 * NotebookLM 用のスカウト文面データ（スカウトの実績タブ）。
 * 企業が直近 1 年に送った新規スカウトの文面（マスク済み）と実績・受信者の属性の構成を、NotebookLM のチャットに貼る文面（依頼文 + 添削するデータ）にまとめ、1 回でコピーできる。
 * コピーのボタンの隣に「NotebookLM で開く」（NotebookLink。貼る先をそのまま開ける。文面を出せない状態でも、見出しの下に出す）。
 * **このパネルは、見られる人（/api/me の notebook）にだけ描く**（CompanyPage。API も、ほかの人には 404）。
 * 依頼文に書く文面の番号は、一覧の # のまま（選んだ番号がそのまま出る）。文面の組み立ては src/shared/scoutTextDoc.ts（日本語だけ）。データ = GET /api/companies/:id/scout-text
 */
export function ScoutTextPanel({ companyId, canEdit }: { companyId: string; canEdit: boolean }) {
  const t = ts();
  const res = useResource(`/api/companies/${companyId}/scout-text`, ScoutTextResponseSchema, { ttlMs: 10 * 60_000 });
  const d: ScoutTextResponse | null = res.data;
  const [picked, setPicked] = useState<ReadonlySet<string> | null>(null);
  const [flash, setFlash] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const docRef = useRef<HTMLTextAreaElement>(null);
  // 企業が変わったら選択を既定（送信の多い順の上位）に戻す
  useEffect(() => {
    setPicked(null);
    setFlash(null);
  }, [companyId]);
  const below = useMemo(() => new Map((d?.templates ?? []).map((x) => [x.key, belowOccupations(x, d?.occupations ?? [])])), [d]);
  const keys = useMemo(() => picked ?? new Set((d?.templates ?? []).slice(0, SCOUT_TEXT_DEFAULT_PICK).map((x) => x.key)), [picked, d]);
  const doc = useMemo(() => (d ? buildScoutTextChat(d, { keys: Array.from(keys) }) : ''), [d, keys]);
  // 選んでいる文面の番号（一覧の #）
  const nos = useMemo(() => (d?.templates ?? []).filter((x) => keys.has(x.key)).map((x) => x.rank), [d, keys]);

  const head = (lead: string) => (
    <div className="card-head">
      <h2>
        {t.title} <Help text={t.help} wide />
      </h2>
      <span className="lead">{lead}</span>
    </div>
  );
  // 文面を出せない状態でも、NotebookLM は開けるようにする
  const linkOnly = (
    <div className="scout-text-actions">
      <NotebookLink companyId={companyId} canEdit={canEdit} />
    </div>
  );
  if (res.error) {
    const code = res.error instanceof ApiError ? res.error.code : 'error';
    return (
      <section className="card" aria-label={t.title} data-testid="scout-text">
        {head('')}
        <div className="empty">{code === 'bq' ? t.pending : t.loadError}</div>
        {linkOnly}
      </section>
    );
  }
  if (!d) {
    return (
      <section className="card" aria-label={t.title} data-testid="scout-text">
        {head('')}
        <Skeleton variant="row" rows={4} />
      </section>
    );
  }
  if (!d.window) {
    return (
      <section className="card" aria-label={t.title} data-testid="scout-text">
        {head('')}
        <div className="empty">{t.emptyNoScouts}</div>
        {linkOnly}
      </section>
    );
  }
  const toggle = (key: string) => {
    const next = new Set(keys);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    setPicked(next);
  };
  const onCopy = async () => {
    const ok = await copyText(doc, docRef.current);
    setFlash(ok ? { tone: 'ok', text: t.copied } : { tone: 'error', text: t.copyFailed });
  };
  const presets: { key: string; label: string; keys: string[] }[] = [
    { key: 'top', label: t.preset.top(SCOUT_TEXT_DEFAULT_PICK), keys: d.templates.slice(0, SCOUT_TEXT_DEFAULT_PICK).map((x) => x.key) },
    { key: 'below', label: t.preset.below, keys: d.templates.filter((x) => (below.get(x.key) ?? []).length > 0).map((x) => x.key) },
    { key: 'all', label: t.preset.all, keys: d.templates.map((x) => x.key) },
    { key: 'none', label: t.preset.none, keys: [] },
  ];
  return (
    <section className="card" aria-label={t.title} data-testid="scout-text">
      {head(t.lead(d.window.from, d.window.to, d.window.refreshedAt))}
      <ol className="scout-text-steps" aria-label={t.stepsAria}>
        {t.steps.map((s) => (
          <li key={s}>{s}</li>
        ))}
      </ol>
      {d.templates.length ? (
        <>
          <div className="chip-group scout-text-presets" role="group" aria-label={t.presetAria}>
            {presets.map((p) => (
              <button key={p.key} type="button" className="chip" disabled={p.key === 'below' && p.keys.length === 0} onClick={() => setPicked(new Set(p.keys))}>
                {p.label}
                {p.key === 'below' || p.key === 'all' ? <span className="cnt">{p.keys.length}</span> : null}
              </button>
            ))}
          </div>
          <div className="table-wrap">
            <table className="data compact scout-text" aria-label={t.tableAria}>
              <thead>
                <tr>
                  <th>{t.col.pick}</th>
                  <th className="num">{t.col.no}</th>
                  <th>{t.col.subject}</th>
                  <th className="num">{t.col.sends}</th>
                  <th className="num">{t.col.replies}</th>
                  <th className="num">{t.col.rate}</th>
                  <th>{t.col.to}</th>
                  <th>{t.col.below}</th>
                </tr>
              </thead>
              <tbody>
                {d.templates.map((x) => {
                  const top = x.segments[0];
                  const b = below.get(x.key) ?? [];
                  return (
                    <tr key={x.key} aria-selected={keys.has(x.key)}>
                      <td>
                        <input type="checkbox" checked={keys.has(x.key)} onChange={() => toggle(x.key)} aria-label={t.pickAria(x.rank)} />
                      </td>
                      <td className="num">{x.rank}</td>
                      <td className="subject" title={x.subject ?? ''}>
                        {x.subject?.trim() ? x.subject : <span className="muted">{t.noSubject}</span>}
                      </td>
                      <td className="num">{fmtInt(x.sends)}</td>
                      <td className="num">{fmtInt(x.replies)}</td>
                      <td className="num">{ratePct(x.replies, x.sends)}</td>
                      <td className="nowrap">{top ? t.toValue(trv(top.occ), fmtInt(top.sends)) : <span className="muted">–</span>}</td>
                      <td>
                        {b.length ? (
                          b.map((o) => (
                            <span key={o} className="badge warn">
                              {trv(o)}
                            </span>
                          ))
                        ) : (
                          <span className="muted">–</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {d.templatesTotal > d.templates.length ? <p className="muted small">{t.truncated(d.templates.length, d.templatesTotal)}</p> : null}
          <div className="scout-text-actions">
            <button type="button" className="btn primary" disabled={nos.length === 0} onClick={() => void onCopy()}>
              {t.copy}
            </button>
            <NotebookLink companyId={companyId} canEdit={canEdit} />
            <span className="muted small">{nos.length ? t.summary(scoutTextNos(nos), fmtInt(Array.from(doc).length)) : t.pickHint}</span>
            <span className={`small ${flash?.tone === 'error' ? 'scout-text-flash error' : 'scout-text-flash'}`} role="status" aria-live="polite">
              {flash?.text ?? ''}
            </span>
          </div>
          <textarea ref={docRef} className="ctl scout-text-preview" readOnly value={doc} rows={18} aria-label={t.previewAria} placeholder={t.pickHint} spellCheck={false} />
        </>
      ) : (
        <>
          <div className="empty">{t.emptyNoTemplates}</div>
          {linkOnly}
        </>
      )}
    </section>
  );
}
