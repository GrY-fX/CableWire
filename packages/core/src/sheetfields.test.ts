import { describe, expect, it } from 'vitest';
import type { ElementId, SheetId } from './ids.ts';
import type { SymbolDef } from './model.ts';
import { placeElement } from './commands/elements.ts';
import { linkSlave } from './commands/masters.ts';
import { renumberLabels } from './commands/numbering.ts';
import { updateSettings } from './commands/project.ts';
import { linkReports } from './commands/references.ts';
import { addSheet, updateSheet } from './commands/sheets.ts';
import { importSymbol } from './commands/symbols.ts';
import { masterRef } from './masters.ts';
import { formatReference, referenceTarget } from './references.ts';
import { setSheetFields, setSheetValue, sheetFieldKey, sheetValues } from './sheetfields.ts';
import { A3, T1, must, setup, twoTerminalSymbol } from './test-utils.ts';
import { titleBlockValues } from './titleblock.ts';
import { xrefContacts } from './xref.ts';

const id = (s: string) => s as never;
const report = (dir: 'in' | 'out'): SymbolDef => ({
  ...twoTerminalSymbol(`report-${dir}`, { kind: 'report', report: dir }),
  terminals: [{ id: T1, name: '1', x: 0, y: 0, dir: dir === 'out' ? 'w' : 'e' }],
});
const COIL = twoTerminalSymbol('coil', { kind: 'master', defaultInfo: { label: '{zona}K{n}' } });
const NO = twoTerminalSymbol('no', { kind: 'slave', contact: 'no', defaultInfo: { label: '' } });

/** Sheets 1 and 2 in zone D1 (project value), sheet 3 in D2 (its own). */
function project() {
  const ctx = setup();
  const { store } = ctx;
  for (const symbol of [report('out'), report('in'), COIL, NO])
    must(store, importSymbol, { symbol });
  must(store, addSheet, { id: id('s2'), format: A3 });
  must(store, addSheet, { id: id('s3'), format: A3 });
  must(store, setSheetFields, {
    fields: [
      { key: 'zona', label: 'Zona', value: 'D1' },
      { key: 'quadro', label: 'Quadro' },
    ],
  });
  must(store, setSheetValue, { sheetId: id('s3'), key: 'zona', value: 'D2' });
  const s1 = ctx.sheet;
  const place = (name: string, symbolId: string, sheetId: SheetId, x: number) =>
    must(store, placeElement, { id: id(name), sheetId, symbolId: id(symbolId), x, y: 60 });
  return { ...ctx, s1, place };
}
const el = (ctx: ReturnType<typeof project>, name: string) =>
  ctx.store.doc.elements[name as ElementId]!;

describe('sheet properties', () => {
  it('give each sheet its value, the project one when it has none', () => {
    const { store, s1 } = project();
    expect(sheetValues(store.doc, store.doc.sheets[s1])).toEqual({ zona: 'D1', quadro: '' });
    expect(sheetValues(store.doc, store.doc.sheets['s3' as SheetId])).toEqual({
      zona: 'D2',
      quadro: '',
    });
    expect(titleBlockValues(store.doc, store.doc.sheets['s3' as SheetId]!)).toMatchObject({
      zona: 'D2',
      foglio: '3',
    });
    must(store, setSheetValue, { sheetId: id('s3'), key: 'zona', value: ' ' });
    expect(store.doc.sheets['s3' as SheetId]!.fields).toBeUndefined();
  });

  it('refuse keys of CableWire placeholders, and leave the sheets with the list', () => {
    const { store } = project();
    const bad = store.run(setSheetFields, { fields: [{ key: 'foglio', label: 'Foglio' }] });
    expect(bad.ok).toBe(false);
    expect(sheetFieldKey(store.doc, 'Zona')).toBe('zona_2');
    expect(sheetFieldKey(store.doc, 'Città')).toBe('citta');
    must(store, setSheetFields, { fields: [{ key: 'quadro', label: 'Quadro' }] });
    expect(store.doc.sheets['s3' as SheetId]!.fields).toBeUndefined();
  });

  it('write references as =.D1/1.6, optional parts omitted when equal if asked', () => {
    const ctx = project();
    const { store, s1 } = ctx;
    ctx.place('o1', 'report-out', s1, 380);
    ctx.place('i2', 'report-in', id('s2'), 150);
    ctx.place('o3', 'report-out', id('s3'), 380);
    ctx.place('i1', 'report-in', s1, 40);
    must(store, linkReports, { a: id('o1'), b: id('i2') });
    must(store, linkReports, { a: id('o3'), b: id('i1') });
    must(store, updateSettings, { set: { referencePattern: '[=.{zona}]/{foglio}.{colonna}' } });
    expect(referenceTarget(store.doc, el(ctx, 'o1'))).toBe('=.D1/2.4');
    expect(referenceTarget(store.doc, el(ctx, 'o3'))).toBe('=.D1/1.1');

    must(store, updateSettings, { set: { omitSameSheetFields: true } });
    expect(referenceTarget(store.doc, el(ctx, 'o1'))).toBe('/2.4');
    expect(referenceTarget(store.doc, el(ctx, 'o3'))).toBe('=.D1/1.1');
    // A sheet can choose otherwise.
    must(store, updateSheet, { id: s1, set: { omitSameFields: false } });
    expect(referenceTarget(store.doc, el(ctx, 'o1'))).toBe('=.D1/2.4');
  });

  it('reach contacts, the coil table and automatic labels by zone', () => {
    const ctx = project();
    const { store, s1 } = ctx;
    ctx.place('k1', COIL.id, s1, 100);
    ctx.place('k2', COIL.id, id('s2'), 100);
    ctx.place('k3', COIL.id, id('s3'), 100);
    // The counter runs over the sheets of zone D1, and restarts in D2.
    expect(['k1', 'k2', 'k3'].map((k) => el(ctx, k).info['label'])).toEqual([
      'D1K1',
      'D1K2',
      'D2K1',
    ]);
    ctx.place('c', NO.id, id('s3'), 200);
    must(store, linkSlave, { slave: id('c'), master: id('k1') });
    must(store, updateSettings, {
      set: {
        masterRefPattern: '=.{zona}/{foglio}.{colonna}',
        contactRefPattern: '{zona}/{foglio}.{colonna}',
      },
    });
    expect(masterRef(store.doc, el(ctx, 'c'))).toBe('=.D1/1.3');
    expect(xrefContacts(store.doc, el(ctx, 'k1')).no[0]!.ref).toBe('D2/3.5');

    // Renumbering one sheet of D1 renumbers the zone, never D2.
    must(store, setSheetValue, { sheetId: id('s2'), key: 'zona', value: 'D2' });
    must(store, renumberLabels, { sheetId: id('s2') });
    expect(['k1', 'k2', 'k3'].map((k) => el(ctx, k).info['label'])).toEqual([
      'D1K1',
      'D2K1',
      'D2K2',
    ]);
  });

  it('leave unknown placeholders and missing partners as before', () => {
    const fields = { fields: ['zona'] };
    expect(formatReference('{zona}/{foglio}{x}', {}, fields)).toBe('?/?{x}');
    expect(formatReference('[=.{zona}]/{foglio}', { zona: 'D1', foglio: '2' }, fields)).toBe(
      '=.D1/2',
    );
  });
});
