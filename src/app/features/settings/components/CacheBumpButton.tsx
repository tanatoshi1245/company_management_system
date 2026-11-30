import { useState } from 'react';
import { apiSend } from '../../../lib/api';
import { clearResourceCache, invalidate } from '../../../lib/useResource';
import { Button } from '../../../components/ui/Button';
import { t as tSettings } from '../locale';

/** マートを手動で再実行したあとに Worker のキャッシュを捨てる */
export function CacheBumpButton({ canEdit }: { canEdit: boolean }) {
  const t = tSettings().cache;
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const run = async () => {
    setBusy(true);
    try {
      const r = await apiSend<{ cacheEpoch: string }>('POST', '/api/admin/cache/bump', {});
      clearResourceCache();
      invalidate('/api/');
      setMsg(t.done(r.cacheEpoch));
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="form-actions">
      <Button size="sm" onClick={run} loading={busy} disabled={!canEdit} title={t.title}>
        {t.button}
      </Button>
      {msg ? (
        <span className="small muted" role="status">
          {msg}
        </span>
      ) : null}
    </div>
  );
}
