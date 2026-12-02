import type { ComponentType } from 'react';
import type { CsDeckTemplateId } from '../../../../shared/csDeck/schema';
import type { SlideProps } from './types';
import { Slide as Cover } from './01_cover/cover/Slide';
import { Slide as Kpi } from './02_review/kpi/Slide';
import { Slide as Trend } from './02_review/trend/Slide';
import { Slide as Selection } from './02_review/selection/Slide';
import { Slide as Points } from './02_review/points/Slide';
import { Slide as Strategy } from './03_plan/strategy/Slide';
import { Slide as Contract } from './03_plan/contract/Slide';

/**
 * テンプレートの一覧（ID → 名前と部品）。並びは src/shared/csDeck/schema.ts の CS_DECK_TEMPLATES。
 * テンプレートを足すときは: フォルダを作る（Slide.tsx・text.ts・README.md）→ schema.ts の CS_DECK_TEMPLATES → ここ →
 * csDeckModel.ts の planSlides（出す条件）→ slides/README.md の一覧 → tests/app/csDeck.test.tsx。
 */
export const TEMPLATES: Record<CsDeckTemplateId, { name: string; Slide: ComponentType<SlideProps> }> = {
  cover: { name: '表紙', Slide: Cover },
  'review.kpi': { name: '今月の実績', Slide: Kpi },
  'review.trend': { name: '直近の推移', Slide: Trend },
  'review.selection': { name: '現時点の選考状況', Slide: Selection },
  'review.points': { name: '良かった点と改善できる点', Slide: Points },
  'plan.strategy': { name: '来月の戦略', Slide: Strategy },
  'plan.contract': { name: 'ご契約内容のご提案', Slide: Contract },
};
