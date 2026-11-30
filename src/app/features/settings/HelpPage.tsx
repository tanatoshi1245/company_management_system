import type { PageProps } from '../../router';
import { useSession } from '../../lib/session';
import { PageHeader } from '../../components/ui/PageHeader';
import { DefinitionsList } from './components/DefinitionsList';
import { caveatText } from '../../../shared/caveats';
import { t as tSettings } from './locale';

/** 指標の定義と注意事項。指標レジストリ（src/shared/metrics/definitions.ts）から生成 */
export default function HelpPage(_props: PageProps) {
  const { meta } = useSession();
  const t = tSettings().help;
  return (
    <>
      <PageHeader title={t.title} context={t.context} />
      <DefinitionsList />
      <section className="card" id="caveats">
        <div className="card-head">
          <h2>{t.caveats}</h2>
        </div>
        <ul className="caveat-list">
          {(meta?.caveats ?? []).map((c) => (
            <li key={c.id} id={`caveat-${c.id}`}>
              {caveatText(c.id, c.text)} <span className="muted">{t.doc(c.doc)}</span>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
