import { useState } from 'react';
import { NotebookResponseSchema, normalizeNotebookUrl } from '../../../../shared/schema/notebook';
import { isoToJstDisplay } from '../../../../shared/calendar/periods';
import { apiSend } from '../../../lib/api';
import { invalidate, useResource } from '../../../lib/useResource';
import { Button } from '../../../components/ui/Button';
import { Link } from '../../../router';
import { t as tCompany } from '../locale';

/**
 * 企業ページのヘッダのすぐ下の、外へのリンクの行: NotebookLM のノートブック（別タブで開く）と、月次レポート（出している環境だけ）。
 * NotebookLM の画面はアプリに埋め込めない（Google ログインが必須で、枠の中での表示を拒否する）ので、企業ごとの URL を登録して開くだけにしている。
 * URL は NotebookLM のノートブックの形（https://notebooklm.google.com/notebook/<ID>）だけ。検証は src/shared/schema/notebook.ts（Worker と同じ関数）。
 * **見られるのは、Worker の変数 NOTEBOOK_ALLOWED_EMAILS に入っている人だけ**（/api/me の notebook。それ以外の人には、読み出しもしない・何も出さない。API も 404 を返す）。
 * 開く先は、この企業に登録した URL。無ければ、共通のノートブック（変数 NOTEBOOK_URL = 応答の defaultUrl）。
 * 登録・変更・削除は、その中で書き込みできる人（Google ログイン済み）だけ
 */
export function CompanyLinks({ companyId, deck, notebook, canEdit }: { companyId: string; deck: boolean; notebook: boolean; canEdit: boolean }) {
  const t = tCompany();
  const n = t.notebook;
  const url = `/api/companies/${companyId}/notebook`;
  const res = useResource(notebook ? url : null, NotebookResponseSchema, { ttlMs: 5 * 60_000 });
  // 読めなかったとき（表がまだ無い・通信の失敗）は、登録が無いものとして出す
  const saved = res.data && res.data.companyId === companyId ? res.data : null;
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState<'save' | 'delete' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const open = () => {
    setValue(saved?.url ?? '');
    setError(null);
    setEditing(true);
  };
  const send = async (kind: 'save' | 'delete') => {
    let body: { url: string } | undefined;
    if (kind === 'save') {
      const normalized = normalizeNotebookUrl(value);
      if (!normalized) {
        setError(n.invalid);
        return;
      }
      body = { url: normalized };
    }
    setBusy(kind);
    setError(null);
    try {
      await apiSend(kind === 'save' ? 'PUT' : 'DELETE', url, body, NotebookResponseSchema);
      invalidate(url);
      setEditing(false);
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : n.saveError);
    } finally {
      setBusy(null);
    }
  };

  // 開く先: この企業に登録した URL。無ければ、共通のノートブック
  const href = notebook ? (saved?.url ?? saved?.defaultUrl ?? null) : null;
  // 登録できるのは、保存先がある環境だけ（読めなかったときは、これまでどおり出す = 押して保存できなければエラーを出す）
  const editable = notebook && canEdit && (saved?.registrable ?? true);
  if (!href && !editable && !deck) return null;
  return (
    <div className="co-links-wrap">
      <div className="co-links">
        {href ? (
          <a className="co-nb-open" href={href} target="_blank" rel="noopener noreferrer" title={saved?.url ? n.openTitle : n.openTitleDefault} data-testid="notebook-open">
            {n.open}
            <span aria-hidden="true"> ↗</span>
          </a>
        ) : null}
        {editable && !editing ? (
          <Button size="sm" variant="ghost" onClick={open} data-testid="notebook-edit">
            {saved?.url ? n.change : href ? n.registerCompany : n.register}
          </Button>
        ) : null}
        {deck ? <Link to={`/cs-deck?company=${companyId}`}>{t.deckLink}</Link> : null}
      </div>
      {editing ? (
        <form
          className="co-nb-form card"
          onSubmit={(e) => {
            e.preventDefault();
            void send('save');
          }}
        >
          <label className="field col">
            <span>{n.label}</span>
            <input className="ctl" type="url" inputMode="url" autoFocus value={value} maxLength={500} placeholder={n.placeholder} aria-invalid={error ? true : undefined} onChange={(e) => setValue(e.target.value)} />
          </label>
          <p className="co-nb-hint">{n.hint}</p>
          {saved?.defaultUrl ? <p className="co-nb-hint">{n.hintDefault}</p> : null}
          {saved?.updatedBy ? <p className="co-nb-hint">{n.updated(saved.updatedBy, isoToJstDisplay(saved.updatedAt) ?? '')}</p> : null}
          {error ? (
            <p className="co-nb-error" role="alert">
              {error}
            </p>
          ) : null}
          <div className="co-nb-actions">
            <Button size="sm" variant="primary" type="submit" loading={busy === 'save'} disabled={busy !== null || value.trim() === ''}>
              {n.save}
            </Button>
            {saved?.url ? (
              <Button size="sm" variant="danger" loading={busy === 'delete'} disabled={busy !== null} onClick={() => void send('delete')}>
                {n.remove}
              </Button>
            ) : null}
            <Button size="sm" variant="ghost" disabled={busy !== null} onClick={() => setEditing(false)}>
              {n.cancel}
            </Button>
          </div>
        </form>
      ) : null}
    </div>
  );
}
