import { SELECTION_CARD_KEYS } from '../../../../shared/labels';
import { selectionCardLabel } from '../../../../shared/i18n/labels';
import { tc } from '../../../i18n/common';
import { tp } from '../locale.panels';
import { SummaryPanel } from './SummaryPanel';

/**
 * 選考状況: 期間中に応募 / 興味あり返信した人の、今の選考ステータス別の人数（面接調整中 → 採用の 6 枚）。
 * データは現在のステータスだけ（履歴なし）なので通過人数のファネルではない。求人選択時は応募側だけ
 */
export function SelectionPanel({ selection, lead, jobLabel }: { selection: Record<string, number>; lead: string; jobLabel?: string | null }) {
  const t0 = tp().selection;
  const unit = tc().unit.people;
  return (
    <SummaryPanel
      title={t0.title}
      help={t0.help(Boolean(jobLabel))}
      lead={jobLabel ? t0.leadJob(lead, jobLabel) : lead}
      testId="summary-selection"
      cols="six"
      stats={SELECTION_CARD_KEYS.map((k) => ({ key: k, label: selectionCardLabel(k), value: selection[k] ?? 0, unit }))}
    />
  );
}
