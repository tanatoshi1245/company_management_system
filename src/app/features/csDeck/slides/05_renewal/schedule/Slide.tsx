import type { ReactNode } from 'react';
import { dYmd } from '../../../../../../shared/csDeck/format';
import { SlideFrame } from '../../_shared/SlideFrame';
import { Steps } from '../../_shared/parts';
import { SECTIONS, type SlideProps } from '../../types';
import { TEXT } from './text';

/** ご更新までの日程: ご提案 →（1 次のご回答）→ お申込み → 現在のご契約の満了 → ご更新後の開始。日付の無い段階は出さない */
export function Slide({ data, input, page, total }: SlideProps) {
  const L = data.lang;
  const T = TEXT[L];
  const plan = data.renewal.plan;
  const to = data.company.contract.to;
  const applyBy = input.schedule.applyBy || plan?.applyBy || '';
  const steps: [string, ReactNode][] = [];
  if (plan) steps.push([T.steps.propose, T.from(dYmd(L, plan.proposalFrom))]);
  if (input.schedule.feedbackBy) steps.push([T.steps.feedback, T.by(dYmd(L, input.schedule.feedbackBy))]);
  if (applyBy) steps.push([T.steps.apply, T.by(dYmd(L, applyBy))]);
  if (to) steps.push([T.steps.end, dYmd(L, to)]);
  if (plan) steps.push([T.steps.start, dYmd(L, plan.nextFrom)]);
  const gold = steps.findIndex(([what]) => what === T.steps.apply);
  return (
    <SlideFrame page={page} total={total} sectionLabel={SECTIONS[L].contract} kicker={T.kicker} title={plan && to ? T.lead(dYmd(L, to), dYmd(L, plan.nextFrom)) : T.leadOpen} sample={false}>
      <div className="cd-schedule rs-fill">
        {steps.length > 0 && <Steps steps={steps} gold={gold} testId="renewal-steps" />}
        {input.schedule.note && (
          <div className="rs-comment" data-testid="schedule-note">
            {T.note}: {input.schedule.note}
          </div>
        )}
      </div>
    </SlideFrame>
  );
}
