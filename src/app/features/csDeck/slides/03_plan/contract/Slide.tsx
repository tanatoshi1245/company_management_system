import { SlideFrame } from '../../_shared/SlideFrame';
import { fmtNum } from '../../_shared/charts';
import { ymdJa } from '../../../csDeckModel';
import { SECTIONS, type SlideProps } from '../../types';
import { TEXT } from './text';

function Rows({ rows }: { rows: [string, string][] }) {
  return (
    <dl className="cd-contract-rows">
      {rows.map(([k, v]) => (
        <div key={k} className="cd-contract-row">
          <dt>{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * ご契約について: 現在のご契約 → ご更新のご提案（同じ内容・同じ長さ）と、ご提案からご更新までの日程。
 * 日程と内容は Salesforce の「契約更新商談の自動作成」と同じロジック（src/shared/csDeck/renewal.ts）。
 * 自動のご提案の対象でない企業（成果報酬など）で CS が出すときは、現在のご契約と、CS が書いた補足・金額だけを出す。
 */
export function Slide({ data, input, page, total }: SlideProps) {
  const c = data.company;
  const plan = data.renewal.plan;
  const scout = c.scoutLimit === null ? TEXT.none : c.scoutLimitPeriod === 'month' ? TEXT.scoutMonth(fmtNum(c.scoutLimit)) : TEXT.scoutContract(fmtNum(c.scoutLimit));
  const jobs = c.jobLimit === null ? TEXT.none : TEXT.jobs(fmtNum(c.jobLimit));
  const period = c.contract.to ? TEXT.range(ymdJa(c.contract.from), ymdJa(c.contract.to)) : TEXT.rangeOpen(ymdJa(c.contract.from));
  const current: [string, string][] = [
    [TEXT.rows.plan, c.plan ?? TEXT.planNone],
    [TEXT.rows.period, period],
    [TEXT.rows.scout, scout],
    [TEXT.rows.jobs, jobs],
  ];
  const proposal: [string, string][] = plan
    ? [
        [TEXT.rows.plan, c.plan ? `${c.plan}（${TEXT.same}）` : TEXT.same],
        [TEXT.rows.period, `${TEXT.range(ymdJa(plan.nextFrom), ymdJa(plan.nextTo))}（${TEXT.months(Math.max(1, Math.round(plan.term)))}）`],
        [TEXT.rows.scout, scout === TEXT.none ? TEXT.none : `${scout}（${TEXT.same}）`],
        [TEXT.rows.jobs, jobs === TEXT.none ? TEXT.none : `${jobs}（${TEXT.same}）`],
      ]
    : [];
  if (input.contract.price) proposal.push([TEXT.rows.price, input.contract.price]);
  const lead = plan && c.contract.to ? TEXT.lead(ymdJa(c.contract.to)) : TEXT.leadManual;
  return (
    <SlideFrame page={page} total={total} sectionLabel={SECTIONS.contract} kicker={TEXT.kicker} title={lead} source={input.contract.price ? TEXT.priceNote : undefined} sample={data.sample}>
      <div className="cd-contract rs-fill">
        <div className="cd-contract-cards">
          <div className="card-soft cd-contract-card" data-card="current">
            <div className="cd-contract-title">{TEXT.current}</div>
            <Rows rows={current} />
          </div>
          <div className="cd-contract-arrow" aria-hidden="true">
            ▶
          </div>
          <div className="card-soft cd-contract-card cd-contract-card--proposal" data-card="proposal">
            <div className="cd-contract-title">{TEXT.proposal}</div>
            {proposal.length > 0 && <Rows rows={proposal} />}
            {input.contract.note && <div className="cd-contract-note">{input.contract.note}</div>}
          </div>
        </div>
        {plan && (
          <div className="step-flow cd-contract-steps" style={{ gridAutoFlow: 'row', gridTemplateColumns: 'repeat(3, 1fr)', gridTemplateRows: 'auto 1fr', columnGap: 14, rowGap: 8 }} data-testid="renewal-steps">
            {[
              [TEXT.steps.propose, TEXT.from(ymdJa(plan.proposalFrom))],
              [TEXT.steps.apply, TEXT.by(ymdJa(plan.applyBy))],
              [TEXT.steps.start, TEXT.on(ymdJa(plan.nextFrom))],
            ].map(([what, when], i) => (
              <div key={what} style={{ display: 'contents' }}>
                <div className="rs-when" style={{ gridColumn: i + 1, gridRow: 1 }}>
                  <span className="num rs-when-no">{String(i + 1).padStart(2, '0')}</span>
                  <span className="rs-when-text">{what}</span>
                </div>
                <div className={`step-box${i === 1 ? ' gold' : ''}`} style={{ gridColumn: i + 1, gridRow: 2 }}>
                  <div className="rs-next-what">{when}</div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </SlideFrame>
  );
}
