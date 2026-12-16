import type { ComponentType } from 'react';
import type { CsDeckTemplateId } from '../../../../shared/csDeck/schema';
import type { SlideProps } from './types';
import { Slide as Cover } from './01_cover/cover/Slide';
import { Slide as Agenda } from './01_cover/agenda/Slide';
import { Slide as Selection } from './02_review/selection/Slide';
import { Slide as Kpi } from './02_review/kpi/Slide';
import { Slide as Monthly } from './02_review/monthly/Slide';
import { Slide as Trend } from './02_review/trend/Slide';
import { Slide as Scout } from './02_review/scout/Slide';
import { Slide as Audience } from './02_review/audience/Slide';
import { Slide as Jobs } from './02_review/jobs/Slide';
import { Slide as Options } from './02_review/options/Slide';
import { Slide as Points } from './02_review/points/Slide';
import { Slide as Rewrite } from './03_plan/rewrite/Slide';
import { Slide as Strategy } from './03_plan/strategy/Slide';
import { Slide as Contract } from './03_plan/contract/Slide';
import { Slide as Refresh } from './04_guide/refresh/Slide';
import { Slide as Support } from './04_guide/support/Slide';
import { Slide as Terms } from './05_renewal/terms/Slide';
import { Slide as Fee } from './05_renewal/fee/Slide';
import { Slide as Simulation } from './05_renewal/simulation/Slide';
import { Slide as Schedule } from './05_renewal/schedule/Slide';

/**
 * テンプレートの一覧（ID → 部品）。名前は src/shared/csDeck/presets.ts の TEMPLATE_NAME、型ごとの並びは同 DECK_PRESETS。
 * テンプレートを足すときは: フォルダを作る（Slide.tsx・text.ts・README.md）→ schema.ts の CS_DECK_TEMPLATES → presets.ts（名前・どの型に入れるか）→ ここ →
 * csDeckModel.ts の hasContent（出す条件）→ slides/README.md の一覧 → tests/app/csDeck.test.tsx。
 */
export const TEMPLATES: Record<CsDeckTemplateId, ComponentType<SlideProps>> = {
  cover: Cover,
  agenda: Agenda,
  'review.selection': Selection,
  'review.kpi': Kpi,
  'review.monthly': Monthly,
  'review.trend': Trend,
  'review.scout': Scout,
  'review.audience': Audience,
  'review.jobs': Jobs,
  'review.options': Options,
  'review.points': Points,
  'plan.rewrite': Rewrite,
  'plan.strategy': Strategy,
  'plan.contract': Contract,
  'guide.refresh': Refresh,
  'guide.support': Support,
  'renewal.terms': Terms,
  'renewal.fee': Fee,
  'renewal.simulation': Simulation,
  'renewal.schedule': Schedule,
};
