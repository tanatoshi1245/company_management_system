import { SlideFrame } from '../../_shared/SlideFrame';
import { ymJa, ymdJa } from '../../../csDeckModel';
import type { SlideProps } from '../../types';
import { TEXT } from './text';

/** 表紙: 資料の名前・企業名・対象月・作成日・担当 */
export function Slide({ data, page, total }: SlideProps) {
  return (
    <SlideFrame page={page} total={total} sectionLabel="" variant="cover" title={TEXT.title}>
      <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', height: '100%' }}>
        <p className="kicker" style={{ marginBottom: 28, fontSize: 24 }}>
          Daijob.com · {ymdJa(data.asOf)}
        </p>
        <h1 className="cover-title">{TEXT.title}</h1>
        <div className="cover-sub" data-testid="cover-company">
          {data.company.name}
          <span className="dear">{TEXT.dear}</span>
        </div>
        <div className="cover-meta">
          <div>
            <div className="org">{TEXT.org}</div>
            {data.company.ownerName && <div>{TEXT.owner(data.company.ownerName)}</div>}
          </div>
          <div style={{ fontSize: 24, alignSelf: 'end' }}>
            <div>{TEXT.month(ymJa(data.month))}</div>
            {data.partial && <div>{TEXT.asOf(ymdJa(data.dataDate))}</div>}
            {data.sample && <div>{TEXT.sample}</div>}
          </div>
        </div>
      </div>
    </SlideFrame>
  );
}
