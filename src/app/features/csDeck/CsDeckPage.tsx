import { useEffect, useMemo, useRef, useState } from 'react';
import { z } from 'zod';
import type { PageProps } from '../../router';
import { Link } from '../../router';
import { useUrlState } from '../../lib/urlState';
import { invalidate, useResource } from '../../lib/useResource';
import { apiSend, ApiError } from '../../lib/api';
import { useSession } from '../../lib/session';
import { BoardResponseSchema } from '../../../shared/schema/board';
import { CompanyDetailResponseSchema } from '../../../shared/schema/company';
import { isoToJstDisplay } from '../../../shared/calendar/periods';
import { normalizeQuery } from '../../../shared/metrics/board';
import { CS_DECK_TEMPLATES, CsDeckSavedResponseSchema, type CsDeckInput, type CsDeckTemplateId } from '../../../shared/csDeck/schema';
import { PageHeader } from '../../components/ui/PageHeader';
import { Notice } from '../../components/ui/Notice';
import { Button } from '../../components/ui/Button';
import { EmptyState } from '../../components/ui/EmptyState';
import { Skeleton } from '../../components/ui/Skeleton';
import { fmtMonthJa } from '../../../shared/calendar/periods';
import { buildDeckData, cleanInput, deckInsights, deckMonths, defaultDeckMonth, fillSuggestions, pdfFilename, planSlides, sameInput, shownSlides, toEditable, validateInput, type InputIssue } from './csDeckModel';
import { InputPanel } from './components/InputPanel';
import { DeckSlideView, ScaledSlide } from './slides/_shared/DeckSlideView';
import { TEMPLATES } from './slides/registry';
import './slides/_shared/fonts';
import '../../styles/deck-slide.css';
import '../../styles/cs-deck.css';
import { t as tDeck } from './locale';

const UrlSchema = z.object({
  /** 企業 ID */
  company: z.string().regex(/^\d{0,12}$/).default(''),
  /** 対象月（YYYY-MM）。空 = 既定（月の前半は前月、後半は当月） */
  month: z.string().regex(/^(\d{4}-(0[1-9]|1[0-2]))?$/).default(''),
  /** プレビューに出しているスライド */
  slide: z.string().max(40).default(''),
});
type Url = z.infer<typeof UrlSchema>;
const URL_DEFAULTS: Url = { company: '', month: '', slide: '' };

/**
 * 月次レポート（/cs-deck）: CS が企業へ出す月次のご報告スライドを作るページ（docs/月次レポート.md）。
 * 左 = 入力（ヒアリングした選考状況・良かった点・改善できる点・来月の戦略・契約のご提案）、右 = スライドのプレビューと一覧。
 * 数値は企業詳細の API から組み立てる（企業ページの実績カードと同じ値）。入力は企業 × 対象月で D1 に保存する。
 */
