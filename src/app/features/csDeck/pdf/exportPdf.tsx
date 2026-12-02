import type { ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import { download } from './blob';
import { fontEmbedCss, preloadFonts } from './fonts';
import { buildPdf } from './pdf';
import { renderDeck } from './renderQueue';

/**
 * 資料を PDF にする（全スライドを画像にして 1 つの PDF にまとめる。ブラウザの中で作り、サーバーへ送らない）。
 * 複製元: slide_creator の src/app/export/usePdfExport.tsx（AI 機能のレポート features/ai/report/pdf/exportPdf.tsx を経由）。
 * 変更点: フックではなく関数（呼ぶ側が動的 import する。html-to-image・jspdf を、PDF を作るときにだけ読み込むため）。
 *        何を描くかは呼ぶ側が渡す（render(i) = i 枚目のスライド）。
 * host は、画面の外でスライドを 1 枚ずつ実寸（1920×1080）で描くための要素。
 */
export interface PdfArgs {
  total: number;
  /** i 枚目（0 始まり）のスライド（実寸の <section class="dj-slide">） */
  render: (i: number) => ReactElement;
  host: HTMLElement;
  signal?: AbortSignal;
  onProgress?: (done: number, total: number) => void;
}

const PIXEL_RATIO = 1.5;
const frames = (n: number) =>
  new Promise<void>((resolve) => {
    const step = (k: number) => (k <= 0 ? resolve() : requestAnimationFrame(() => step(k - 1)));
    step(n);
  });

export async function buildDeckPdf({ total, render, host, signal, onProgress }: PdfArgs): Promise<{ blob: Blob; pages: number }> {
  const root = createRoot(host);
  try {
    const mount = async (i: number): Promise<HTMLElement> => {
      root.render(render(i));
      await frames(2);
      // このスライドで初めて出る文字のフォント（小分けの読み込み）を待ち、文字の大きさの測り直し（SlideFrame）が終わってから撮る
      await document.fonts.ready;
      await new Promise((r) => setTimeout(r, 90));
      await frames(1);
      return host.firstElementChild as HTMLElement;
    };
    onProgress?.(0, total);
    await preloadFonts();
    const fontRules = await fontEmbedCss();
    const images: { dataUrl: string; format: 'jpeg' | 'png' }[] = [];
    for await (const r of renderDeck(total, mount, { pixelRatio: PIXEL_RATIO, format: 'jpeg', fontRules, signal }, onProgress)) {
      images.push({ dataUrl: r.dataUrl, format: 'jpeg' });
    }
    return { blob: await buildPdf(images), pages: total };
  } finally {
    // 描画の途中で外さないよう、次のタスクで片付ける
    setTimeout(() => root.unmount(), 0);
  }
}

/** PDF を作ってダウンロードする */
export async function downloadDeckPdf(args: PdfArgs & { filename: string }): Promise<{ pages: number }> {
  const { blob, pages } = await buildDeckPdf(args);
  download(blob, args.filename);
  return { pages };
}
