import type { MiddlewareHandler } from 'hono';
import type { Env } from '../env';
import type { AppEnv } from '../types';
import { AppError } from '../lib/errors';
import type { Identity } from '../auth/middleware';
import { emailDomain, parseAllowList } from '../auth/allowlist';
import { normalizeNotebookUrl } from '../../shared/schema/notebook';

/**
 * NotebookLM の連携（企業詳細・スカウトの実績タブの「NotebookLM 用のスカウト文面データ」と、その中の「NotebookLM で開く」）を見られる・使える人か（2026-12-24 ユーザー指示: 見られる人を絞る）。
 *   - Google ログインで確かめた本人で、メールアドレスが NOTEBOOK_ALLOWED_EMAILS に入っている人だけ
 *   - **未設定なら、誰にも出さない**（アプリの許可リストは「空なら全員」だが、こちらは逆。設定し忘れで全員に出ないように）
 *   - `@daijob.com` のようにドメインを書けば、そのドメインの全員に出せる（広げるときは、変数を書き換えるだけ）
 * 画面で隠すだけにせず、API（/api/companies/:id/notebook と /api/companies/:id/scout-text）もこの判定で 404 を返す（requireNotebook）。
 */
export function notebookAllowed(env: Pick<Env, 'NOTEBOOK_ALLOWED_EMAILS'>, identity: Pick<Identity, 'email' | 'verified'> | null): boolean {
  if (!identity?.verified) return false;
  const allow = parseAllowList(env.NOTEBOOK_ALLOWED_EMAILS);
  if (!allow.restricted) return false;
  const e = identity.email.trim().toLowerCase();
  return allow.emails.has(e) || allow.domains.has(emailDomain(e));
}

/**
 * 見られる人でなければ、入口ごと無いものとして返す（404）。NotebookLM のリンク（/notebook）と、NotebookLM 用のスカウト文面データ（/scout-text）の両方に掛ける
 * （2026-12-24 ユーザー指示: この機能を閲覧・実行できる人を絞る）
 */
export const requireNotebook: MiddlewareHandler<AppEnv> = async (c, next) => {
  if (!notebookAllowed(c.env, c.get('identity'))) throw new AppError('notFound', 404, 'not found');
  await next();
};

/** 何人（何件）に出す設定か。/api/health 用（値は出さない） */
export function notebookAllowCount(env: Pick<Env, 'NOTEBOOK_ALLOWED_EMAILS'>): number {
  const allow = parseAllowList(env.NOTEBOOK_ALLOWED_EMAILS);
  return allow.emails.size + allow.domains.size;
}

/** 共通のノートブックの URL（変数 NOTEBOOK_URL）。ノートブックの URL の形でなければ、無いものとして扱う */
export function defaultNotebookUrl(env: Pick<Env, 'NOTEBOOK_URL'>): string | null {
  const raw = (env.NOTEBOOK_URL ?? '').trim();
  return raw ? normalizeNotebookUrl(raw) : null;
}
