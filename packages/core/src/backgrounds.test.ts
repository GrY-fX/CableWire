import { describe, expect, it } from 'vitest';
import type { MaskId, SheetId } from './ids.ts';
import {
  addMask,
  backgroundFraction,
  fitBackground,
  importSheets,
  removeBackground,
  resetBackground,
  setBackground,
  straightenBackground,
  updateMask,
} from './commands/backgrounds.ts';
import { copyFragment, freshIds, pasteFragment } from './commands/clipboard.ts';
import { moveItems } from './commands/elements.ts';
import { removeItems } from './commands/remove.ts';
import { removeSheet } from './commands/sheets.ts';
import { A3, must, setup } from './test-utils.ts';
import { sheetLayout } from './sheet.ts';
import { validate } from './validate.ts';

const id = (s: string) => s as never;
const page = { mime: 'image/jpeg' as const, width: 100, height: 70, data: 'AAAA' };

function imported() {
  const ctx = setup();
  must(ctx.store, importSheets, {
    pages: [{ sheetId: id('p1'), title: 'Pagina 1', format: A3, image: page }],
  });
  const sheet = () => ctx.store.doc.sheets['p1' as SheetId]!;
  return { ...ctx, sheet };
}

describe('sheet backgrounds', () => {
  it('imports a page as a new sheet covering the paper, frame hidden', () => {
    const { store, sheet } = imported();
    expect(store.doc.sheetOrder.at(-1)).toBe('p1');
    expect(sheet()).toMatchObject({ title: 'Pagina 1', size: 'A3', hideFrame: true });
    expect(sheet().background).toMatchObject({ x: 0, y: 0, width: 420, height: 297 });
    expect(store.doc.images[sheet().background!.image]).toMatchObject({ data: 'AAAA' });
    expect(validate(store.doc)).toEqual([]);
    store.undo();
    expect(store.doc.sheets['p1' as SheetId]).toBeUndefined();
    expect(store.doc.images).toEqual({});
  });

  it('changes transparency, and is removed with its image', () => {
    const { store, sheet } = imported();
    must(store, setBackground, { sheetId: id('p1'), set: { transparency: 0.7, hidden: true } });
    expect(sheet().background).toMatchObject({ transparency: 0.7, hidden: true });
    must(store, setBackground, { sheetId: id('p1'), set: { hidden: undefined } });
    expect(sheet().background!.hidden).toBeUndefined();
    expect(store.run(setBackground, { sheetId: id('p1'), set: { transparency: 1 } }).ok).toBe(
      false,
    );
    must(store, removeBackground, { sheetId: id('p1') });
    expect(sheet().background).toBeUndefined();
    expect(sheet().hideFrame).toBeUndefined();
    expect(store.doc.images).toEqual({});
  });

  it('straightens a slightly turned scan', () => {
    const { store, sheet } = imported();
    // A frame line clicked going 2° down to the right: the scan turns 2° back.
    const a = (2 * Math.PI) / 180;
    const to = { x: 10 + 300 * Math.cos(a), y: 10 + 300 * Math.sin(a) };
    must(store, straightenBackground, { sheetId: id('p1'), from: { x: 10, y: 10 }, to });
    expect(sheet().background!.rotation).toBeCloseTo(-2, 3);
    // A vertical line works too.
    must(store, resetBackground, { sheetId: id('p1') });
    const down = { x: 10 - 200 * Math.sin(a), y: 10 + 200 * Math.cos(a) };
    must(store, straightenBackground, { sheetId: id('p1'), from: { x: 10, y: 10 }, to: down });
    expect(sheet().background!.rotation).toBeCloseTo(-2, 3);
  });

  it('fits the original frame onto CableWire’s frame', () => {
    const { store, sheet } = imported();
    const { frame } = sheetLayout(sheet());
    must(store, setBackground, { sheetId: id('p1'), set: { rotation: 1.5 } });
    // Corners of the original frame as seen on the background, clicked in any order.
    const bg = sheet().background!;
    const onBg = (fx: number, fy: number) => {
      const c = { x: bg.x + bg.width / 2, y: bg.y + bg.height / 2 };
      const r = (1.5 * Math.PI) / 180;
      const d = { x: bg.x + fx * bg.width - c.x, y: bg.y + fy * bg.height - c.y };
      return {
        x: c.x + d.x * Math.cos(r) - d.y * Math.sin(r),
        y: c.y + d.x * Math.sin(r) + d.y * Math.cos(r),
      };
    };
    const br = onBg(0.95, 0.92);
    const tl = onBg(0.04, 0.05);
    must(store, fitBackground, { sheetId: id('p1'), points: [br, tl] });
    const fitted = sheet().background!;
    const at = (f: { x: number; y: number }) => {
      const c = { x: fitted.x + fitted.width / 2, y: fitted.y + fitted.height / 2 };
      const r = (1.5 * Math.PI) / 180;
      const d = { x: fitted.x + f.x * fitted.width - c.x, y: fitted.y + f.y * fitted.height - c.y };
      return {
        x: c.x + d.x * Math.cos(r) - d.y * Math.sin(r),
        y: c.y + d.x * Math.sin(r) + d.y * Math.cos(r),
      };
    };
    const p = at({ x: 0.04, y: 0.05 });
    expect(p.x).toBeCloseTo(frame.x, 1);
    expect(p.y).toBeCloseTo(frame.y, 1);
    const q = at({ x: 0.95, y: 0.92 });
    expect(q.x).toBeCloseTo(frame.x + frame.width, 1);
    expect(q.y).toBeCloseTo(frame.y + frame.height, 1);
    expect(backgroundFraction(fitted, p).x).toBeCloseTo(0.04, 3);
    // Two clicks next to each other (a double click) would blow the picture up: refused.
    const twice = store.run(fitBackground, {
      sheetId: id('p1'),
      points: [tl, { x: tl.x + 0.6, y: tl.y + 0.4 }],
    });
    expect(twice.ok).toBe(false);
    expect(sheet().background).toEqual(fitted);
    // Two points on the same side are not opposite corners.
    const bad = store.run(fitBackground, {
      sheetId: id('p1'),
      points: [tl, { ...tl, x: tl.x + 50 }],
    });
    expect(bad.ok).toBe(false);
  });
});

