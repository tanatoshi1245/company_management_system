import type { CsDeckInput } from '../../../../shared/csDeck/schema';
import type { DeckData } from '../csDeckModel';

/** テンプレート（1 枚のスライド）が受け取るもの。input は保存できる形にそろえた後のもの（空の行は無い） */
export interface SlideProps {
  data: DeckData;
  input: CsDeckInput;
  /** 1 始まりのページ番号 */
  page: number;
  total: number;
}

/** 左上に出す章の名前（表紙は出さない） */
export const SECTIONS = { review: '今月の振り返り', plan: '来月に向けて', contract: 'ご契約について' } as const;
