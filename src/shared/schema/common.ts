import { z } from 'zod';
import { isYmd } from '../calendar/periods';

/**
 * 応答のデータ版数。Worker の Cache API のキーに入れ、データの形や判定ルールを変えたデプロイで旧版の応答が返らないようにする。
 * 応答の形・指標の式・ヒートマップの閾値を変えたら必ず +1 する。
 *   1: 初版（M0）
 *   2: 企業種別に 派遣 を追加（紹介（派遣含む）→ 紹介 / 派遣）、ボードの列を実数表示に変更（2026-10-23）
 *   3: companies.publishing_sites に WAWW を含む企業をマートから除外（2026-10-23）
 *   22: CT ログインから社内メンバー（company_users.email が @daijob.com）のログインを除外。対象は直接・紹介・派遣の企業のみ（DA / RPO は数える。最終ログイン・ログイン日数が変わる。2026-10-31）
 *   25: AI 機能（docs/AI機能.md）。/api/meta に stage、/api/health に ai（設定の有無）を追加（2026-11-25）
 *   26（staging だけ。AI 機能の 25 と重ならないように）: 企業種別・契約体系を企業種別マスター（働くDB の契約）基準に（company.type の値が変わる企業あり、contractKind に internal、contractPlan / contractSrc / contractSrcDate / service を追加）、
 *       求人の行に updatedOn / live、週別 / 日別（/series、属性・求人 API の日付指定）、スカウト未利用の集計（/scout-unused/stats）（2026-11-30）
 *   27: /api/meta に csDeck（月次レポートを出しているか）、/api/health に build（出ている版）を追加。月次レポートの入力の保存（/api/companies/:id/cs-deck/:month）（2026-12-02）
 *   28: 月次レポートの入力の保存を、場面ごとに（/api/companies/:id/cs-deck/:month/:scene。応答に scene）。入力の形を v2 に（2026-12-16）
 *   29: 企業ごとの NotebookLM のノートブックへのリンク（/api/companies/:id/notebook）を追加（2026-12-23）
 *   30: NotebookLM のリンクを、見られる人だけに（/api/me に notebook、/api/health に notebook）。応答に defaultUrl（共通のノートブック）（2026-12-24）
 */
export const DATA_VERSION = 30;

export const MonthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'YYYY-MM で指定してください');
export const YmdSchema = z.string().refine((s) => isYmd(s), 'YYYY-MM-DD で指定してください');
/** 企業 ID（companies.id）。数字だけ・12 桁まで。文字列のまま扱い、SQL には INT64 パラメータで渡す */
export const CompanyIdSchema = z.string().regex(/^\d{1,12}$/);

export const AuthModeSchema = z.enum(['google', 'mock', 'none']);
export type AuthMode = z.infer<typeof AuthModeSchema>;

export interface ErrorBody {
  error: string;
  code: string;
  details?: { path: string; message: string }[];
  /** 401 のとき: ログイン画面 */
  login?: string;
}
