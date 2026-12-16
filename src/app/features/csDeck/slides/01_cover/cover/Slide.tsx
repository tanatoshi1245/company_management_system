import { dYm, dYmd } from '../../../../../../shared/csDeck/format';
import { SlideFrame } from '../../_shared/SlideFrame';
import type { SlideProps } from '../../types';
import { TEXT } from './text';

/** 表紙: 資料の名前（場面で変わる）・企業名・対象の月か期間・作成日・担当 */
export function Slide({ data, page, total }: SlideProps) {
  const L = data.lang;
  const T = TEXT[L];
  const first = data.months[0]?.month ?? data.month;
  return (
    <SlideFrame page={page} total={total} sectionLabel="" variant="cover" title={T.title[data.scene]}>
      <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', height: '100%' }}>
        <p className="kicker" style={{ marginBottom: 28, fontSize: 24 }}>
          Daijob.com · {dYmd(L, data.asOf)}
        </p>
        <h1 className="cover-title" style={data.scene === 'renewal' ? { fontSize: 64 } : undefined}>
          {T.title[data.scene]}
        </h1>
        <div className="cover-sub" data-testid="cover-company">
          {data.company.name}
          {T.dear && <span className="dear">{T.dear}</span>}
        </div>
        <div className="cover-meta">
          <div>
            <div className="org">{T.org}</div>
            {data.company.ownerName && <div>{T.owner(data.company.ownerName)}</div>}
          </div>
          <div style={{ fontSize: 24, alignSelf: 'end' }}>
            <div>{data.scene === 'renewal' && first !== data.month ? T.period(dYm(L, first), dYm(L, data.month)) : T.month(dYm(L, data.month))}</div>
            {data.partial && <div>{T.asOf(dYmd(L, data.dataDate))}</div>}
            {data.sample && <div>{T.sample}</div>}
          </div>
        </div>
      </div>
    </SlideFrame>
  );
}