export default function CsDeckPage(_props: PageProps) {
  const t = tDeck();
  const { me, meta } = useSession();
  const [url, setUrl] = useUrlState(UrlSchema, URL_DEFAULTS);
  const enabled = meta?.csDeck === true;
  const id = url.company;

  const board = useResource(enabled && meta ? `/api/board?month=${meta.month}` : null, BoardResponseSchema, { ttlMs: 5 * 60_000 });
  const detail = useResource(enabled && meta && id ? `/api/companies/${id}?month=${meta.month}` : null, CompanyDetailResponseSchema, { ttlMs: 5 * 60_000 });
  const d = detail.data && detail.data.company.id === id ? detail.data : null;
  const months = useMemo(() => (d ? deckMonths(d) : []), [d]);
  const month = d ? (months.includes(url.month) ? url.month : defaultDeckMonth(d)) : '';
  const savedUrl = d && month ? `/api/companies/${id}/cs-deck/${month}` : null;
  const savedRes = useResource(savedUrl, CsDeckSavedResponseSchema, { ttlMs: 60_000 });
  // 保存した入力を読めなかったときも、下書き（候補）から作れるようにする（保存はできない）
  const savedFailed = Boolean(savedUrl && savedRes.error && !savedRes.data);
  const saved = useMemo(() => ({ data: savedRes.data ?? (savedFailed ? { companyId: id, month, input: null, updatedBy: null, updatedAt: null } : null) }), [savedRes.data, savedFailed, id, month]);
  const savedReady = Boolean(saved.data && saved.data.companyId === id && saved.data.month === month);

  const data = useMemo(() => (d && month ? buildDeckData(d, month, meta?.mock === true) : null), [d, month, meta?.mock]);
  const insights = useMemo(() => (data ? deckInsights(data) : null), [data]);

  // 編集中の入力。企業・対象月・保存の内容が変わったら、保存の内容（無ければ、候補を入れた下書き）から作り直す
  const [input, setInput] = useState<CsDeckInput | null>(null);
  const [issues, setIssues] = useState<InputIssue[]>([]);
  const loadedKey = useRef('');
  const key = savedReady && insights ? `${id}|${month}|${saved.data?.updatedAt ?? ''}` : '';
  useEffect(() => {
    if (!key || !insights || loadedKey.current === key) return;
    loadedKey.current = key;
    setInput(saved.data?.input ? toEditable(saved.data.input) : fillSuggestions(toEditable(null), insights));
    setIssues([]);
  }, [key, insights, saved.data]);
  const ready = Boolean(data && input && loadedKey.current === key && key);

  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [pdf, setPdf] = useState<{ done: number; total: number } | null>(null);
  const [pdfError, setPdfError] = useState(false);
  const hostRef = useRef<HTMLDivElement>(null);

  const clean = useMemo(() => (input ? cleanInput(input) : null), [input]);
  const plan = useMemo(() => (data && input ? planSlides(data, input) : []), [data, input]);
  const shown = useMemo(() => shownSlides(plan), [plan]);
  const current: CsDeckTemplateId = (CS_DECK_TEMPLATES as readonly string[]).includes(url.slide) ? (url.slide as CsDeckTemplateId) : (shown[0] ?? 'cover');
  const currentPage = shown.indexOf(current);

  const [q, setQ] = useState('');
  const companies = useMemo(() => {
    const list = [...(board.data?.companies ?? [])].sort((a, b) => a.name.localeCompare(b.name, 'ja'));
    const n = normalizeQuery(q);
    return n ? list.filter((c) => normalizeQuery(c.name).includes(n) || c.id === id) : list;
  }, [board.data, q, id]);

  if (meta && !enabled) return <EmptyState title={t.disabled.title} body={t.disabled.body} />;

  const canWrite = Boolean(me?.canEdit) && !savedFailed;
  const dirty = Boolean(input && saved.data && (saved.data.input ? !sameInput(input, saved.data.input) : true));

  const save = async () => {
    if (!input || !savedUrl || saving) return;
    const v = validateInput(input);
    if (!v.ok) {
      setIssues(v.issues);
      return;
    }
    setIssues([]);
    setSaving(true);
    setSaveError(null);
    try {
      await apiSend('PUT', savedUrl, v.input, CsDeckSavedResponseSchema);
      invalidate(savedUrl);
    } catch (e) {
      setSaveError(e instanceof ApiError ? e.message : t.saveError);
    } finally {
      setSaving(false);
    }
  };

  const download = async () => {
    const host = hostRef.current;
    if (!host || pdf || !data || !clean || !shown.length) return;
    setPdfError(false);
    setPdf({ done: 0, total: shown.length });
    try {
      // html-to-image・jspdf は、PDF を作るときにだけ読み込む
      const { downloadDeckPdf } = await import('./pdf/exportPdf');
      await downloadDeckPdf({
        total: shown.length,
        render: (i) => <DeckSlideView key={i} id={shown[i]} data={data} input={clean} page={i + 1} total={shown.length} />,
        host,
        filename: pdfFilename(data.company.name, data.month),
        onProgress: (done, total) => setPdf({ done, total }),
      });
    } catch {
      setPdfError(true);
    } finally {
      setPdf(null);
    }
  };

  const toggleOmit = (tid: CsDeckTemplateId) => {
    if (!input) return;
    setInput({ ...input, omit: input.omit.includes(tid) ? input.omit.filter((x) => x !== tid) : [...input.omit, tid] });
  };

  const status = !ready || !saved.data ? '' : saved.data.input ? (dirty ? t.unsaved : t.saved(isoToJstDisplay(saved.data.updatedAt) ?? '', saved.data.updatedBy ?? '')) : t.neverSaved;

  return (
    <>
      <PageHeader title={t.title} context={t.context} />
      {meta?.mock ? <Notice tone="info">{t.sample}</Notice> : null}
      {!canWrite && me && !savedFailed ? <Notice tone="warn">{t.readOnly}</Notice> : null}

      <section className="card cd-bar" aria-label={t.companyPick}>
        <div className="field">
          <label htmlFor="cd-company-q">{t.company}</label>
          <input id="cd-company-q" className="ctl" type="search" value={q} placeholder={t.companySearch} aria-label={t.companySearch} onChange={(e) => setQ(e.target.value)} />
          <select className="ctl cd-company" value={id} aria-label={t.companyPick} onChange={(e) => setUrl({ company: e.target.value, month: '', slide: '' })} disabled={!board.data}>
            <option value="">{t.companyNone}</option>
            {id && !companies.some((c) => c.id === id) ? <option value={id}>{d?.company.name ?? id}</option> : null}
            {companies.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="cd-month">{t.month}</label>
          <select id="cd-month" className="ctl" value={month} onChange={(e) => setUrl({ month: e.target.value })} disabled={!d}>
            {months.map((m) => (
              <option key={m} value={m}>
                {fmtMonthJa(m)}
                {meta && m === meta.month ? t.monthPartial : ''}
              </option>
            ))}
          </select>
        </div>
        {d ? (
          <Link to={`/companies/${id}`} className="cd-open">
            {t.openCompany}
          </Link>
        ) : null}
        <div className="cd-actions">
          <span className="cd-status" data-testid="cd-status" role="status">
            {status}
          </span>
          <Button size="sm" title={t.suggestTitle} disabled={!ready || !insights} onClick={() => input && insights && setInput({ ...input, good: insights.good, improve: insights.improve, strategy: insights.strategy })}>
            {t.suggest}
          </Button>
          <Button size="sm" variant="primary" loading={saving} disabled={!ready || !canWrite || !dirty} onClick={() => void save()}>
            {saving ? t.saving : t.save}
          </Button>
          <Button size="sm" disabled={!ready || pdf !== null || !shown.length} onClick={() => void download()}>
            {pdf ? t.pdfBusy(pdf.done, pdf.total) : t.pdf}
          </Button>
        </div>
      </section>
      {pdf ? <progress className="cd-progress" max={pdf.total} value={pdf.done} aria-label={t.pdf} /> : null}
      {savedFailed ? <Notice tone="warn">{t.savedLoadError}</Notice> : null}
      {saveError ? <Notice tone="error">{saveError}</Notice> : null}
      {pdfError ? <Notice tone="error">{t.pdfError}</Notice> : null}
      {issues.length ? (
        <Notice tone="warn">
          {t.fixIssues(issues.length)}: {issues.slice(0, 4).map((i) => `${i.path} — ${i.message}`).join(' / ')}
        </Notice>
      ) : null}

      {!id ? (
        <EmptyState title={t.pickFirst.title} body={t.pickFirst.body} />
      ) : detail.error ? (
        <Notice tone="warn">{detail.error instanceof ApiError && detail.error.status === 404 ? t.notFound : t.loadError}</Notice>
      ) : !ready || !data || !input || !clean ? (
        <Skeleton variant="row" rows={6} />
      ) : (
        <div className="cd-app">
          <InputPanel data={data} input={input} onChange={setInput} />
          <div className="cd-preview">
            <section className="card" aria-label={t.preview}>
              <div className="card-head">
                <h2>{t.preview}</h2>
                <span className="lead" data-testid="cd-page">
                  {TEMPLATES[current].name}
                  {currentPage >= 0 ? `・${t.pageOf(currentPage + 1, shown.length)}` : `・${t.notInDeck}`}
                </span>
              </div>
              <div className="cd-stage" data-testid="cd-stage">
                <ScaledSlide id={current} data={data} input={clean} page={currentPage >= 0 ? currentPage + 1 : 1} total={Math.max(1, shown.length)} />
              </div>
            </section>
            <section className="card" aria-label={t.slides}>
              <div className="card-head">
                <h2>{t.slides}</h2>
              </div>
              <ol className="cd-list" data-testid="cd-list">
                {plan.map((p) => (
                  <li key={p.id} className={`cd-item cd-item--${p.state}${p.id === current ? ' on' : ''}`} data-slide={p.id} data-state={p.state}>
                    <button type="button" className="cd-item-main" aria-current={p.id === current ? 'true' : undefined} onClick={() => setUrl({ slide: p.id })}>
                      <span className="cd-item-name">{TEMPLATES[p.id].name}</span>
                      <span className="cd-item-state">{t.state[p.state]}</span>
                    </button>
                    {p.id !== 'cover' ? (
                      <Button variant="ghost" size="sm" aria-label={`${TEMPLATES[p.id].name}: ${p.state === 'omitted' ? t.restore : t.omit}`} onClick={() => toggleOmit(p.id)}>
                        {p.state === 'omitted' ? t.restore : t.omit}
                      </Button>
                    ) : null}
                  </li>
                ))}
              </ol>
            </section>
          </div>
        </div>
      )}
      {/* PDF 用に、スライドを 1 枚ずつ実寸で描く場所（画面の外） */}
      <div ref={hostRef} className="cd-pdf-host" aria-hidden="true" />
    </>
  );
}
