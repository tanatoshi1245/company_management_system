import type { CsDeckKind, CsDeckLang, CsDeckScene } from '../../../../../../shared/csDeck/schema';

/** 「閲覧者・応募者の属性」の文言（直すときはここだけ）。切り口の並びは csDeckModel.ts の AUDIENCE_TYPES */
export const TEXT: Record<CsDeckLang, { kicker: Record<CsDeckKind, string>; lead: Record<CsDeckKind, string>; viewers: string; applicants: string; notes: string; range: Record<CsDeckScene, (a: string, b: string) => string>; note: string }> = {
  ja: {
    kicker: { prepaid: '閲覧者・応募者の属性', success: '応募者の属性' },
    lead: { prepaid: '求人をご覧になった方と、ご応募いただいた方の属性です。', success: 'ご応募いただいた方の属性です。' },
    viewers: '閲覧者',
    applicants: '応募者',
    notes: '注目点',
    range: { regular: (_a, b) => `${b}の閲覧・応募`, renewal: (a, b) => `${a}〜${b}の閲覧・応募` },
    note: '各項目の上位 3 つ。割合は、未入力の方を含めた全体に対するもの（閲覧は閲覧の件数、応募は応募の件数で数える）',
  },
  en: {
    kicker: { prepaid: 'Viewer and applicant profiles', success: 'Applicant profiles' },
    lead: { prepaid: 'Profiles of the people who viewed your jobs and of those who applied.', success: 'Profiles of the people who applied.' },
    viewers: 'Viewers',
    applicants: 'Applicants',
    notes: 'Highlights',
    range: { regular: (_a, b) => `Views and applications in ${b}`, renewal: (a, b) => `Views and applications, ${a} – ${b}` },
    note: 'Top 3 values per item. Shares are of all records including those with no value (views counted by view, applications by application)',
  },
};
