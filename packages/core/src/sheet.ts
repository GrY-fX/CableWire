import type { GridStyle, Point, ProjectDoc, Sheet, SheetSize } from './model.ts';

/** ISO 216 sizes in millimetres, landscape (width ≥ height). */
const ISO_SIZES: Record<SheetSize, [number, number]> = {
  A4: [297, 210],
  A3: [420, 297],
  A2: [594, 420],
  A1: [841, 594],
  A0: [1189, 841],
};

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function sheetDimensions(sheet: Sheet): { width: number; height: number } {
  const [long, short] = ISO_SIZES[sheet.size];
  return sheet.orientation === 'landscape'
    ? { width: long, height: short }
    : { width: short, height: long };
}

/** Width of the band holding column numbers and row letters. */
export const BAND = 5;
export const TITLE_BLOCK = { width: 120, height: 20 };

export interface SheetLayout {
  width: number;
  height: number;
  /** Outer frame, inside the paper margin. */
  frame: Rect;
  /** Area for the drawing, inside the reference bands. */
  drawing: Rect;
  /**
   * Area the reference columns and rows divide: the drawing area, or from the frame's
   * edge when the first column (row) includes the band of the other.
   */
  grid: Rect;
  /** Width of the row band on the left and height of the column band on top (0 if hidden). */
  bands: { rows: number; cols: number };
  titleBlock: Rect;
}

/** Today's frame: columns from 1, rows A, B, C…, both bands shown. */
export const DEFAULT_GRID: Required<GridStyle> = {
  colNumbers: true,
  colStart: 1,
  colIncludesBand: false,
  rows: 'letters',
  rowStart: 1,
  rowIncludesBand: false,
};

/** Grid style of a sheet: its own, else the project's, field by field over the default. */
export function gridStyle(doc: ProjectDoc, sheet: Sheet | undefined): Required<GridStyle> {
  return { ...DEFAULT_GRID, ...(sheet?.grid ?? doc.settings.grid) };
}

/**
 * Frame, drawing area and the default title block area of a sheet. `reserve` is the
 * height kept free at the bottom of the frame (a title block spanning its width):
 * the drawing area, and so the reference rows, end above it.
 */
export function sheetLayout(sheet: Sheet, reserve = 0, style: GridStyle = {}): SheetLayout {
  const g = { ...DEFAULT_GRID, ...style };
  const { width, height } = sheetDimensions(sheet);
  const margin = sheet.size === 'A4' ? 5 : 10;
  const frame = { x: margin, y: margin, width: width - 2 * margin, height: height - 2 * margin };
  const bands = { rows: g.rows === 'hidden' ? 0 : BAND, cols: g.colNumbers ? BAND : 0 };
  const drawing = {
    x: frame.x + bands.rows,
    y: frame.y + bands.cols,
    width: frame.width - bands.rows,
    height: frame.height - bands.cols - reserve,
  };
  const fromLeft = g.colIncludesBand && bands.rows > 0;
  const fromTop = g.rowIncludesBand && bands.cols > 0;
  const grid = {
    x: fromLeft ? frame.x : drawing.x,
    y: fromTop ? frame.y : drawing.y,
    width: fromLeft ? frame.width : drawing.width,
    height: fromTop ? frame.height - reserve : drawing.height,
  };
  const titleBlock = {
    x: frame.x + frame.width - TITLE_BLOCK.width,
    y: frame.y + frame.height - TITLE_BLOCK.height,
    ...TITLE_BLOCK,
  };
  return { width, height, frame, drawing, grid, bands, titleBlock };
}

/** Row label for 0-based index: A, B, ... Z, AA, AB, ... */
export function rowLabel(index: number): string {
  let label = '';
  let n = index + 1;
  while (n > 0) {
    const r = (n - 1) % 26;
    label = String.fromCharCode(65 + r) + label;
    n = Math.floor((n - 1) / 26);
  }
  return label;
}

/** Row (0-based, clamped to the frame) of the reference grid containing `p`. */
export function rowAt(sheet: Sheet, p: Point, reserve = 0, style: GridStyle = {}): number {
  const { grid } = sheetLayout(sheet, reserve, style);
  const row = Math.floor(((p.y - grid.y) / grid.height) * sheet.rows);
  return Math.min(sheet.rows - 1, Math.max(0, row));
}

/**
 * Column (1-based position, clamped to the frame) of the reference grid containing
 * `p`, for ordering; columnNumber() gives the number written.
 */
export function columnAt(sheet: Sheet, p: Point, style: GridStyle = {}): number {
  const { grid } = sheetLayout(sheet, 0, style);
  const col = Math.floor(((p.x - grid.x) / grid.width) * sheet.cols) + 1;
  return Math.min(sheet.cols, Math.max(1, col));
}

/** Number written for the column at 1-based position `index` (from 0 or from 1). */
export function columnName(style: GridStyle, index: number): string {
  return String(index - 1 + (style.colStart ?? DEFAULT_GRID.colStart));
}

/** Name written for the row at 0-based position `index`: a letter, or a number. */
export function rowName(style: GridStyle, index: number): string {
  return style.rows === 'numbers'
    ? String(index + (style.rowStart ?? DEFAULT_GRID.rowStart))
    : rowLabel(index);
}

/** Number of the column containing `p`, as written on the sheet. */
export function columnNumber(doc: ProjectDoc, sheet: Sheet, p: Point): number {
  const style = gridStyle(doc, sheet);
  return Number(columnName(style, columnAt(sheet, p, style)));
}

/** Name of the row containing `p`, as written on the sheet. */
export function rowNameAt(doc: ProjectDoc, sheet: Sheet, p: Point, reserve = 0): string {
  const style = gridStyle(doc, sheet);
  return rowName(style, rowAt(sheet, p, reserve, style));
}
