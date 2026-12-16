import type { CsDeckLang } from '../../../../../../shared/csDeck/schema';

/**
 * 「採用成功とご更新料」（成果報酬・更新）の文言（直すときはここだけ）。
 * 採用成功の有無は CS が入れる（CS の実際の資料では、内定承諾日で数える。マートのステータス「採用」の件数は参考として出す）。
 */
export const TEXT: Record<CsDeckLang, { kicker: string; lead: Record<'yes' | 'no' | '', string>; current: string; next: string; hired: string; hiredValue: Record<'yes' | 'no' | '', string>; system: (n: string) => string; fee: string; feeUnset: string; note: string; basis: string }> = {
  ja: {
    kicker: '採用成功とご更新料',
    lead: { yes: 'このご契約期間に採用成功がありましたので、次回のご更新料は次のとおりです。', no: 'このご契約期間は採用成功に至らなかったため、次回のご更新料は次のとおりです。', '': '次回のご更新料は、このご契約期間の採用成功の有無で決まります。' },
    current: '現在のご契約',
    next: 'ご更新後',
    hired: '期間内の採用成功',
    hiredValue: { yes: 'あり', no: 'なし', '': '（確認中）' },
    system: (n) => `システム上の「採用」のステータス: ${n} 件`,
    fee: '次回のご更新料',
    feeUnset: '（確認中）',
    note: '補足',
    basis: '採用成功は、内定承諾日で数える',
  },
  en: {
    kicker: 'Hires and renewal fee',
    lead: { yes: 'As you made a hire during this contract period, the next renewal fee is as follows.', no: 'As no hire was made during this contract period, the next renewal fee is as follows.', '': 'The next renewal fee depends on whether a hire was made during this contract period.' },
    current: 'Current contract',
    next: 'After renewal',
    hired: 'Hire during the period',
    hiredValue: { yes: 'Yes', no: 'No', '': '(To be confirmed)' },
    system: (n) => `Records with the "hired" status in the system: ${n}`,
    fee: 'Next renewal fee',
    feeUnset: '(To be confirmed)',
    note: 'Note',
    basis: 'A hire is counted by the date the offer was accepted',
  },
};
