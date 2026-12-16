import { SlideFrame } from '../../_shared/SlideFrame';
import { PointList } from '../../_shared/parts';
import { SECTIONS, type SlideProps } from '../../types';
import { TEXT } from './text';

/** 現状と課題: 左 = 現状（数字の変化）、右 = 課題（下がったもの・使えていないもの・原因）。候補は数値から出し、CS が直す */
export function Slide({ data, input, page, total }: SlideProps) {
  const L = data.lang;
  const T = TEXT[L];
  const lead = input.facts.length && input.issues.length ? T.lead : input.facts.length ? T.leadFactsOnly : T.leadIssuesOnly;
  return (
    <SlideFrame page={page} total={total} sectionLabel={SECTIONS[L].review} kicker={T.kicker} title={lead} sample={data.sample}>
      <div className="cd-cols rs-fill">
        <PointList title={T.facts} tone="good" items={input.facts} none={T.none} />
        <PointList title={T.issues} tone="warn" items={input.issues} none={T.none} />
      </div>
    </SlideFrame>
  );
}
