import type { ReactNode } from 'react';
import { CS_DECK_LIMITS, SELECTION_STAGES, type CsDeckInput, type SelectionStage } from '../../../../shared/csDeck/schema';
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

/** 1 行 1 文の一覧（良かった点・改善できる点） */
function Lines({ label, items, onChange, max, placeholder, addLabel, removeLabel }: { label: string; items: string[]; onChange: (v: string[]) => void; max: number; placeholder: string; addLabel: string; removeLabel: string }) {
  return (
    <div className="cd-lines">
      {items.map((v, i) => (
        <div key={i} className="cd-line">
          <span className="num cd-line-no" aria-hidden="true">
            {i + 1}
          </span>
          <input className="ctl" type="text" value={v} maxLength={L.point} placeholder={placeholder} aria-label={`${label} ${i + 1}`} onChange={(e) => onChange(items.map((x, k) => (k === i ? e.target.value : x)))} />
          <Button variant="ghost" size="sm" aria-label={`${label} ${i + 1}: ${removeLabel}`} onClick={() => onChange(items.filter((_x, k) => k !== i))}>
            {removeLabel}
          </Button>
        </div>
      ))}
      <div>
        <Button size="sm" disabled={items.length >= max} onClick={() => onChange([...items, ''])}>
          {addLabel}
        </Button>
      </div>
    </div>
  );
}

/**
 * 入力欄（左の列）: 選考状況（ヒアリング）→ 良かった点 → 改善できる点 → 来月の戦略 → ご契約内容のご提案。
 * 数値のスライド（実績・推移）は入力が無いので、ここには出ない。
 */
export function InputPanel({ data, input, onChange }: { data: DeckData; input: CsDeckInput; onChange: (next: CsDeckInput) => void }) {
  const t = tDeck();
  const set = (patch: Partial<CsDeckInput>) => onChange({ ...input, ...patch });
  const setRow = (i: number, patch: Partial<CsDeckInput['selection'][number]>) => set({ selection: input.selection.map((r, k) => (k === i ? { ...r, ...patch } : r)) });
  const setPlan = (i: number, patch: Partial<CsDeckInput['strategy'][number]>) => set({ strategy: input.strategy.map((r, k) => (k === i ? { ...r, ...patch } : r)) });
  const r = data.renewal;
  const renewalText = r.reason === 'ok' && r.plan ? t.renewal.ok(fmtYmd(r.plan.proposalFrom), fmtYmd(r.plan.applyBy), r.due) : r.reason === 'noEnd' ? t.renewal.noEnd : r.reason === 'notPrepaid' ? t.renewal.notPrepaid : t.renewal.service;
  const refs = data.systemSelection.filter((s) => s.count > 0);
  return (
    <div className="cd-inputs">
      <Section title={t.sections.selection} help={t.help.selection} testId="cd-sec-selection">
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
          <Button size="sm" disabled={input.selection.length >= L.selectionRows} onClick={() => set({ selection: [...input.selection, { position: '', stage: '書類選考', count: 1, note: '' }] })}>
            {t.add}
          </Button>
        </div>
        {refs.length > 0 && (
          <p className="cd-ref" data-testid="cd-system-ref">
            {t.systemRef}: {refs.map((s) => `${s.label} ${fmtInt(s.count)}`).join(' / ')}
          </p>
        )}
      </Section>

      <Section title={t.sections.good} help={t.help.points} testId="cd-sec-good">
        <Lines label={t.sections.good} items={input.good} onChange={(good) => set({ good })} max={L.points} placeholder={t.pointPlaceholder} addLabel={t.add} removeLabel={t.remove} />
      </Section>

      <Section title={t.sections.improve} help={t.help.points} testId="cd-sec-improve">
        <Lines label={t.sections.improve} items={input.improve} onChange={(improve) => set({ improve })} max={L.points} placeholder={t.pointPlaceholder} addLabel={t.add} removeLabel={t.remove} />
      </Section>

      <Section title={t.sections.strategy} help={t.help.strategy} testId="cd-sec-strategy">
        {input.strategy.map((row, i) => (
          <div key={i} className="cd-plan-row">
            <span className="num cd-line-no" aria-hidden="true">
              {i + 1}
            </span>
            <div className="cd-plan-fields">
              <input className="ctl" type="text" value={row.title} maxLength={L.strategyTitle} placeholder={t.strategyTitle} aria-label={`${t.strategyTitle} ${i + 1}`} onChange={(e) => setPlan(i, { title: e.target.value })} />
              <input className="ctl" type="text" value={row.action} maxLength={L.strategyAction} placeholder={t.strategyAction} aria-label={`${t.strategyAction} ${i + 1}`} onChange={(e) => setPlan(i, { action: e.target.value })} />
              <input className="ctl" type="text" value={row.goal} maxLength={L.strategyGoal} placeholder={t.strategyGoal} aria-label={`${t.strategyGoal} ${i + 1}`} onChange={(e) => setPlan(i, { goal: e.target.value })} />
            </div>
            <Button variant="ghost" size="sm" aria-label={`${t.strategyTitle} ${i + 1}: ${t.remove}`} onClick={() => set({ strategy: input.strategy.filter((_x, k) => k !== i) })}>
              {t.remove}
            </Button>
          </div>
        ))}
        <div>
          <Button size="sm" disabled={input.strategy.length >= L.strategyRows} onClick={() => set({ strategy: [...input.strategy, { title: '', action: '', goal: '' }] })}>
            {t.add}
          </Button>
        </div>
      </Section>

      <Section title={t.sections.contract} help={t.help.contract} testId="cd-sec-contract">
        <div className="field cd-field">
          <span className="lbl">{t.include.label}</span>
          <Segmented
            ariaLabel={t.include.label}
            value={input.contract.include}
            onChange={(include) => set({ contract: { ...input.contract, include } })}
            options={[
              { key: 'auto', label: t.include.auto },
              { key: 'on', label: t.include.on },
              { key: 'off', label: t.include.off },
            ]}
          />
        </div>
        <p className="cd-ref" data-testid="cd-renewal-status">
          {renewalText}
        </p>
        <div className="cd-contract-inputs">
          <input className="ctl" type="text" value={input.contract.price} maxLength={L.contractPrice} placeholder={t.pricePlaceholder} aria-label={t.price} onChange={(e) => set({ contract: { ...input.contract, price: e.target.value } })} />
          <input className="ctl" type="text" value={input.contract.note} maxLength={L.contractNote} placeholder={t.contractNote} aria-label={t.contractNote} onChange={(e) => set({ contract: { ...input.contract, note: e.target.value } })} />
        </div>
      </Section>
    </div>
  );
}
