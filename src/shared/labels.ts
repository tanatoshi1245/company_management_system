/** 画面の日本語ラベルと並び順（マートの値 → 表示）。値そのものはマート README を参照 */

/** 属性の円グラフの識別色（dataviz スキルの参照パレット 8 色。validate_palette.js で検証済み: charts/README.md）。9 番目以降は「その他」にまとめる */
export const PIE_COLORS = ['#2a78d6', '#eb6834', '#1baf7a', '#eda100', '#e87ba4', '#008300', '#6250d6', '#e34948'] as const;
export const PIE_OTHER_COLOR = '#B8B4AB';

/**
 * 契約体系（KPI タイルの内訳と企業名の黄色ハイライト）。2026-11-30〜 企業種別マスター（働くDB の契約から判定した
 * company_effect_summary_daily_contract）の contract_type_unified が元: 広告掲載型 = ad / 採用成功報酬型 = success / 社内 = internal / 不明 = unknown
 */
export type ContractKind = 'ad' | 'success' | 'internal' | 'unknown';
export const CONTRACT_KINDS = ['ad', 'success', 'internal', 'unknown'] as const;
export const CONTRACT_KIND_LABEL: Record<ContractKind, string> = { ad: '広告掲載', success: '成功報酬', internal: '社内', unknown: '不明' };

/**
 * 契約プラン（契約体系のフィルタの選択肢）。マスターの contract_plan_unified が元:
 * 広告掲載型 = ad / 成果報酬（導入金あり）= success_fee / 成果報酬（導入金なし）= success_nofee / 社内 = internal / 不明 = unknown。
 * success = 採用成功報酬型だが導入金の有無が分からない（マスター・働くDB の契約に無く、プロファイルの契約種別だけある企業）
 */
export const CONTRACT_PLANS = ['ad', 'success_fee', 'success_nofee', 'success', 'internal', 'unknown'] as const;
export type ContractPlan = (typeof CONTRACT_PLANS)[number];
export const CONTRACT_PLAN_LABEL: Record<ContractPlan, string> = { ad: '広告掲載', success_fee: '成功報酬（導入金あり）', success_nofee: '成功報酬（導入金なし）', success: '成功報酬（導入金不明）', internal: '社内', unknown: '不明' };
/** 0 件なら選択肢に出さないプラン（稀なもの） */
export const RARE_CONTRACT_PLANS: ReadonlySet<string> = new Set(['success', 'internal', 'unknown']);
export function contractKindOfPlan(p: ContractPlan): ContractKind {
  return p === 'ad' ? 'ad' : p === 'internal' ? 'internal' : p === 'unknown' ? 'unknown' : 'success';
}
/** 契約体系の出所（cms_company_master.contract_source） */
export const CONTRACT_SOURCE_LABEL: Record<string, string> = {
  master: '企業種別マスター（働くDB の契約。今の契約期間の最新の掲載日）',
  htdb_contract: '働くDB の契約（今日が契約期間内）',
  master_past: '企業種別マスター（今の契約期間より前の最新の掲載日）',
  da_name: '企業名が DaijobAGENT（契約なしの DA 扱い）',
  company_profiles: 'Daijob 企業プロファイル（マスター・働くDB の契約に無い企業）',
  none: '未設定',
};

/** NW = Network 契約（直接 で DaijobAgent を含まず、求人枠 0・掲載 0・スカウト枠 0・当月送信 0。マートで判定） */
export const COMPANY_TYPES = ['DA', 'RPO', 'NW', '直接', '紹介', '派遣', '不明'] as const;
export type CompanyType = (typeof COMPANY_TYPES)[number];
export const COMPANY_TYPE_SHORT: Record<string, string> = { DA: 'DA', RPO: 'RPO', NW: 'NW', 直接: '直接', 紹介: '紹介', 派遣: '派遣', '紹介（派遣含む）': '紹介', 不明: '不明' };

/** 担当の表示名（苗字だけ）。「田辺 真美」→「田辺」、「JUNG KYOUNGJOON」→「JUNG」。空白が無ければそのまま */
export function surname(name: string | null | undefined): string | null {
  if (!name) return null;
  const t = name.trim().split(/[\s\u3000]+/)[0];
  return t || null;
}

