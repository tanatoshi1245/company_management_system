import { Link } from '../../../router';
import { t as tCompany } from '../locale';

/**
 * 企業ページのヘッダのすぐ下の、リンクの行: 月次レポートの入口（出している環境だけ = /api/meta の csDeck。本番には出さない）。
 * 「NotebookLM で開く」は、2026-12-24 にスカウトの実績タブの文面データのパネルの中へ移した（components/NotebookLink.tsx）。
 * 出すものが無ければ、行ごと出さない
 */
export function CompanyLinks({ companyId, deck }: { companyId: string; deck: boolean }) {
  const t = tCompany();
  if (!deck) return null;
  return (
    <div className="co-links-wrap">
      <div className="co-links">
        <Link to={`/cs-deck?company=${companyId}`}>{t.deckLink}</Link>
      </div>
    </div>
  );
}
