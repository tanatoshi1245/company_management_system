import type { CsDeckLang } from '../../../../../../shared/csDeck/schema';

/** 「注力求人へのサポートのご案内」の文言（定型。直すときはここだけ）。CS が実際に出している資料の「注力求人へのサポート（無料オプション）」と同じ内容 */
export const TEXT: Record<CsDeckLang, { kicker: string; lead: string; free: string; items: [string, string][] }> = {
  ja: {
    kicker: '注力求人へのサポートのご案内',
    lead: '急募の求人や、応募が少なくお困りの求人がありましたら、ご連絡ください。',
    free: '無料',
    items: [
      ['求人の SNS 投稿', 'Facebook・LinkedIn・X で、求人をご紹介します'],
      ['求人内容の確認', '書き方や条件について、アドバイスします'],
      ['スカウトの対象条件の設定', 'スカウトを送る候補者の条件を、一緒に決めます'],
      ['スカウト文面のテンプレート作成', 'スカウトメールの文面を作成します'],
    ],
  },
  en: {
    kicker: 'Support for priority jobs',
    lead: 'If you have urgent openings or jobs that are short of applications, please let us know.',
    free: 'Free',
    items: [
      ['Social media posts', 'We introduce your jobs on Facebook, LinkedIn and X'],
      ['Job content review', 'We advise on wording and requirements'],
      ['Scout targeting', 'We help decide which candidates to scout'],
      ['Scout message templates', 'We draft your scout messages'],
    ],
  },
};
