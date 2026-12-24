import { describe, expect, it } from 'vitest';
import { NotebookInputSchema, normalizeNotebookUrl } from '../../src/shared/schema/notebook';

/** NotebookLM のリンクの URL の検証（画面にリンクとして出すので、ノートブックの URL だけを通す） */
describe('normalizeNotebookUrl / NotebookInputSchema', () => {
  const ok = 'https://notebooklm.google.com/notebook/0a1b2c3d-4e5f-6789-abcd-ef0123456789';

  it('ノートブックの URL は、保存する形にそろえる（前後の空白・?authuser などの付け足し・# 以降・末尾の / を落とす）', () => {
    expect(normalizeNotebookUrl(ok)).toBe(ok);
    expect(normalizeNotebookUrl(`  ${ok}  `)).toBe(ok);
    expect(normalizeNotebookUrl(`${ok}?authuser=1&pli=1`)).toBe(ok);
    expect(normalizeNotebookUrl(`${ok}/#section`)).toBe(ok);
    expect(normalizeNotebookUrl('HTTPS://NotebookLM.Google.com/notebook/abc_DEF-123')).toBe('https://notebooklm.google.com/notebook/abc_DEF-123');
  });

  it('ホスト名は notebooklm.google.com と notebook.google.com の 2 つ。貼り付けたホスト名のまま保存する', () => {
    const g = 'https://notebook.google.com/notebook/11111111-2222-4333-8444-555555555555';
    expect(normalizeNotebookUrl(g)).toBe(g);
    expect(normalizeNotebookUrl(`${g}?authuser=1#x`)).toBe(g);
    expect(NotebookInputSchema.parse({ url: g })).toEqual({ url: g });
  });

  it('ノートブックの URL でないものは通さない（別のサイト・似たホスト名・http・javascript:・ノートブック以外のページ）', () => {
    const bad = [
      '',
      'notebooklm.google.com/notebook/abc',
      'http://notebooklm.google.com/notebook/abc',
      'https://notebooklm.google.com/',
      'https://notebooklm.google.com/notebook/',
      'https://notebooklm.google.com/notebook/abc/extra',
      'https://notebooklm.google.com/notebook/a b',
      'https://notebooklm.google.com:8443/notebook/abc',
      'https://user:pass@notebooklm.google.com/notebook/abc',
      'https://notebooklm.google.com.example.com/notebook/abc',
      'https://notebook.google.com.example.com/notebook/abc',
      'https://notebook.google.co/notebook/abc',
      'https://evilnotebook.google.com/notebook/abc',
      'https://example.com/notebook/abc',
      'https://example.com/?next=https://notebooklm.google.com/notebook/abc',
      'https://docs.google.com/notebook/abc',
      'javascript:alert(1)//https://notebooklm.google.com/notebook/abc',
      'data:text/html,<script>alert(1)</script>',
      `https://notebooklm.google.com/notebook/${'a'.repeat(101)}`,
    ];
    for (const u of bad) expect(normalizeNotebookUrl(u), u).toBeNull();
  });

  it('入力の形: url だけ。知らない項目・長すぎる文字列は通さない。通った URL は、そろえた形になる', () => {
    expect(NotebookInputSchema.parse({ url: `${ok}?authuser=2` })).toEqual({ url: ok });
    expect(NotebookInputSchema.safeParse({ url: ok, companyId: '1' }).success).toBe(false);
    expect(NotebookInputSchema.safeParse({ url: 'https://example.com/notebook/abc' }).success).toBe(false);
    expect(NotebookInputSchema.safeParse({ url: `${ok}?x=${'a'.repeat(500)}` }).success).toBe(false);
    expect(NotebookInputSchema.safeParse({ url: null }).success).toBe(false);
    expect(NotebookInputSchema.safeParse({}).success).toBe(false);
  });
});
