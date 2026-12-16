import { useEffect, useMemo, useRef, useState } from 'react';
import { z } from 'zod';
import type { PageProps } from '../../router';
import { Link } from '../../router';
import { useUrlState } from '../../lib/urlState';
import { invalidate, useResource } from '../../lib/useResource';
import { apiSend, ApiError } from '../../lib/api';
import { useSession } from '../../lib/session';
import { BoardResponseSchema } from '../../../shared/schema/board';
import { AttributesResponseSchema, CompanyDetailResponseSchema, JobsResponseSchema } from '../../../shared/schema/company';
import { fmtMonthJa, isoToJstDisplay } from '../../../shared/calendar/periods';
import { normalizeQuery } from '../../../shared/metrics/board';
import { getLang } from '../../../shared/i18n/lang';
import { KIND_NAME, SCENE_NAME, TEMPLATE_NAME, kindOfContract } from '../../../shared/csDeck/presets';
import { CS_DECK_TEMPLATES, CsDeckSavedResponseSchema, type CsDeckInput, type CsDeckLang, type CsDeckScene, type CsDeckTemplateId } from '../../../shared/csDeck/schema';
import { PageHeader } from '../../components/ui/PageHeader';
import { Notice } from '../../components/ui/Notice';
import { Button } from '../../components/ui/Button';
import { EmptyState } from '../../components/ui/EmptyState';
import { Skeleton } from '../../components/ui/Skeleton';
import { Segmented } from '../../components/ui/Segmented';
import { buildDeckData, cleanInput, deckInsights, deckMonths, defaultDeckMonth, detailRange, fillSuggestions, hotJobOptions, moveSlide, pdfFilename, planSlides, QUESTION_TEMPLATES, sameInput, shownSlides, toEditable, validateInput, type InputIssue } from './csDeckModel';
import { InputPanel } from './components/InputPanel';
import { DeckSlideView, ScaledSlide } from './slides/_shared/DeckSlideView';
import './slides/_shared/fonts';
import '../../styles/deck-slide.css';
import '../../styles/cs-deck.css';
import { t as tDeck } from './locale';

const UrlSchema = z.object({
  /** 企業 ID */
  company: z.string().regex(/^\d{0,12}$/).default(''),
  /** 対象月（YYYY-MM）。空 = 既定（月の前半は前月、後半は当月） */
  month: z.string().regex(/^(\d{4}-(0[1-9]|1[0-2]))?$/).default(''),
  /** 場面。空 = 定例 / renewal = 更新 */
  scene: z.enum(['', 'renewal']).default(''),
  /** プレビューに出しているスライド */
  slide: z.string().max(40).default(''),
});
type Url = z.infer<typeof UrlSchema>;
const URL_DEFAULTS: Url = { company: '', month: '', scene: '', slide: '' };

/**
 * 月次レポート（/cs-deck）: CS が企業へ出す定例・更新の資料を作るページ（docs/月次レポート.md）。
 * 上 = 企業・対象月・場面（定例 / 更新）・契約体系・スライドの言語、左 = 入力、右 = スライドのプレビューと一覧（外す・足す・並べ替え）。
 * 数値は企業詳細・属性・求人の API から組み立てる（企業ページと同じ値）。入力は 企業 × 対象月 × 場面 で D1 に保存する。
 */
