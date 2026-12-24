import { z } from 'zod';

/**
 * 企業ごとの NotebookLM のノートブックへのリンク（企業詳細の「NotebookLM で開く」）。
 * 保存するのは URL だけ。NotebookLM 側の中身は読まない・サーバーから取りに行かない（別タブで開くだけ）。
 */
/** ノートブックの URL として受け付けるホスト名（Google の 2 つだけ。notebook.google.com は 2026-12-24 に追加） */
export const NOTEBOOK_HOSTS: readonly string[] = ['notebooklm.google.com', 'notebook.google.com'];
const NOTEBOOK_PATH = /^\/notebook\/[A-Za-z0-9_-]{1,100}$/;

/**
 * 貼り付けた URL を、保存する形（https://<ホスト名>/notebook/<ID>）にそろえる。ノートブックの URL でなければ null。
 * 画面にリンクとして出すので、ホスト名は NOTEBOOK_HOSTS だけに固定する（javascript: や別サイトの URL を登録させない）。
 * ?authuser= などの付け足し・# 以降は落とす（開く人のアカウントで開くため）。
 */
export function normalizeNotebookUrl(raw: string): string | null {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return null;
  }
  if (u.protocol !== 'https:' || !NOTEBOOK_HOSTS.includes(u.hostname) || u.port !== '' || u.username !== '' || u.password !== '') return null;
  const path = u.pathname.replace(/\/+$/, '');
  if (!NOTEBOOK_PATH.test(path)) return null;
  return `https://${u.hostname}${path}`;
}

export const NotebookUrlSchema = z
  .string()
  .max(500)
  .transform((s, ctx) => {
    const url = normalizeNotebookUrl(s);
    if (url === null) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'NotebookLM のノートブックの URL（https://notebooklm.google.com/notebook/… または https://notebook.google.com/notebook/…）を指定してください' });
      return z.NEVER;
    }
    return url;
  });

/** PUT /api/companies/:id/notebook の本文。company_id は URL からだけ */
export const NotebookInputSchema = z.object({ url: NotebookUrlSchema }).strict();
export type NotebookInput = z.infer<typeof NotebookInputSchema>;

export const NotebookResponseSchema = z.object({
  companyId: z.string(),
  /** この企業に登録した URL。登録が無ければ null */
  url: z.string().nullable(),
  /** 共通のノートブック（Worker の変数 NOTEBOOK_URL）。企業に登録が無いときに開く。未設定なら null */
  defaultUrl: z.string().nullable().default(null),
  /** 企業ごとの登録ができるか（保存先の表がある）。false のあいだは、登録のボタンを出さない（共通のノートブックを開くだけ） */
  registrable: z.boolean().default(true),
  updatedBy: z.string().nullable(),
  updatedAt: z.string().nullable(),
});
export type NotebookResponse = z.infer<typeof NotebookResponseSchema>;
