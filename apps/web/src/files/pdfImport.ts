import type { ImportedPage, SheetFormat, SheetSize } from '@cablewire/core';
import type { PDFDocumentProxy } from 'pdfjs-dist';

// Pages of a PDF turned into sheet backgrounds (docs/scan-background-design.md).
// pdf.js is loaded only here, when a PDF is imported.

const POINT = 25.4 / 72;
const ISO: [SheetSize, number, number][] = [
  ['A4', 297, 210],
  ['A3', 420, 297],
  ['A2', 594, 420],
  ['A1', 841, 594],
  ['A0', 1189, 841],
];
/** Longest side of a page picture: bigger canvases fail or eat memory (A0 at 200 dpi). */
const MAX_PIXELS = 7000;

/** The A format closest to a page of `width` × `height` mm, keeping the grid of `base`. */
export function formatOfPage(width: number, height: number, base: SheetFormat): SheetFormat {
  const long = Math.max(width, height);
  const short = Math.min(width, height);
  let best = ISO[0]!;
  for (const iso of ISO) {
    const d = Math.abs(iso[1] - long) + Math.abs(iso[2] - short);
    if (d < Math.abs(best[1] - long) + Math.abs(best[2] - short)) best = iso;
  }
  return {
    size: best[0],
    orientation: width >= height ? 'landscape' : 'portrait',
    rows: base.rows,
    cols: base.cols,
  };
}

export interface PdfFile {
  pages: number;
  /** Size of a page in mm (1-based page number). */
  size(page: number): Promise<{ width: number; height: number }>;
  /** A small picture of a page, as a data URL. */
  thumbnail(page: number, width: number): Promise<string>;
  /** A page as a greyscale JPEG at `dpi`, ready to be a background. */
  picture(page: number, dpi: number): Promise<ImportedPage['image']>;
  close(): Promise<void>;
}

export async function openPdf(data: ArrayBuffer): Promise<PdfFile> {
  const pdfjs = await import('pdfjs-dist');
  const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  // Decoders of scanned images, fonts and character maps (copied by vite.config.ts):
  // without them a scan in JPEG 2000 or JBIG2 comes out as a blank page.
  const assets = new URL('pdfjs/', document.baseURI).href;
  const task = pdfjs.getDocument({
    data: new Uint8Array(data),
    wasmUrl: `${assets}wasm/`,
    iccUrl: `${assets}iccs/`,
    standardFontDataUrl: `${assets}standard_fonts/`,
    cMapUrl: `${assets}cmaps/`,
    cMapPacked: true,
  });
  const pdf: PDFDocumentProxy = await task.promise;

  async function draw(page: number, scale: number): Promise<HTMLCanvasElement> {
    const p = await pdf.getPage(page);
    const viewport = p.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await p.render({ canvas, canvasContext: ctx, viewport }).promise;
    return canvas;
  }

  return {
    pages: pdf.numPages,
    async size(page) {
      const v = (await pdf.getPage(page)).getViewport({ scale: 1 });
      return { width: v.width * POINT, height: v.height * POINT };
    },
    async thumbnail(page, width) {
      const v = (await pdf.getPage(page)).getViewport({ scale: 1 });
      return (await draw(page, width / v.width)).toDataURL('image/jpeg', 0.7);
    },
    async picture(page, dpi) {
      const v = (await pdf.getPage(page)).getViewport({ scale: 1 });
      const scale = Math.min(dpi / 72, MAX_PIXELS / Math.max(v.width, v.height));
      const canvas = await draw(page, scale);
      greyscale(canvas);
      const url = canvas.toDataURL('image/jpeg', 0.8);
      return {
        mime: 'image/jpeg',
        width: canvas.width,
        height: canvas.height,
        data: url.slice(url.indexOf(',') + 1),
      };
    },
    close: () => task.destroy(),
  };
}

function greyscale(canvas: HTMLCanvasElement): void {
  const ctx = canvas.getContext('2d')!;
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const y = Math.round(0.299 * d[i]! + 0.587 * d[i + 1]! + 0.114 * d[i + 2]!);
    d[i] = d[i + 1] = d[i + 2] = y;
  }
  ctx.putImageData(img, 0, 0);
}