export default function CsDeckPage(_props: PageProps) {
  const t = tDeck();
  const ui: CsDeckLang = getLang() === 'en' ? 'en' : 'ja';
  const { me, meta } = useSession();
  const [url, setUrl] = useUrlState(UrlSchema, URL_DEFAULTS);
  const enabled = meta?.csDeck === true;
  const id = url.company;
  const scene: CsDeckScene = url.scene === 'renewal' ? 'renewal' : 'regular';

  const board = useResource(enabled && meta ? `/api/board?month=${meta.month}` : null, BoardResponseSchema, { ttlMs: 5 * 60_000 });
  const detail = useResource(enabled && meta && id ? `/api/companies/${id}?month=${meta.month}` : null, CompanyDetailResponseSchema, { ttlMs: 5 * 60_000 });
  const d = detail.data && detail.data.company.id === id ? detail.data : null;
  const months = useMemo(() => (d ? deckMonths(d) : []), [d]);
  const month = d ? (months.includes(url.month) ? url.month : defaultDeckMonth(d)) : '';
  const range = useMemo(() => (d && month ? detailRange(d, month, scene) : null), [d, month, scene]);
  const attrs = useResource(range ? `/api/companies/${id}/attributes?from=${range.from}&to=${range.to}` : null, AttributesResponseSchema, { ttlMs: 5 * 60_000 });
  const jobs = useResource(range ? `/api/companies/${id}/jobs?from=${range.from}&to=${range.to}` : null, JobsResponseSchema, { ttlMs: 5 * 60_000 });
  const savedUrl = d && month ? `/api/companies/${id}/cs-deck/${month}/${scene}` : null;
  const savedRes = useResource(savedUrl, CsDeckSavedResponseSchema, { ttlMs: 60_000 });
  // 保存した入力を読めなかったときも、下書き（候補）から作れるようにする（保存はできない）
  const savedFailed = Boolean(savedUrl && savedRes.error && !savedRes.data);
  const saved = useMemo(() => ({ data: savedRes.data ?? (savedFailed ? { companyId: id, month, scene, input: null, updatedBy: null, updatedAt: null } : null) }), [savedRes.data, savedFailed, id, month, scene]);
  const savedReady = Boolean(saved.data && saved.data.companyId === id && saved.data.month === month && saved.data.scene === scene);

  // 編集中の入力。企業・対象月・場面・保存の内容が変わったら、保存の内容（無ければ、候補を入れた下書き）から作り直す
  const [input, setInput] = useState<CsDeckInput | null>(null);
  const [issues, setIssues] = useState<InputIssue[]>([]);
  const loadedKey = useRef('');
  const key = savedReady && d ? `${id}|${month}|${scene}|${saved.data?.updatedAt ?? ''}` : '';
  useEffect(() => {
    if (!key || !d || loadedKey.current === key) return;
    loadedKey.current = key;
    if (saved.data?.input) setInput(toEditable(saved.data.input));
    else {
      // スライドの言語の既定は、画面の言語
      const blank = toEditable(null, ui);
      const base = buildDeckData({ detail: d, month, scene, input: blank, sample: false });
      setInput(fillSuggestions(blank, deckInsights(base), scene));
    }
    setIssues([]);
  }, [key, d, month, scene, saved.data, ui]);
  const ready = Boolean(d && input && loadedKey.current === key && key);

  const attrsData = attrs.data && range && attrs.data.from === range.from && attrs.data.to === range.to ? attrs.data : null;
  const jobsData = jobs.data && range && jobs.data.from === range.from && jobs.data.to === range.to ? jobs.data : null;
  const data = useMemo(() => (d && month && input ? buildDeckData({ detail: d, month, scene, input, sample: meta?.mock === true, attributes: attrsData, jobs: jobsData }) : null), [d, month, scene, input, meta?.mock, attrsData, jobsData]);
  const insights = useMemo(() => (data ? deckInsights(data) : null), [data]);
  const hotJobs = useMemo(() => (data && jobsData ? hotJobOptions(data, jobsData.rows.flatMap((r) => (r.hot ? [{ title: r.title, from: r.hot.from, to: r.hot.to }] : []))) : []), [data, jobsData]);

  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [pdf, setPdf] = useState<{ done: number; total: number } | null>(null);
  const [pdfError, setPdfError] = useState(false);
  const hostRef = useRef<HTMLDivElement>(null);

  const clean = useMemo(() => (input ? cleanInput(input) : null), [input]);
  const plan = useMemo(() => (data && input ? planSlides(data, input) : []), [data, input]);
  const shown = useMemo(() => shownSlides(plan), [plan]);
  // 入力欄を出すスライド: いまの型に入っていて、外していない・足してあるもの
  const active = useMemo(() => new Set(plan.filter((p) => p.state === 'shown' || p.state === 'empty').map((p) => p.id)), [plan]);
  const current: CsDeckTemplateId = (CS_DECK_TEMPLATES as readonly string[]).includes(url.slide) && plan.some((p) => p.id === url.slide) ? (url.slide as CsDeckTemplateId) : (shown[0] ?? 'cover');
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
        render: (i) => <DeckSlideView key={i} id={shown[i]} data={data} input={clean} page={i + 1} total={shown.length} shown={shown} />,
        host,
        filename: pdfFilename(data.company.name, data.month, scene, data.lang),
        onProgress: (done, total) => setPdf({ done, total }),
      });
    } catch {
      setPdfError(true);
    } finally {
      setPdf(null);
    }
  };

  /** 外す / 戻す / 足す */
  const toggle = (tid: CsDeckTemplateId) => {
    if (!input) return;
    const p = plan.find((x) => x.id === tid);
    if (!p || p.level === 'must') return;
    if (p.state === 'optional') setInput({ ...input, add: [...input.add.filter((x) => x !== tid), tid], omit: input.omit.filter((x) => x !== tid) });
    else if (p.state === 'omitted') setInput({ ...input, omit: input.omit.filter((x) => x !== tid) });
    else if (p.level === 'optional') setInput({ ...input, add: input.add.filter((x) => x !== tid) });
    else setInput({ ...input, omit: [...input.omit, tid] });
  };

  /** スライドの言語を切り替える。候補のまま（CS が直していない）の欄は、新しい言語の候補に入れ替える */
  const setDeckLang = (lang: CsDeckLang) => {
    if (!input || !d || lang === input.lang) return;
    const before = deckInsights(buildDeckData({ detail: d, month, scene, input, sample: false }));
    const after = deckInsights(buildDeckData({ detail: d, month, scene, input: { ...input, lang }, sample: false }));
    const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
    setInput({
      ...input,
      lang,
      facts: same(input.facts, before.facts) ? after.facts : input.facts,
      issues: same(input.issues, before.issues) ? after.issues : input.issues,
      strategy: same(input.strategy, before.strategy) ? after.strategy : input.strategy,
      questions: same(input.questions, QUESTION_TEMPLATES[scene][input.lang]) ? QUESTION_TEMPLATES[scene][lang] : input.questions,
    });
  };

  const status = !ready || !saved.data ? '' : saved.data.input ? (dirty ? t.unsaved : t.saved(isoToJstDisplay(saved.data.updatedAt) ?? '', saved.data.updatedBy ?? '')) : t.neverSaved;
  const autoKind = d ? kindOfContract(d.company.contractKind) : 'prepaid';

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
        <div className="field" title={t.sceneTitle}>
          <span className="lbl">{t.scene}</span>
          <Segmented
            ariaLabel={t.scene}
            value={scene}
            onChange={(s) => setUrl({ scene: s === 'renewal' ? 'renewal' : '', slide: '' })}
            options={[
              { key: 'regular', label: SCENE_NAME.regular[ui] },
              { key: 'renewal', label: SCENE_NAME.renewal[ui] },
            ]}
          />
        </div>
        {d ? (
          <Link to={`/companies/${id}`} className="cd-open">
            {t.openCompany}
          </Link>
        ) : null}
        <div className="cd-bar-row2">
          <div className="field" title={t.kindTitle}>
            <span className="lbl">{t.kind}</span>
            <Segmented
              ariaLabel={t.kind}
              value={input?.kind ?? 'auto'}
              onChange={(kind) => input && setInput({ ...input, kind })}
              options={[
                { key: 'auto', label: t.kindAuto(KIND_NAME[autoKind][ui]), disabled: !ready },
                { key: 'prepaid', label: KIND_NAME.prepaid[ui], disabled: !ready },
                { key: 'success', label: KIND_NAME.success[ui], disabled: !ready },
              ]}
            />
          </div>
          <div className="field" title={t.langTitle}>
            <span className="lbl">{t.lang}</span>
            <Segmented
              ariaLabel={t.lang}
              value={input?.lang ?? ui}
              onChange={setDeckLang}
              options={[
                { key: 'ja', label: '日本語', disabled: !ready },
                { key: 'en', label: 'English', disabled: !ready },
              ]}
            />
          </div>
          <div className="cd-actions">
            <span className="cd-status" data-testid="cd-status" role="status">
              {status}
            </span>
            <Button size="sm" title={t.suggestTitle} disabled={!ready || !insights} onClick={() => input && insights && setInput({ ...input, facts: insights.facts, issues: insights.issues, strategy: insights.strategy, questions: QUESTION_TEMPLATES[scene][input.lang] })}>
              {t.suggest}
            </Button>
            <Button size="sm" variant="primary" loading={saving} disabled={!ready || !canWrite || !dirty} onClick={() => void save()}>
              {saving ? t.saving : t.save}
            </Button>
            <Button size="sm" disabled={!ready || pdf !== null || !shown.length} onClick={() => void download()}>
              {pdf ? t.pdfBusy(pdf.done, pdf.total) : t.pdf}
            </Button>
          </div>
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
          <InputPanel data={data} input={input} onChange={setInput} active={active} hotJobs={hotJobs} />
          <div className="cd-preview">
            <section className="card" aria-label={t.preview}>
              <div className="card-head">
                <h2>{t.preview}</h2>
                <span className="lead" data-testid="cd-page">
                  {TEMPLATE_NAME[current][ui]}
                  {currentPage >= 0 ? `・${t.pageOf(currentPage + 1, shown.length)}` : `・${t.notInDeck}`}
                </span>
              </div>
              <div className="cd-stage" data-testid="cd-stage">
                <ScaledSlide id={current} data={data} input={clean} page={currentPage >= 0 ? currentPage + 1 : 1} total={Math.max(1, shown.length)} shown={shown} />
              </div>
            </section>
            <section className="card" aria-label={t.slides}>
              <div className="card-head">
                <h2>{t.slides}</h2>
                <span className="lead" data-testid="cd-type">
                  {KIND_NAME[data.kind][ui]}・{SCENE_NAME[scene][ui]}
                </span>
                {input.order.length ? (
                  <Button variant="ghost" size="sm" onClick={() => setInput({ ...input, order: [] })}>
                    {t.resetOrder}
                  </Button>
                ) : null}
              </div>
              <ol className="cd-list" data-testid="cd-list">
                {plan.map((p, i) => {
                  const name = TEMPLATE_NAME[p.id][ui];
                  return (
                    <li key={p.id} className={`cd-item cd-item--${p.state}${p.id === current ? ' on' : ''}`} data-slide={p.id} data-state={p.state} data-level={p.level}>
                      <button type="button" className="cd-item-main" aria-current={p.id === current ? 'true' : undefined} onClick={() => setUrl({ slide: p.id })}>
                        <span className="cd-item-name">{name}</span>
                        <span className="cd-item-state">{t.state[p.state]}</span>
                      </button>
                      {p.id !== 'cover' ? (
                        <>
                          <Button variant="ghost" size="sm" aria-label={`${name}: ${t.up}`} disabled={i <= 1} onClick={() => setInput({ ...input, order: moveSlide(plan, p.id, -1) })}>
                            ↑
                          </Button>
                          <Button variant="ghost" size="sm" aria-label={`${name}: ${t.down}`} disabled={i >= plan.length - 1} onClick={() => setInput({ ...input, order: moveSlide(plan, p.id, 1) })}>
                            ↓
                          </Button>
                        </>
                      ) : null}
                      {p.level !== 'must' ? (
                        <Button variant="ghost" size="sm" className="cd-item-toggle" aria-label={`${name}: ${p.state === 'optional' ? t.addSlide : p.state === 'omitted' ? t.restore : t.omit}`} onClick={() => toggle(p.id)}>
                          {p.state === 'optional' ? t.addSlide : p.state === 'omitted' ? t.restore : t.omit}
                        </Button>
                      ) : (
                        <span className="cd-item-toggle" />
                      )}
                    </li>
                  );
                })}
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
