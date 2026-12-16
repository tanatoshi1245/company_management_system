import type { CsDeckInput, CsDeckLang, CsDeckTemplateId } from '../../../../shared/csDeck/schema';
import type { DeckData } from '../csDeckModel';

/** テンプレート（1 枚のスライド）が受け取るもの。input は保存できる形にそろえた後のもの（空の行は無い）。言語は data.lang */
export interface SlideProps {
  data: DeckData;
  input: CsDeckInput;
  /** 1 始まりのページ番号 */
  page: number;
  total: number;
  /** 資料に入っているスライド（アジェンダが使う） */
  shown?: CsDeckTemplateId[];
}

/** 左上に出す章の名前（表紙は出さない） */
export const SECTIONS: Record<CsDeckLang, { review: string; plan: string; guide: string; contract: string }> = {
  ja: { review: 'ご利用状況の振り返り', plan: '今後に向けて', guide: 'ご案内', contract: 'ご契約について' },
  en: { review: 'Usage review', plan: 'Next steps', guide: 'Information', contract: 'Your contract' },
};

/** 出典・注記でよく使う文 */
export const COMMON: Record<CsDeckLang, { source: (d: string) => string; partial: (m: string, d: string) => string; from: (m: string) => string; exTax: string; none: string }> = {
  ja: { source: (d) => `Daijob.com の利用実績（${d} 時点）`, partial: (m, d) => `${m}は ${d} までの値`, from: (m) => `${m}以降の実績`, exTax: '金額は税抜', none: '–' },
  en: { source: (d) => `Daijob.com usage data (as of ${d})`, partial: (m, d) => `${m} is through ${d}`, from: (m) => `Results from ${m} onward`, exTax: 'Prices exclude tax', none: '–' },
};