describe('masks', () => {
  const square = [
    { x: 10, y: 10 },
    { x: 40, y: 10 },
    { x: 40, y: 30 },
    { x: 10, y: 30 },
  ];

  it('are drawn, reshaped, moved, copied and removed', () => {
    const ctx = setup();
    must(ctx.store, addMask, { id: id('m'), sheetId: ctx.sheet, points: square });
    expect(ctx.store.run(addMask, { sheetId: ctx.sheet, points: square.slice(0, 2) }).ok).toBe(
      false,
    );
    must(ctx.store, updateMask, { id: id('m'), points: square.slice(0, 3) });
    must(ctx.store, moveItems, { masks: [id('m')], dx: 5, dy: 1 });
    const m = ctx.store.doc.masks['m' as MaskId]!;
    expect(m.points).toEqual([
      { x: 15, y: 11 },
      { x: 45, y: 11 },
      { x: 45, y: 31 },
    ]);
    const fragment = copyFragment(ctx.store.doc, { masks: [id('m')] });
    must(ctx.store, pasteFragment, {
      fragment,
      ids: freshIds(fragment),
      sheetId: ctx.sheet,
      dx: 10,
      dy: 0,
    });
    expect(Object.keys(ctx.store.doc.masks)).toHaveLength(2);
    must(ctx.store, removeItems, { masks: [id('m')] });
    expect(Object.keys(ctx.store.doc.masks)).toHaveLength(1);
    expect(validate(ctx.store.doc)).toEqual([]);
  });

  it('go with their sheet, and so does its background', () => {
    const { store } = imported();
    must(store, addMask, { id: id('m'), sheetId: id('p1'), points: square });
    must(store, removeSheet, { id: id('p1') });
    expect(store.doc.masks).toEqual({});
    expect(store.doc.images).toEqual({});
    expect(validate(store.doc)).toEqual([]);
  });
});
