import { useEffect, useMemo, useState } from 'react';
import { ScoutTextResponseSchema, type ScoutTextResponse } from '../../../../shared/schema/scoutText';
import { SCOUT_TEXT_CHAT_TARGET_CHARS, belowOccupations, buildScoutTextChat, ratePct, scoutTextChars, splitScoutTextChat, topOccupation } from '../../../../shared/scoutTextDoc';
import { detectScoutLang } from '../../../../shared/scoutTextLang';
import { trv } from '../../../../shared/i18n/values';
import { useResource } from '../../../lib/useResource';
import { ApiError } from '../../../lib/api';
import { fmtInt, fmtYmd } from '../../../lib/format';
import { Help } from '../../../components/ui/Help';
import { Notice } from '../../../components/ui/Notice';
import { Skeleton } from '../../../components/ui/Skeleton';
import { ts } from '../locale.scoutText';
import { NotebookLink } from './NotebookLink';

/** クリップボードへコピー。Clipboard API が使えなければ、画面の外に置いた欄を選択して execCommand で写す。できなければ false */
async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* 下の代替へ */
  }
  const ta = document.createElement('textarea');
  try {
    ta.value = text;
    ta.readOnly = true;
    ta.setAttribute('aria-hidden', 'true');
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    ta.remove();
  }
}

/**
 * 選んでいる期間と、文面データのある期間（マートの直近 1 年）の関係。
 *  - outside = 重なりが無い（一覧を出さず、期間を変えるよう案内する）
 *  - startOutside = 期間の始まりが、データのある期間より前（断りを出す。古い分が含まれない）
 *  - inside = それ以外。**期間の終わりだけが外（= まだ更新されていない直近の数日）のときも inside**:
 *    文面データは週 1 回の更新なので、既定の表示（〜前日）ではほぼ毎日そうなる。見出しの横の「データは ◯ 送信分まで」に任せ、断りは出さない
 */
export function windowCoverage(period: { from: string; to: string }, window: { from: string; to: string }): 'inside' | 'startOutside' | 'outside' {
  if (period.to < window.from || period.from > window.to) return 'outside';
  return period.from < window.from ? 'startOutside' : 'inside';
}

export interface ScoutTextPanelProps {
  companyId: string;
  canEdit: boolean;
  /** 企業詳細で選んでいる期間（送信日。YYYY-MM-DD。月別のときは 開始月の 1 日〜終了月の末日） */
  from: string;
  to: string;
  /** 企業詳細で選んでいるアカウント種別（直接 / 紹介 / 派遣。空 = 企業全体） */
  account?: string;
  /** 期間の表示（企業詳細のほかのパネルと同じ書き方。例 2026年10月〜2026年12月） */
  range: string;
  /** アカウントを選んでいるときの添え書き（例（紹介））。無ければ空 */
  accountNote?: string;
}

/**
 * NotebookLM 用のスカウト文面データ（スカウトの実績タブ）。
 * **企業詳細で選んでいる期間（月別 / 週別 / 日別）・アカウントに送った文面だけ**を一覧に出し、**1 つだけ**選んで、NotebookLM のチャットに貼る文面にする（2026-12-25 ユーザー指示）。
 * 一覧の送信・興味あり・返信率も、その期間の数字。貼る文面は 依頼 1 行 + 添削に要る情報 + 件名 + 本文（指示・ルールは NotebookLM の側。組み立ては src/shared/scoutTextDoc.ts。日本語だけ）。
 * 貼る文面の「主な送り先の職種」「直し方」だけは、直近 1 年の数字で決める（選んでいる期間で判定が変わらないように）。
 * 文字数と目安（SCOUT_TEXT_CHAT_TARGET_CHARS）を出す。**主のボタンは、目安を超えていても「コピー」（分けない）1 つ。**
 * 超えた文面には、その下に「送信できなかったときは、2 回に分けて貼れます」として「1/2 をコピー」「2/2 をコピー」を出す（次の手。2026-12-25: 分けて貼ると、NotebookLM の添削がうまくいかないことが多かったため、
 * まず分けずに貼ってもらう。本文は切らない・行の境目で分ける。分けた 2 つの欄は、どちらかのボタンを押すと出る）。
 * 貼る文面の欄のすぐ上に、数字が直近 1 年の合計であることを 1 行で出す（一覧の数字 = 選んでいる期間 と違って見えるため）。
 * 一覧は、行のどこをクリックしても選べる。文面が多い企業では、表の中をスクロールする（コピーのボタンが遠くならないように）。
 * コピーのボタンの隣に「NotebookLM で開く」（NotebookLink。文面を出せない状態でも、見出しの下に出す）。
 * **このパネルは、見られる人（/api/me の notebook）にだけ描く**（CompanyPage。API も、ほかの人には 404）。データ = GET /api/companies/:id/scout-text?from=&to=&account=
 */
