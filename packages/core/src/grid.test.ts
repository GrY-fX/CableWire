import { describe, expect, it } from 'vitest';
import type { ElementId, SheetId } from './ids.ts';
import type { Sheet } from './model.ts';
import { placeElement } from './commands/elements.ts';
import { updateSettings } from './commands/project.ts';
import { updateSheet } from './commands/sheets.ts';
import { referenceValues } from './references.ts';
import {
  columnAt,
  columnName,
  columnNumber,
  gridStyle,
  rowAt,
  rowName,
  rowNameAt,
  sheetLayout,
} from './sheet.ts';
import { CONTACT, must, setup } from './test-utils.ts';

const A3 = { size: 'A3', orientation: 'landscape', rows: 6, cols: 10 } as Sheet;

describe('reference grid', () => {
  it('keeps today’s frame by default', () => {
    const l = sheetLayout(A3);
    expect(l.bands).toEqual({ rows: 5, cols: 5 });
    expect(l.drawing).toEqual({ x: 15, y: 15, width: 395, height: 272 });
    expect(l.grid).toEqual(l.drawing);
    expect(columnName({}, 1)).toBe('1');
    expect(rowName({}, 2)).toBe('C');
  });

  it('numbers columns and rows from 0 or 1, rows with letters or numbers', () => {
    expect(columnName({ colStart: 0 }, 1)).toBe('0');
    expect(rowName({ rows: 'numbers' }, 0)).toBe('1');
    expect(rowName({ rows: 'numbers', rowStart: 0 }, 0)).toBe('0');
    // Letters always start from A, and hidden rows still have a name for {riga}.
    expect(rowName({ rows: 'letters', rowStart: 0 }, 0)).toBe('A');
    expect(rowName({ rows: 'hidden' }, 1)).toBe('B');
  });

  it('removes hidden bands, the drawing reaching the frame', () => {
    const l = sheetLayout(A3, 0, { colNumbers: false, rows: 'hidden' });
    expect(l.bands).toEqual({ rows: 0, cols: 0 });
    expect(l.drawing).toEqual(l.frame);
    // 400 mm in 10 columns: x = 50 is in the second.
    expect(columnAt(A3, { x: 50, y: 100 }, { rows: 'hidden' })).toBe(2);
    expect(columnAt(A3, { x: 50, y: 100 })).toBe(1);
  });

  it('starts the first column (row) at the frame edge when it includes the band', () => {
    const l = sheetLayout(A3, 0, { colIncludesBand: true, rowIncludesBand: true });
    expect(l.grid).toEqual(l.frame);
    expect(l.drawing).toEqual({ x: 15, y: 15, width: 395, height: 272 });
    // Columns of 40 mm from x = 10: x = 52 is in the second (it was the first).
    expect(columnAt(A3, { x: 52, y: 100 }, { colIncludesBand: true })).toBe(2);
    expect(columnAt(A3, { x: 52, y: 100 })).toBe(1);
    expect(rowAt(A3, { x: 100, y: 57 }, 0, { rowIncludesBand: true })).toBe(1);
    // With the row band hidden there is nothing to include.
    const hidden = sheetLayout(A3, 0, { colIncludesBand: true, rows: 'hidden' });
    expect(hidden.grid.x).toBe(10);
  });

  it('writes references with the project’s grid, or the sheet’s own', () => {
    const { store, sheet } = setup();
    must(store, placeElement, {
      id: 'k' as never,
      sheetId: sheet,
      symbolId: CONTACT.id,
      x: 60,
      y: 80,
    });
    const el = () => store.doc.elements['k' as ElementId]!;
    const s = () => store.doc.sheets[sheet as SheetId]!;
    expect(referenceValues(store.doc, el())).toMatchObject({ colonna: '2', riga: 'B' });
    must(store, updateSettings, { set: { grid: { colStart: 0, rows: 'numbers' } } });
    expect(referenceValues(store.doc, el())).toMatchObject({ colonna: '1', riga: '2' });
    expect(columnNumber(store.doc, s(), el())).toBe(1);
    // A sheet with its own grid: today's style there, whatever the project says.
    must(store, updateSheet, { id: sheet, set: { grid: {} } });
    expect(gridStyle(store.doc, s())).toMatchObject({ colStart: 1, rows: 'letters' });
    expect(rowNameAt(store.doc, s(), el())).toBe('B');
  });
});
