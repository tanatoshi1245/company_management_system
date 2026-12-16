import type { CsDeckLang } from '../../../../../../shared/csDeck/schema';

/** 「月別の実績」の文言（直すときはここだけ）。行の並びは Slide.tsx の ROWS */
export const TEXT: Record<
  CsDeckLang,
  {
    kicker: string;
    lead: (months: number, pool: string, apps: string, replies: string) => string;
    total: string;
    average: string;
    rows: { jobs: string; views: string; apps: string; cvr: string; sent: string; replies: string; replyRate: string; pool: string; hires: string };
    contract: string;
    period: string;
    jobLimit: (n: string) => string;
    scoutMonth: (n: string) => string;
    scoutContract: (n: string) => string;
    poolNote: string;
    open: string;
  }
> = {
  ja: {
    kicker: '月別の実績',
    lead: (months, pool, apps, replies) => `この ${months} か月で、${pool} 名の母集団（応募 ${apps} 件・スカウト返信 ${replies} 件）を形成しました。`,
    total: '合計',
    average: '月平均',
    rows: { jobs: '求人掲載数', views: '閲覧数', apps: '応募数', cvr: '応募率', sent: 'スカウト送信数', replies: '興味あり返信数', replyRate: '返信率', pool: '母集団形成数', hires: '採用数' },
    contract: 'ご契約内容',
    period: '掲載期間',
    jobLimit: (n) => `求人掲載 ${n} 件`,
    scoutMonth: (n) => `スカウト ${n} 通 / 月`,
    scoutContract: (n) => `スカウト ${n} 通（契約期間）`,
    poolNote: '母集団形成数 = 応募数 + 興味あり返信数。応募率 = 応募数 ÷ 閲覧数、返信率 = 興味あり返信数 ÷ スカウト送信数。採用数は、システム上のステータスが「採用」の件数',
    open: '〜',
  },
  en: {
    kicker: 'Monthly results',
    lead: (months, pool, apps, replies) => `Over these ${months} month(s), you built a pool of ${pool} candidates (${apps} applications and ${replies} scout replies).`,
    total: 'Total',
    average: 'Monthly avg.',
    rows: { jobs: 'Jobs posted', views: 'Views', apps: 'Applications', cvr: 'Application rate', sent: 'Scouts sent', replies: '"Interested" replies', replyRate: 'Reply rate', pool: 'Candidate pool', hires: 'Hires' },
    contract: 'Your contract',
    period: 'Posting period',
    jobLimit: (n) => `${n} job postings`,
    scoutMonth: (n) => `${n} scouts / month`,
    scoutContract: (n) => `${n} scouts (contract period)`,
    poolNote: 'Candidate pool = applications + "interested" replies. Application rate = applications ÷ views; reply rate = "interested" replies ÷ scouts sent. Hires = records with the "hired" status in the system',
    open: '–',
  },
};