export const CONTRACT_STATES = ['active', 'ending_30d', 'upcoming', 'ended_recent', 'ended'] as const;
export type ContractState = (typeof CONTRACT_STATES)[number];
export const CONTRACT_STATE_LABEL: Record<ContractState, string> = { active: '契約中', ending_30d: '終了間近', upcoming: '開始前', ended_recent: '直近終了', ended: '終了' };

/** 選考ステータス（応募・スカウト共通。値は member_applications.status / scouts.application_status） */
export const STATUS_KEYS = ['st01_no_response', 'st02_contact_planned', 'st03_pass_planned', 'st04_contacted', 'st05_rejected', 'st06_interview_adjusting', 'st07_interview_1st', 'st08_interview_2nd', 'st09_interview_3rd', 'st10_interview_final', 'st11_hired', 'st12_declined'] as const;
export type StatusKey = (typeof STATUS_KEYS)[number];
export const STATUS_VALUES: Record<StatusKey, string> = {
  st01_no_response: '1.未対応',
  st02_contact_planned: '2.連絡予定',
  st03_pass_planned: '3.見送り予定',
  st04_contacted: '4.連絡済み',
  st05_rejected: '5.不採用',
  st06_interview_adjusting: '6.面接調整中',
  st07_interview_1st: '7.1stインタビュー',
  st08_interview_2nd: '8.2ndインタビュー',
  st09_interview_3rd: '9.3rdインタビュー',
  st10_interview_final: '10.Finalインタビュー',
  st11_hired: '11.採用',
  st12_declined: '12.辞退',
};
export const STATUS_SHORT: Record<string, string> = {
  '1.未対応': '未対応',
  '2.連絡予定': '連絡予定',
  '3.見送り予定': '見送り予定',
  '4.連絡済み': '連絡済み',
  '5.不採用': '不採用',
  '6.面接調整中': '面接調整中',
  '7.1stインタビュー': '1次面接',
  '8.2ndインタビュー': '2次面接',
  '9.3rdインタビュー': '3次面接',
  '10.Finalインタビュー': '最終面接',
  '11.採用': '採用',
  '12.辞退': '辞退',
  '(未設定)': '未設定',
};
/** コホート表の列順（未設定は最後） */
export const STATUS_ORDER: string[] = [...STATUS_KEYS.map((k) => STATUS_VALUES[k]), '(未設定)'];
/** 「選考中」= 面接調整中〜最終面接 */
export const IN_SELECTION_KEYS: StatusKey[] = ['st06_interview_adjusting', 'st07_interview_1st', 'st08_interview_2nd', 'st09_interview_3rd', 'st10_interview_final'];
/** 企業ページ「選考状況」のカード（面接調整中 → 採用。辞退・見送り・不採用は出さない） */
export const SELECTION_CARD_KEYS: StatusKey[] = [...IN_SELECTION_KEYS, 'st11_hired'];
export const SELECTION_CARD_LABEL: Record<string, string> = { st06_interview_adjusting: '面接調整中', st07_interview_1st: '1st インタビュー', st08_interview_2nd: '2nd インタビュー', st09_interview_3rd: '3rd インタビュー', st10_interview_final: 'Final インタビュー', st11_hired: '採用' };

/** スカウト未利用の理由（登録ページのプルダウン。番号の大きい順に並べる。文言はシート取込 scout_unused_companies_monthly と同じ） */
export const SCOUT_UNUSED_REASONS = [
  '8. どうしても連絡つかず不明',
  '7. その他の理由',
  '6. 既に採用でき、案件クローズ',
  '5. 応募で十分間に合うのでスカウト不要',
  '4. サイトの機能が分かりづらく使い勝手が悪い等、技術的な問題で未利用',
  '3. 前月以前スカウト利用中で、今月送れる対象がいない',
  '2. そもそもスカウト対象が1人もいなく、1通も送れない',
  '1. 企業担当者の作業時間取れず未利用',
] as const;
export type ScoutUnusedReason = (typeof SCOUT_UNUSED_REASONS)[number];