export function ScoutTextPanel({ companyId, canEdit, from, to, account = '', range, accountNote = '' }: ScoutTextPanelProps) {
  const t = ts();
  const url = `/api/companies/${companyId}/scout-text?from=${from}&to=${to}${account ? `&account=${encodeURIComponent(account)}` : ''}`;
  const res = useResource(url, ScoutTextResponseSchema, { ttlMs: 10 * 60_000 });
  // 期間・アカウントを切り替えた直後は、前の期間の応答が残っている。いまの絞り込みの応答だけを使う
  const d: ScoutTextResponse | null = res.data && res.data.company.id === companyId && res.data.period?.from === from && res.data.period?.to === to && (res.data.account ?? '') === account ? res.data : null;
  const [picked, setPicked] = useState<string | null>(null);
  const [flash, setFlash] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  // 2 回に分けた欄を出すか（「1/2 をコピー」「2/2 をコピー」のどちらかを押したら出す）
  const [splitShown, setSplitShown] = useState(false);
  // 企業が変わったら選択を既定（一覧の先頭）に戻す
  useEffect(() => {
    setPicked(null);
  }, [companyId]);
  // 選んでいる文面: 一覧にあればそれ、無ければ（期間を変えて消えた・まだ選んでいない）一覧の先頭 = 期間の送信がいちばん多い文面
  const sel = useMemo(() => d?.templates.find((x) => x.key === picked) ?? d?.templates[0] ?? null, [d, picked]);
  const doc = useMemo(() => (d && sel ? buildScoutTextChat(d, { key: sel.key }) : ''), [d, sel]);
  const chars = useMemo(() => scoutTextChars(doc), [doc]);
  // 目安を超えたときだけ、2 回ぶんに分けたものも用意する（次の手。主は、分けずにコピー）
  const parts = useMemo(() => (d && sel && chars > SCOUT_TEXT_CHAT_TARGET_CHARS ? splitScoutTextChat(d, { key: sel.key }) : null), [d, sel, chars]);
  // 貼る文面が変わったら「コピーしました」を消し、分けた欄もたたむ（前の文面のままだと思わせない）
  useEffect(() => {
    setFlash(null);
    setSplitShown(false);
  }, [doc]);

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
  if (res.error && !res.loading) {
    const code = res.error instanceof ApiError ? res.error.code : 'error';
    return (
      <section className="card scout-text-card" aria-label={t.title} data-testid="scout-text">
        {head('')}
        <div className="empty">{code === 'bq' ? t.pending : t.loadError}</div>
        {linkOnly}
      </section>
    );
  }
  if (!d) {
    return (
      <section className="card scout-text-card" aria-label={t.title} data-testid="scout-text">
        {head('')}
        <Skeleton variant="row" rows={4} />
      </section>
    );
  }
  if (!d.window) {
    return (
      <section className="card scout-text-card" aria-label={t.title} data-testid="scout-text">
        {head('')}
        <div className="empty">{t.emptyNoScouts}</div>
        {linkOnly}
      </section>
    );
  }
  const w = d.window;
  const coverage = windowCoverage({ from, to }, w);
  const onCopy = async (text: string, done: string) => {
    const ok = await copyText(text);
    setFlash(ok ? { tone: 'ok', text: done } : { tone: 'error', text: t.copyFailed });
  };
  // 分けたほうのコピー: 押したら、分けた 2 つの欄も出す（何を写したかが見え、コピーできなかったときに手で選べる）
  const onCopySplit = async (text: string, done: string) => {
    setSplitShown(true);
    await onCopy(text, done);
  };
  const over = chars > SCOUT_TEXT_CHAT_TARGET_CHARS;
  const partChars = parts ? ([scoutTextChars(parts[0]), scoutTextChars(parts[1])] as const) : null;
  // 2 回に分けても、1 回ぶんが目安を超える（本文が特に長い文面）
  const partOver = partChars ? Math.max(...partChars) > SCOUT_TEXT_CHAT_TARGET_CHARS : false;
  return (
    <section className="card scout-text-card" aria-label={t.title} data-testid="scout-text">
      {head(t.lead(range, accountNote, fmtYmd(w.to), w.refreshedAt))}
      {coverage === 'outside' ? (
        <>
          <div className="empty">{t.outsideWindow(fmtYmd(w.from), fmtYmd(w.to))}</div>
          {linkOnly}
        </>
      ) : (
        <>
          {coverage === 'startOutside' ? <Notice tone="info">{t.startOutsideWindow(fmtYmd(w.from), fmtYmd(w.to))}</Notice> : null}
          {d.templates.length && sel ? (
            <>
              <ol className="scout-text-steps" aria-label={t.stepsAria}>
                {t.steps.map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ol>
              <div className="table-wrap scout-text-wrap">
                <table className="data compact scout-text" aria-label={t.tableAria}>
                  <thead>
                    <tr>
                      <th>{t.col.pick}</th>
                      <th className="num">{t.col.no}</th>
                      <th>{t.col.subject}</th>
                      <th>{t.col.lang}</th>
                      <th className="num">{t.col.sends}</th>
                      <th className="num">{t.col.replies}</th>
                      <th className="num">{t.col.rate}</th>
                      <th>{t.col.to}</th>
                      <th>{t.col.below}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.templates.map((x) => {
                      // 期間の送信がいちばん多い職種（職種の分からない受信者しかいなければ、その区分）
                      const top = topOccupation(x.segments) ?? x.segments[0];
                      const b = belowOccupations(x, d.occupations);
                      return (
                        // 行のどこをクリックしても選べる（キーボードではラジオボタンで選ぶ）
                        <tr key={x.key} data-selected={x.key === sel.key ? 'true' : undefined} onClick={() => setPicked(x.key)}>
                          <td>
                            {/* 選べるのは 1 つだけ（ラジオボタン） */}
                            <input type="radio" name={`scout-text-pick-${companyId}`} checked={x.key === sel.key} onChange={() => setPicked(x.key)} aria-label={t.pickAria(x.rank)} />
                          </td>
                          <td className="num">{x.rank}</td>
                          <td className="subject" title={x.subject ?? ''}>
                            {x.subject?.trim() ? x.subject : <span className="muted">{t.noSubject}</span>}
                          </td>
                          <td className="nowrap">{t.langName[detectScoutLang(x.subject, x.body)]}</td>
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
                <button type="button" className="btn primary" onClick={() => void onCopy(doc, t.copied)}>
                  {t.copy}
                </button>
                <NotebookLink companyId={companyId} canEdit={canEdit} />
                <span className={over ? 'small warn-text' : 'muted small'} data-testid="scout-text-chars">
                  {t.summary(sel.rank, fmtInt(chars), fmtInt(SCOUT_TEXT_CHAT_TARGET_CHARS))}
                </span>
                <span className={`small ${flash?.tone === 'error' ? 'scout-text-flash error' : 'scout-text-flash'}`} role="status" aria-live="polite" data-testid="scout-text-flash">
                  {flash?.text ?? ''}
                </span>
              </div>
              {over ? (
                <Notice tone="warn">
                  {parts ? t.overTargetSplit(fmtInt(chars), fmtInt(SCOUT_TEXT_CHAT_TARGET_CHARS)) : t.overTarget(fmtInt(chars), fmtInt(SCOUT_TEXT_CHAT_TARGET_CHARS))}
                </Notice>
              ) : null}
              {parts && partChars ? (
                <div className="scout-text-split" data-testid="scout-text-split">
                  <div className="scout-text-split-row">
                    <span className="small">{t.splitLead}</span>
                    <button type="button" className="btn" onClick={() => void onCopySplit(parts[0], t.copiedPart1)}>
                      {t.copyPart1}
                    </button>
                    <button type="button" className="btn" onClick={() => void onCopySplit(parts[1], t.copiedPart2)}>
                      {t.copyPart2}
                    </button>
                    <span className={partOver ? 'small warn-text' : 'muted small'} data-testid="scout-text-split-chars">
                      {t.splitChars(fmtInt(partChars[0]), fmtInt(partChars[1]))}
                      {partOver ? ` ${t.partStillOver}` : ''}
                    </span>
                  </div>
                  {splitShown ? (
                    <div className="scout-text-parts">
                      <label>
                        <span className="small muted">{t.part1Label}</span>
                        <textarea className="ctl scout-text-preview" readOnly value={parts[0]} rows={10} aria-label={t.part1Aria} spellCheck={false} />
                      </label>
                      <label>
                        <span className="small muted">{t.part2Label}</span>
                        <textarea className="ctl scout-text-preview" readOnly value={parts[1]} rows={10} aria-label={t.part2Aria} spellCheck={false} />
                      </label>
                    </div>
                  ) : null}
                </div>
              ) : null}
              {/* 一覧の数字（選んでいる期間）と、貼る文面の数字（直近 1 年）が違うことを、貼る文面のすぐ上に書く */}
              <p className="muted small scout-text-year-note" data-testid="scout-text-year-note">
                {t.yearNote}
              </p>
              <textarea className="ctl scout-text-preview" readOnly value={doc} rows={18} aria-label={t.previewAria} spellCheck={false} />
            </>
          ) : (
            <>
              <div className="empty">{t.emptyInPeriod(range, accountNote)}</div>
              {linkOnly}
            </>
          )}
        </>
      )}
    </section>
  );
}
