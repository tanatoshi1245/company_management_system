import type { ReactNode } from 'react';
import { CS_DECK_LIMITS, SELECTION_STAGES, type CsDeckInput, type CsDeckTemplateId, type SelectionStage } from '../../../../shared/csDeck/schema';
import { Button } from '../../../components/ui/Button';
import { Help } from '../../../components/ui/Help';
import { Segmented } from '../../../components/ui/Segmented';
import { fmtInt, fmtYmd } from '../../../lib/format';
import type { DeckData } from '../csDeckModel';
import { t as tDeck } from '../locale';

const L = CS_DECK_LIMITS;

function Section({ title, help, children, testId }: { title: string; help: string; children: ReactNode; testId: string }) {
  return (
    <section className="card cd-sec" aria-label={title} data-testid={testId}>
      <div className="card-head">
        <h2>
          {title} <Help text={help} />
        </h2>
      </div>
      {children}
    </section>
  );
}

function Sub({ children }: { children: ReactNode }) {
  return <div className="cd-sub">{children}</div>;
}

/** 1 行 1 文の一覧（現状・課題・お伺い事項・お願い事項・注目点） */
function Lines({ label, items, onChange, max, maxLength, placeholder }: { label: string; items: string[]; onChange: (v: string[]) => void; max: number; maxLength: number; placeholder: string }) {
  const t = tDeck();
  return (
    <div className="cd-lines" role="group" aria-label={label}>
      {items.map((v, i) => (
        <div key={i} className="cd-line">
          <span className="num cd-line-no" aria-hidden="true">
            {i + 1}
          </span>
          <input className="ctl" type="text" value={v} maxLength={maxLength} placeholder={placeholder} aria-label={`${label} ${i + 1}`} onChange={(e) => onChange(items.map((x, k) => (k === i ? e.target.value : x)))} />
          <Button variant="ghost" size="sm" aria-label={`${label} ${i + 1}: ${t.remove}`} onClick={() => onChange(items.filter((_x, k) => k !== i))}>
            {t.remove}
          </Button>
        </div>
      ))}
      <div>
        <Button size="sm" disabled={items.length >= max} aria-label={`${label}: ${t.add}`} onClick={() => onChange([...items, ''])}>
          {t.add}
        </Button>
      </div>
    </div>
  );
}

/** 1 行に複数の欄がある一覧（施策・改善例・プラン・試算）。fields = 欄の定義（どの値を・どんなラベルで） */
function Rows<T extends Record<string, string | number>>({
  label,
  rows,
  onChange,
  max,
  blank,
  fields,
}: {
  label: string;
  rows: T[];
  onChange: (v: T[]) => void;
  max: number;
  blank: T;
  fields: { key: keyof T & string; label: string; maxLength?: number; number?: boolean; wide?: boolean }[];
}) {
  const t = tDeck();
  return (
    <div className="cd-lines" role="group" aria-label={label}>
      {rows.map((row, i) => (
        <div key={i} className="cd-plan-row">
          <span className="num cd-line-no" aria-hidden="true">
            {i + 1}
          </span>
          <div className="cd-fields">
            {fields.map((f) => (
              <input
                key={f.key}
                className={`ctl${f.number ? ' num' : ''}${f.wide ? ' wide' : ''}`}
                type={f.number ? 'number' : 'text'}
                min={f.number ? 0 : undefined}
                step={f.number ? 'any' : undefined}
                value={row[f.key]}
                maxLength={f.maxLength}
                placeholder={f.label}
                aria-label={`${f.label} ${i + 1}`}
                onChange={(e) => onChange(rows.map((x, k) => (k === i ? { ...x, [f.key]: f.number ? Number(e.target.value) : e.target.value } : x)))}
              />
            ))}
          </div>
          <Button variant="ghost" size="sm" aria-label={`${label} ${i + 1}: ${t.remove}`} onClick={() => onChange(rows.filter((_x, k) => k !== i))}>
            {t.remove}
          </Button>
        </div>
      ))}
      <div>
        <Button size="sm" disabled={rows.length >= max} aria-label={`${label}: ${t.add}`} onClick={() => onChange([...rows, { ...blank }])}>
          {t.add}
        </Button>
      </div>
    </div>
  );
}

