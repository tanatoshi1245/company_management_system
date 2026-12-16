import type { CsDeckLang } from '../../../../../../shared/csDeck/schema';

/** 「現在のご契約条件」（成果報酬・更新）の文言（直すときはここだけ）。料率・下限額・お支払い・更新時の料金は、CS が入れる（マートに無い） */
export const TEXT: Record<CsDeckLang, { kicker: string; lead: (to: string) => string; leadOpen: string; basics: string; fees: string; rows: { rate: string; minFee: string; payment: string; renewalFee: string } }> = {
  ja: {
    kicker: '現在のご契約条件',
    lead: (to) => `現在のご契約（成果報酬プラン）は、${to} までです。`,
    leadOpen: '現在のご契約（成果報酬プラン）の条件は、次のとおりです。',
    basics: 'ご利用内容',
    fees: '料金の条件',
    rows: { rate: '成功報酬の料率', minFee: '下限額', payment: 'お支払い', renewalFee: '次回ご更新時の料金' },
  },
  en: {
    kicker: 'Current contract terms',
    lead: (to) => `Your current contract (success-fee plan) runs through ${to}.`,
    leadOpen: 'The terms of your current contract (success-fee plan) are as follows.',
    basics: 'What is included',
    fees: 'Fee terms',
    rows: { rate: 'Success fee rate', minFee: 'Minimum fee', payment: 'Payment', renewalFee: 'Fee at next renewal' },
  },
};
