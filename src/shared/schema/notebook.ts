import { z } from 'zod';

/**
 * 企業ごとの NotebookLM のノートブックへのリンク（企業詳細の「NotebookLM で開く」）。
 * 保存するのは URL だけ。NotebookLM 側の中身は読まない・サーバーから取りに行かない（別タブで開くだけ）。
 */
export const NOTEBOOK_HOST = 'notebooklm.google.com';
const NOTEBOOK_PATH = /^\/notebook\/[A-Za-z0-9_-]{1,100}$/;

/**
 * 貼り付けた URL を、保存する形（https://notebooklm.google.com/notebook/<ID>）にそろえる。ノートブックの URL でなければ null。
 * 画面にリンクとして出すので、ホスト名は 1 つに固定する（javascript: や別サイトの URL を登録させない）。
 * ?authuser= などの付け足し・# 以降は落とす（開く人のアカウントで開くため）。
 */
export function normalizeNotebookUrl(raw: string): string | null {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return null;
  }
  if (u.protocol !== 'https:' || u.hostname !== NOTEBOOK_HOST || u.port !== '' || u.username !== '' || u.password !== '') return null;
  const path = u.pathname.replace(/\/+$/, '');
  if (!NOTEBOOK_PATH.test(path)) return null;
  return `https://${NOTEBOOK_HOST}${path}`;
}

export const NotebookUrlSchema = z
  .string()
  .max(500)
  .transform((s, ctx) => {
    const url = normalizeNotebookUrl(s);
    if (url === null) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'NotebookLM のノートブックの URL（https://notebooklm.google.com/notebook/…）を指定してください' });
      return z.NEVER;
    }
    return url;
  });

/** PUT /api/companies/:id/notebook の本文。company_id は URL からだけ */
export const NotebookInputSchema = z.object({ url: NotebookUrlSchema }).strict();
export type NotebookInput = z.infer<typeof NotebookInputSchema>;

export const NotebookResponseSchema = z.object({
  companyId: z.string(),
  /** 登録が無ければ null */
  url: z.string().nullable(),
  updatedBy: z.string().nullable(),
  updatedAt: z.string().nullable(),
});
export type NotebookResponse = z.infer<typeof NotebookResponseSchema>;