function Text({ label, value, onChange, maxLength, type = 'text' }: { label: string; value: string; onChange: (v: string) => void; maxLength?: number; type?: 'text' | 'date' }) {
  return <input className="ctl" type={type} value={value} maxLength={maxLength} placeholder={label} aria-label={label} title={label} onChange={(e) => onChange(e.target.value)} />;
}

/**
 * 入力欄（左の列）。**いまの型（契約体系 × 場面）で、資料に入っている・入れられるスライドの分だけ**出す（active）。
 * 数値のスライド（実績・推移・スカウト・求人別）は入力が無いので、ここには出ない。
 */
export function InputPanel({ data, input, onChange, active, hotJobs }: { data: DeckData; input: CsDeckInput; onChange: (next: CsDeckInput) => void; active: ReadonlySet<CsDeckTemplateId>; hotJobs: CsDeckInput['options'] }) {
  const t = tDeck();
  const set = (patch: Partial<CsDeckInput>) => onChange({ ...input, ...patch });
  const setRow = (i: number, patch: Partial<CsDeckInput['selection'][number]>) => set({ selection: input.selection.map((r, k) => (k === i ? { ...r, ...patch } : r)) });
  const r = data.renewal;
  const renewalText = r.plan ? (r.reason === 'ok' ? t.renewal.ok(fmtYmd(r.plan.proposalFrom), fmtYmd(r.plan.applyBy), r.due) : t.renewal.other(fmtYmd(r.plan.proposalFrom), fmtYmd(r.plan.applyBy))) : t.renewal.noEnd;
  const refs = data.systemSelection.filter((s) => s.count > 0);
  const on = (id: CsDeckTemplateId) => active.has(id);
  return (
    <div className="cd-inputs">
      {on('review.selection') && (
        <Section title={t.sections.hearing} help={t.help.hearing} testId="cd-sec-selection">
          <Sub>{t.questions}</Sub>
          <Lines label={t.questions} items={input.questions} onChange={(questions) => set({ questions })} max={L.questions} maxLength={L.question} placeholder={t.questionPlaceholder} />
          <Sub>{t.selection}</Sub>
          <div className="field cd-field">
            <label htmlFor="cd-hearing">{t.hearingDate}</label>
            <input id="cd-hearing" className="ctl" type="date" value={input.hearingDate} max={data.asOf} onChange={(e) => set({ hearingDate: e.target.value })} />
          </div>
          {input.selection.map((row, i) => (
            <div key={i} className="cd-sel-row">
              <input className="ctl" type="text" value={row.position} maxLength={L.position} placeholder={t.position} aria-label={`${t.position} ${i + 1}`} onChange={(e) => setRow(i, { position: e.target.value })} />
              <select className="ctl" value={row.stage} aria-label={`${t.stage} ${i + 1}`} onChange={(e) => setRow(i, { stage: e.target.value as SelectionStage })}>
                {SELECTION_STAGES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
              <input className="ctl num" type="number" min={0} max={999} value={row.count} aria-label={`${t.count} ${i + 1}`} onChange={(e) => setRow(i, { count: Number(e.target.value) })} />
              <input className="ctl" type="text" value={row.note} maxLength={L.selectionNote} placeholder={t.note} aria-label={`${t.note} ${i + 1}`} onChange={(e) => setRow(i, { note: e.target.value })} />
              <Button variant="ghost" size="sm" aria-label={`${t.position} ${i + 1}: ${t.remove}`} onClick={() => set({ selection: input.selection.filter((_x, k) => k !== i) })}>
                {t.remove}
              </Button>
            </div>
          ))}
          <div>
            <Button size="sm" disabled={input.selection.length >= L.selectionRows} aria-label={`${t.selection}: ${t.add}`} onClick={() => set({ selection: [...input.selection, { position: '', stage: '書類選考', count: 1, note: '' }] })}>
              {t.add}
            </Button>
          </div>
          <Text label={t.memo} value={input.hearingMemo} maxLength={L.hearingMemo} onChange={(hearingMemo) => set({ hearingMemo })} />
          {refs.length > 0 && (
            <p className="cd-ref" data-testid="cd-system-ref">
              {t.systemRef}: {refs.map((s) => `${s.label} ${fmtInt(s.count)}`).join(' / ')}
            </p>
          )}
        </Section>
      )}

      {on('review.points') && (
        <Section title={t.sections.points} help={t.help.points} testId="cd-sec-points">
          <Sub>{t.facts}</Sub>
          <Lines label={t.facts} items={input.facts} onChange={(facts) => set({ facts })} max={L.points} maxLength={L.point} placeholder={t.pointPlaceholder} />
          <Sub>{t.issues}</Sub>
          <Lines label={t.issues} items={input.issues} onChange={(issues) => set({ issues })} max={L.points} maxLength={L.point} placeholder={t.pointPlaceholder} />
        </Section>
      )}

      {on('plan.strategy') && (
        <Section title={t.sections.strategy} help={t.help.strategy} testId="cd-sec-strategy">
          <Rows
            label={t.sections.strategy}
            rows={input.strategy}
            onChange={(strategy) => set({ strategy })}
            max={L.strategyRows}
            blank={{ title: '', action: '', when: '', goal: '' }}
            fields={[
              { key: 'title', label: t.strategyTitle, maxLength: L.strategyTitle },
              { key: 'action', label: t.strategyAction, maxLength: L.strategyAction, wide: true },
              { key: 'when', label: t.strategyWhen, maxLength: L.strategyWhen },
              { key: 'goal', label: t.strategyGoal, maxLength: L.strategyGoal },
            ]}
          />
          <Sub>{t.requests}</Sub>
          <Lines label={t.requests} items={input.requests} onChange={(requests) => set({ requests })} max={L.requests} maxLength={L.request} placeholder={t.requestPlaceholder} />
        </Section>
      )}

      {on('review.audience') && (
        <Section title={t.sections.audience} help={t.help.audience} testId="cd-sec-audience">
          <Lines label={t.audienceNote} items={input.audienceNotes} onChange={(audienceNotes) => set({ audienceNotes })} max={L.audienceNotes} maxLength={L.audienceNote} placeholder={t.audienceNote} />
        </Section>
      )}

      {on('review.options') && (
        <Section title={t.sections.options} help={t.help.options} testId="cd-sec-options">
          <Rows
            label={t.sections.options}
            rows={input.options}
            onChange={(options) => set({ options })}
            max={L.options}
            blank={{ name: '', when: '', result: '' }}
            fields={[
              { key: 'name', label: t.optionName, maxLength: L.optionName },
              { key: 'when', label: t.optionWhen, maxLength: L.optionWhen },
              { key: 'result', label: t.optionResult, maxLength: L.optionResult, wide: true },
            ]}
          />
          <div>
            <Button size="sm" disabled={!hotJobs.length || input.options.length >= L.options} title={hotJobs.length ? undefined : t.importHotNone} onClick={() => set({ options: [...input.options, ...hotJobs.filter((h) => !input.options.some((o) => o.name === h.name))].slice(0, L.options) })}>
              {t.importHot}
            </Button>
          </div>
        </Section>
      )}

      {on('plan.rewrite') && (
        <Section title={t.sections.rewrite} help={t.help.rewrite} testId="cd-sec-rewrite">
          <Rows
            label={t.sections.rewrite}
            rows={input.rewrites}
            onChange={(rewrites) => set({ rewrites })}
            max={L.rewrites}
            blank={{ label: '', before: '', after: '' }}
            fields={[
              { key: 'label', label: t.rewriteLabel, maxLength: L.rewriteLabel },
              { key: 'before', label: t.rewriteBefore, maxLength: L.rewriteText, wide: true },
              { key: 'after', label: t.rewriteAfter, maxLength: L.rewriteText, wide: true },
            ]}
          />
        </Section>
      )}

      {on('renewal.terms') && (
        <Section title={t.sections.terms} help={t.help.terms} testId="cd-sec-terms">
          <div className="cd-contract-inputs">
            <Text label={t.termRate} value={input.terms.rate} maxLength={L.term} onChange={(rate) => set({ terms: { ...input.terms, rate } })} />
            <Text label={t.termMinFee} value={input.terms.minFee} maxLength={L.term} onChange={(minFee) => set({ terms: { ...input.terms, minFee } })} />
            <Text label={t.termPayment} value={input.terms.payment} maxLength={L.term} onChange={(payment) => set({ terms: { ...input.terms, payment } })} />
            <Text label={t.termRenewalFee} value={input.terms.renewalFee} maxLength={L.term} onChange={(renewalFee) => set({ terms: { ...input.terms, renewalFee } })} />
          </div>
        </Section>
      )}

      {on('renewal.fee') && (
        <Section title={t.sections.fee} help={t.help.fee} testId="cd-sec-fee">
          <div className="field cd-field">
            <span className="lbl">{t.hired}</span>
            <Segmented
              ariaLabel={t.hired}
              value={input.fee.hired}
              onChange={(hired) => set({ fee: { ...input.fee, hired } })}
              options={[
                { key: '', label: t.hiredOptions[''] },
                { key: 'yes', label: t.hiredOptions.yes },
                { key: 'no', label: t.hiredOptions.no },
              ]}
            />
          </div>
          <div className="cd-contract-inputs">
            <Text label={t.nextFee} value={input.fee.nextFee} maxLength={L.term} onChange={(nextFee) => set({ fee: { ...input.fee, nextFee } })} />
            <Text label={t.feeNote} value={input.fee.note} maxLength={L.feeNote} onChange={(note) => set({ fee: { ...input.fee, note } })} />
          </div>
        </Section>
      )}

      {on('renewal.simulation') && (
        <Section title={t.sections.simulation} help={t.help.simulation} testId="cd-sec-simulation">
          <div className="field cd-field">
            <label htmlFor="cd-sim-salary">{t.simSalary}</label>
            <input id="cd-sim-salary" className="ctl num cd-money" type="number" min={0} step={100000} value={input.simulation.salary} onChange={(e) => set({ simulation: { ...input.simulation, salary: Number(e.target.value) } })} />
          </div>
          <Rows
            label={t.sections.simulation}
            rows={input.simulation.plans}
            onChange={(plans) => set({ simulation: { ...input.simulation, plans } })}
            max={L.simPlans}
            blank={{ name: '', term: '', fixed: 0, ratePct: 0 }}
            fields={[
              { key: 'name', label: t.simName, maxLength: L.planName },
              { key: 'term', label: t.simTerm, maxLength: L.planCell },
              { key: 'fixed', label: t.simFixed, number: true },
              { key: 'ratePct', label: t.simRate, number: true },
            ]}
          />
        </Section>
      )}

      {on('plan.contract') && (
        <Section title={t.sections.plans} help={t.help.plans} testId="cd-sec-plans">
          <Text label={t.currentPrice} value={input.currentPrice} maxLength={L.planCell} onChange={(currentPrice) => set({ currentPrice })} />
          <Rows
            label={t.sections.plans}
            rows={input.plans}
            onChange={(plans) => set({ plans })}
            max={L.plans}
            blank={{ name: '', term: '', jobs: '', scouts: '', extras: '', price: '' }}
            fields={[
              { key: 'name', label: t.planName, maxLength: L.planName },
              { key: 'term', label: t.planTerm, maxLength: L.planCell },
              { key: 'jobs', label: t.planJobs, maxLength: L.planCell },
              { key: 'scouts', label: t.planScouts, maxLength: L.planCell },
              { key: 'extras', label: t.planExtras, maxLength: L.planCell },
              { key: 'price', label: t.planPrice, maxLength: L.planCell },
            ]}
          />
          <Text label={t.planNote} value={input.planNote} maxLength={L.planNote} onChange={(planNote) => set({ planNote })} />
        </Section>
      )}

      {on('renewal.schedule') && (
        <Section title={t.sections.schedule} help={t.help.schedule} testId="cd-sec-schedule">
          <p className="cd-ref" data-testid="cd-renewal-status">
            {renewalText}
          </p>
          <div className="field cd-field">
            <label htmlFor="cd-feedback">{t.feedbackBy}</label>
            <input id="cd-feedback" className="ctl" type="date" value={input.schedule.feedbackBy} onChange={(e) => set({ schedule: { ...input.schedule, feedbackBy: e.target.value } })} />
          </div>
          <div className="field cd-field">
            <label htmlFor="cd-apply">{t.applyBy}</label>
            <input id="cd-apply" className="ctl" type="date" value={input.schedule.applyBy} onChange={(e) => set({ schedule: { ...input.schedule, applyBy: e.target.value } })} />
          </div>
          <Text label={t.scheduleNote} value={input.schedule.note} maxLength={L.scheduleNote} onChange={(note) => set({ schedule: { ...input.schedule, note } })} />
        </Section>
      )}
    </div>
  );
}
