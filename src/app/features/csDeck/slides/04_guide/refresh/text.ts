import type { CsDeckLang } from '../../../../../../shared/csDeck/schema';

/**
 * 「求人リフレッシュのご案内」の文言（定型。直すときはここだけ）。
 * 手順と注意点は、CS が実際に出している資料の「求人リフレッシュ方法（リマインド）」と同じ内容（2026-12 時点の管理画面の操作）。管理画面が変わったら直す。
 */
export const TEXT: Record<CsDeckLang, { kicker: string; lead: string; how: string; steps: [string, string][]; cautions: string; notes: string[] }> = {
  ja: {
    kicker: '求人リフレッシュのご案内',
    lead: '掲載から 2 週間以上たった求人は、リフレッシュをお願いします。',
    how: '手順',
    steps: [
      ['求人を選ぶ', '求人一覧から、対象の求人（応募を受け付けているもの）の右側のボックスをクリックします（複数選択もできます）'],
      ['ステータスを選ぶ', 'そのまま、いちばん下にあるステータスで「掲載中」を選ぶと完了です'],
    ],
    cautions: 'ご注意',
    notes: ['掲載開始日から 2 週間以上たっていない求人は、リフレッシュの効果がありません', 'リフレッシュすると、もとの掲載開始日が分からなくなります。企業コードなどの非公開の欄に、あらかじめ控えてください'],
  },
  en: {
    kicker: 'How to refresh job postings',
    lead: 'Please refresh jobs that have been posted for two weeks or more.',
    how: 'Steps',
    steps: [
      ['Select the jobs', 'In the job list, tick the box on the right of each job to refresh (jobs that are accepting applications; you can select several)'],
      ['Choose the status', 'Then choose "Published" in the status menu at the bottom of the list, and you are done'],
    ],
    cautions: 'Please note',
    notes: ['Refreshing has no effect on a job posted less than two weeks ago', 'After a refresh the original posting date is no longer shown. Please note it beforehand in a private field such as the company code'],
  },
};
