import { byLang, getLang } from './lang';
import { trv } from './values';
import {
  ATTRIBUTE_LABEL,
  COMPANY_TYPE_SHORT,
  CONTRACT_KIND_LABEL,
  CONTRACT_PLAN_LABEL,
  CONTRACT_SOURCE_LABEL,
  CONTRACT_STATE_LABEL,
  INDUSTRY_SOURCE_LABEL,
  JOB_CONDITION_LABEL,
  OWNER_SOURCE_LABEL,
  PLAN_SOURCE_LABEL,
  SCOUT_UNUSED_REASON_SHORT,
  SELECTION_CARD_LABEL,
  STATUS_SHORT,
  reasonNo,
  type AttributeType,
  type ContractKind,
  type ContractPlan,
  type ContractState,
  type JobConditionType,
} from '../labels';

/**
 * `src/shared/labels.ts` の対応表（キー → 日本語の表示名）の、表示言語に従う版。
 * 画面ではこちらの関数を使う（`CONTRACT_PLAN_LABEL[p]` ではなく `contractPlanLabel(p)`）。日本語のときは labels.ts の値がそのまま返る。
 */
const pick = (ja: Record<string, string>, en: Record<string, string>, key: string): string => (getLang() === 'en' ? (en[key] ?? ja[key] ?? key) : (ja[key] ?? key));

const CONTRACT_KIND_EN: Record<ContractKind, string> = { ad: 'Ad posting', success: 'Success fee', internal: 'Internal', unknown: 'Unknown' };
export const contractKindLabel = (k: ContractKind): string => pick(CONTRACT_KIND_LABEL, CONTRACT_KIND_EN, k);

const CONTRACT_PLAN_EN: Record<ContractPlan, string> = { ad: 'Ad posting', success_fee: 'Success fee (with setup fee)', success_nofee: 'Success fee (no setup fee)', success: 'Success fee (setup fee unknown)', internal: 'Internal', unknown: 'Unknown' };
export const contractPlanLabel = (p: ContractPlan | string): string => pick(CONTRACT_PLAN_LABEL, CONTRACT_PLAN_EN, p);

const CONTRACT_SOURCE_EN: Record<string, string> = {
  master: 'Company-type master (Hataraku DB contracts; latest posting day in the current contract period)',
  htdb_contract: 'Hataraku DB contract (today is within the contract period)',
  master_past: 'Company-type master (latest posting day before the current contract period)',
  da_name: 'Company name contains DaijobAGENT (treated as DA without a contract)',
  company_profiles: 'Daijob company profile (not in the master or Hataraku DB contracts)',
  none: 'Not set',
};
export const contractSourceLabel = (s: string): string => pick(CONTRACT_SOURCE_LABEL, CONTRACT_SOURCE_EN, s);

/** 企業種別・アカウント種別（DA / RPO / NW / 直接 / 紹介 / 派遣 / 不明） */
export const companyTypeLabel = (t: string): string => (getLang() === 'en' ? trv(COMPANY_TYPE_SHORT[t] ?? t) : (COMPANY_TYPE_SHORT[t] ?? t));

const CONTRACT_STATE_EN: Record<ContractState, string> = { active: 'Active', ending_30d: 'Ending soon', upcoming: 'Not started', ended_recent: 'Recently ended', ended: 'Ended' };
export const contractStateLabel = (s: string): string => pick(CONTRACT_STATE_LABEL, CONTRACT_STATE_EN, s);

const STATUS_SHORT_EN: Record<string, string> = {
  '1.未対応': 'Not handled',
  '2.連絡予定': 'To contact',
  '3.見送り予定': 'To decline',
  '4.連絡済み': 'Contacted',
  '5.不採用': 'Rejected',
  '6.面接調整中': 'Scheduling',
  '7.1stインタビュー': '1st interview',
  '8.2ndインタビュー': '2nd interview',
  '9.3rdインタビュー': '3rd interview',
  '10.Finalインタビュー': 'Final interview',
  '11.採用': 'Hired',
  '12.辞退': 'Withdrew',
  '(未設定)': 'Not set',
};
/** 選考ステータスの短い表示名（値は member_applications.status） */
export const statusShortLabel = (status: string): string => pick(STATUS_SHORT, STATUS_SHORT_EN, status);

const SELECTION_CARD_EN: Record<string, string> = { st06_interview_adjusting: 'Scheduling interview', st07_interview_1st: '1st interview', st08_interview_2nd: '2nd interview', st09_interview_3rd: '3rd interview', st10_interview_final: 'Final interview', st11_hired: 'Hired' };
export const selectionCardLabel = (key: string): string => pick(SELECTION_CARD_LABEL, SELECTION_CARD_EN, key);

const ATTRIBUTE_EN: Record<AttributeType, string> = { japanese_level: 'Japanese level', english_level: 'English level', residence_prefecture: 'Residence', experienced_occupation: 'Experience', desired_occupation: 'Desired job', current_income_range: 'Current income', desired_income_range: 'Desired income', age_group: 'Age' };
export const attributeLabel = (t: AttributeType): string => pick(ATTRIBUTE_LABEL, ATTRIBUTE_EN, t);

const JOB_CONDITION_EN: Record<JobConditionType, string> = { japanese: 'Japanese level', english: 'English level', location: 'Location', occupation: 'Job category', salary: 'Salary band' };
export const jobConditionLabel = (t: JobConditionType): string => pick(JOB_CONDITION_LABEL, JOB_CONDITION_EN, t);

const OWNER_SOURCE_EN: Record<string, string> = { override: 'Overridden in this app', sf_account_owner: 'Salesforce account owner', sf_contract_owner: 'Salesforce contract owner', sales_staff: 'Owner in the company admin tool (active_companies)', none: 'Not set' };
export const ownerSourceLabel = (s: string): string => pick(OWNER_SOURCE_LABEL, OWNER_SOURCE_EN, s);

const INDUSTRY_SOURCE_EN: Record<string, string> = { company_profiles: 'Daijob company profile', sf_accounts: 'Salesforce account', none: 'Not set' };
export const industrySourceLabel = (s: string): string => pick(INDUSTRY_SOURCE_LABEL, INDUSTRY_SOURCE_EN, s);

const PLAN_SOURCE_EN: Record<string, string> = { sf_contract: 'Salesforce contract', sf_opportunity: 'Salesforce won opportunity', daijob: 'Daijob contract (type, sites, contract type)', company_profiles: 'Daijob contract type', none: 'Not set' };
export const planSourceLabel = (s: string): string => pick(PLAN_SOURCE_LABEL, PLAN_SOURCE_EN, s);

const REASON_SHORT_EN: Record<string, string> = {
  '1': '1. No time on the company side',
  '2': '2. No scout targets at all',
  '3': '3. No one left to send to this month',
  '4': '4. Technical issues',
  '5': '5. Applications are enough',
  '6': '6. Position filled / closed',
  '7': '7. Other reasons',
  '8': "8. Unknown (couldn't reach)",
};
/** スカウト未利用の理由の短い表示名（凡例・軸）。番号の無い値はそのまま、null は「未記入」 */
export function reasonShortLabel(reason: string | null): string {
  if (reason === null) return byLang('未記入', 'Not entered');
  const no = reasonNo(reason);
  return no ? pick(SCOUT_UNUSED_REASON_SHORT, REASON_SHORT_EN, no) : trv(reason);
}
/** スカウト未利用の理由の全文（プルダウン・表） */
export const reasonLabel = (reason: string): string => trv(reason);