/** 企業ページ「誰にスカウトを送っているか」のタブ（マートには last_occupation_group / target_flag / member_category もあるが画面には出さない） */
export const ATTRIBUTE_TYPES = ['japanese_level', 'english_level', 'residence_prefecture', 'experienced_occupation', 'desired_occupation', 'current_income_range', 'desired_income_range', 'age_group'] as const;
/** 値の先頭の番号（1. なし 〜 6. ネイティヴ）で降順に並べる属性 */
export const LEVEL_ATTRIBUTES: ReadonlySet<string> = new Set(['japanese_level', 'english_level']);
export type AttributeType = (typeof ATTRIBUTE_TYPES)[number];
export const ATTRIBUTE_LABEL: Record<AttributeType, string> = {
  japanese_level: '日本語レベル',
  english_level: '英語レベル',
  residence_prefecture: '現住所',
  experienced_occupation: '経験職種',
  desired_occupation: '希望職種',
  current_income_range: '現年収',
  desired_income_range: '希望年収',
  age_group: '年代',
};

/** 企業ページ「掲載した求人の条件」のタブ（cms_company_job_monthly の job_* 列。職種は大分類） */
export const JOB_CONDITION_TYPES = ['japanese', 'english', 'location', 'occupation', 'salary'] as const;
export type JobConditionType = (typeof JOB_CONDITION_TYPES)[number];
export const JOB_CONDITION_LABEL: Record<JobConditionType, string> = { japanese: '日本語レベル', english: '英語レベル', location: '勤務地', occupation: '職種', salary: '年収幅' };
/** 語学レベルの段階（求人の条件。高い順に並べる） */
export const JOB_LEVEL_ORDER = ['ネイティヴ', '流暢', 'ビジネス会話', '日常会話', '最低限のコミュニケーション', 'なし', '未設定'] as const;
/** ホットジョブ履歴（active_jobs_hotjob_history）の記録開始日。これより前からの設定は開始日が分からない */
export const HOTJOB_RECORD_START = '2026-11-11';
/** 年収帯（求人の最低年収、日本円）。この順に並べる */
export const SALARY_BANDS = ['〜400万円', '400〜600万円', '600〜800万円', '800〜1000万円', '1000万円〜', '応相談', '円以外', '未設定'] as const;

export const OWNER_SOURCE_LABEL: Record<string, string> = {
  override: '画面で上書き',
  sf_account_owner: 'Salesforce 取引先の所有者',
  sf_contract_owner: 'Salesforce 契約の所有者',
  sales_staff: '企業管理ツールの担当（active_companies）',
  none: '未設定',
};

export const INDUSTRY_SOURCE_LABEL: Record<string, string> = { company_profiles: 'Daijob 企業プロファイル', sf_accounts: 'Salesforce 取引先', none: '未設定' };
/** スカウト未利用の理由の短い表示名（ダッシュボードの凡例。番号は理由の先頭の番号） */
export const SCOUT_UNUSED_REASON_SHORT: Record<string, string> = {
  '1': '1. 作業時間が取れない',
  '2': '2. スカウト対象がいない',
  '3': '3. 今月送れる対象がいない',
  '4': '4. 技術的な問題',
  '5': '5. 応募で十分',
  '6': '6. 採用済み・案件クローズ',
  '7': '7. その他の理由',
  '8': '8. 連絡つかず不明',
};
/** 理由の番号（"3. 前月以前…" → "3"）。番号が無ければ null */
export function reasonNo(reason: string | null | undefined): string | null {
  const m = /^\s*(\d+)\./.exec(reason ?? '');
  return m ? m[1] : null;
}

export const PLAN_SOURCE_LABEL: Record<string, string> = { sf_contract: 'SF 契約', sf_opportunity: 'SF 成立商談', daijob: 'Daijob の契約（種別・掲載サイト・契約種別）', company_profiles: 'Daijob 契約種別', none: '未設定' };

/** マートの contract_plan_unified（日本語の値）→ 契約プランのキー。値が無い / 知らない値は unknown */
export function contractPlanKey(planUnified: string | null | undefined): ContractPlan {
  switch ((planUnified ?? '').trim()) {
    case '広告掲載型':
      return 'ad';
    case '成果報酬（導入金あり）':
      return 'success_fee';
    case '成果報酬（導入金なし）':
      return 'success_nofee';
    case '社内':
      return 'internal';
    default:
      return 'unknown';
  }
}
