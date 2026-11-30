import { useEffect, useRef, type ReactNode } from 'react';

/**
 * 絞り込みのパネル（企業詳細の期間・スカウト未利用のダッシュボード）。
 * 上段 = 見出しつきの操作のまとまり（FilterGroup）を左から固定の順に並べる。下段 = クイック選択（quick）・いまの条件の要約・選択中の条件（外せるチップ）・リセット。
 * クイック選択（スカウト未利用のダッシュボードだけが使う）は中身の幅が条件で変わりうるので、上段には置かず下段の左に置く（上段の折り返し方 = パネルの高さが条件で変わらないように）。
 * まとまりの幅は中身に関係なく決める（width / grow）ので、中の部品を切り替えても他のまとまりの位置は動かない。
 * sticky = スクロールしても画面の上に残す（下に並ぶ表の見出しを重ねるときは stickyVar に高さを書き出す）
 */
export function FilterPanel({ ariaLabel, children, quick, quickLabel, summary, chips, actions, sticky = false, stickyVar, testId }: { ariaLabel: string; children: ReactNode; /** クイック選択のボタン（下段の左） */ quick?: ReactNode; quickLabel?: string; summary?: ReactNode; /** 選択中の条件（FilterChip） */ chips?: ReactNode; /** 右下の操作（リセットなど） */ actions?: ReactNode; sticky?: boolean; /** パネルの高さを書き出す CSS 変数（例 `--filter-h`） */ stickyVar?: string; testId?: string }) {
  const ref = useStickyHeight<HTMLElement>(sticky ? stickyVar : undefined);
  return (
    <section ref={ref} className={`filter-panel${sticky ? ' sticky' : ''}`} role="search" aria-label={ariaLabel} data-testid={testId}>
      <div className="fp-groups">{children}</div>
      {quick || summary || chips || actions ? (
        <div className="fp-foot">
          {quick ? (
            <span className="fp-quick" role="group" aria-label={quickLabel}>
              {quickLabel ? <span className="fp-label">{quickLabel}</span> : null}
              <span className="fp-presets">{quick}</span>
            </span>
          ) : null}
          {summary ? <span className="fp-summary">{summary}</span> : null}
          {chips ? <span className="fp-chips">{chips}</span> : null}
          <span className="fp-spacer" />
          {actions}
        </div>
      ) : null}
    </section>
  );
}

/** 見出しつきの操作のまとまり。width（px）で幅を固定、grow で残りの幅を使う。中の部品（Segmented・select など）が自分の aria-label を持つので、ここには role を付けない */
export function FilterGroup({ label, children, width, grow = false }: { label: string; children: ReactNode; width?: number; grow?: boolean }) {
  return (
    <div className={`fp-group${grow ? ' grow' : ''}`} style={width ? { width, flex: `0 0 ${width}px` } : undefined}>
      <span className="fp-label">{label}</span>
      <div className="fp-ctl">{children}</div>
    </div>
  );
}

/** 選択中の条件を示すチップ（✕ で外す） */
export function FilterChip({ label, onRemove, removeLabel }: { label: string; onRemove: () => void; removeLabel: string }) {
  return (
    <span className="fp-chip">
      {label}
      <button type="button" aria-label={removeLabel} title={removeLabel} onClick={onRemove}>
        ×
      </button>
    </span>
  );
}

/**
 * 要素の高さを CSS 変数（:root）に書き出す。画面の上に固定した絞り込みの下に、表の見出しを重ねて固定するために使う
 * （例: ボードの絞り込み行の高さ → 表の見出しの `top`）。外れたら変数を消す
 */
export function useStickyHeight<T extends HTMLElement>(cssVar: string | undefined): React.RefObject<T | null> {
  const ref = useRef<T | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || !cssVar) return;
    const root = document.documentElement;
    const update = () => root.style.setProperty(cssVar, `${Math.round(el.getBoundingClientRect().height)}px`);
    update();
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update);
    ro?.observe(el);
    return () => {
      ro?.disconnect();
      root.style.removeProperty(cssVar);
    };
  }, [cssVar]);
  return ref;
}
