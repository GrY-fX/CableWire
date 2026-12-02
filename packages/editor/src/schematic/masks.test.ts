import { describe, expect, it } from 'vitest';
import { createEmptyProject, createStore, importSheets } from '@cablewire/core';
import type { MaskId, SheetId } from '@cablewire/core';
import { SchematicEditor } from './controller.ts';
import { maskKey } from './hit.ts';

function setup() {
  const store = createStore(createEmptyProject('t'), { checkInvariants: true });
  const editor = new SchematicEditor(store);
  editor.tolerance = 0.5;
  return { store, editor };
}

const click = (e: SchematicEditor, x: number, y: number) => {
  e.pointerDown({ x, y });
  e.pointerUp({ x, y });
};

const masks = (e: SchematicEditor) => Object.values(e.doc.masks);

describe('SchematicEditor masks', () => {
  it('draws a rectangle by dragging, to half a millimetre', () => {
    const { editor } = setup();
    editor.setTool('mask');
    editor.pointerDown({ x: 10.2, y: 10.1 });
    editor.pointerMove({ x: 30, y: 20 });
    expect(editor.maskPreview).toHaveLength(4);
    editor.pointerUp({ x: 30.3, y: 20.4 });
    expect(masks(editor)).toHaveLength(1);
    expect(masks(editor)[0]!.points).toEqual([
      { x: 10, y: 10 },
      { x: 30.5, y: 10 },
      { x: 30.5, y: 20.5 },
      { x: 10, y: 20.5 },
    ]);
    expect([...editor.selection]).toEqual([maskKey(masks(editor)[0]!.id)]);
    expect(editor.tool).toBe('mask');
  });

  it('draws a polygon click by click, closed on the first point or with Enter', () => {
    const { editor } = setup();
    editor.setTool('mask');
    click(editor, 10, 10);
    click(editor, 40, 10);
    click(editor, 40, 30);
    editor.pointerMove({ x: 20, y: 30 });
    expect(editor.maskPreview).toHaveLength(4);
    click(editor, 10, 10);
    expect(masks(editor)[0]!.points).toHaveLength(3);

    click(editor, 50, 50);
    click(editor, 60, 50);
    editor.key('Backspace');
    click(editor, 70, 50);
    click(editor, 70, 60);
    editor.key('Enter');
    expect(masks(editor)[1]!.points).toEqual([
      { x: 50, y: 50 },
      { x: 70, y: 50 },
      { x: 70, y: 60 },
    ]);
    // Esc drops the polygon being drawn, then leaves the tool.
    click(editor, 100, 100);
    editor.key('Escape');
    expect(editor.maskPreview).toBeUndefined();
    editor.key('Escape');
    expect(editor.tool).toBe('select');
    expect(masks(editor)).toHaveLength(2);
  });

  it('selects masks by their outline, moves them and drags their corners', () => {
    const { editor, store } = setup();
    editor.setTool('mask');
    editor.pointerDown({ x: 10, y: 10 });
    editor.pointerUp({ x: 40, y: 30 });
    const id = masks(editor)[0]!.id as MaskId;
    editor.setTool('select');
    // Inside: free for a marquee, not the mask.
    click(editor, 25, 20);
    expect(editor.selection.size).toBe(0);
    click(editor, 25, 10);
    expect([...editor.selection]).toEqual([maskKey(id)]);
    expect(editor.maskHandles).toHaveLength(4);

    editor.pointerDown({ x: 40, y: 30 });
    editor.pointerMove({ x: 45, y: 33 });
    editor.pointerUp({ x: 45, y: 33 });
    expect(store.doc.masks[id]!.points[2]).toEqual({ x: 45, y: 33 });
    editor.key('ArrowRight');
    expect(store.doc.masks[id]!.points[0]).toEqual({ x: 12.5, y: 10 });
    editor.key('Delete');
    expect(masks(editor)).toHaveLength(0);
    editor.undo();
    expect(masks(editor)).toHaveLength(1);
  });

  it('straightens and fits the background with two clicks each', () => {
    const { editor, store } = setup();
    const format = { size: 'A4' as const, orientation: 'landscape' as const, rows: 6, cols: 10 };
    const image = { mime: 'image/jpeg' as const, width: 10, height: 7, data: 'AAAA' };
    const sheetId = 'p' as SheetId;
    store.run(importSheets, { pages: [{ sheetId, title: 'Pagina 1', format, image }] });
    editor.setSheet(sheetId);
    editor.setTool('straighten');
    click(editor, 10, 10);
    editor.pointerMove({ x: 110, y: 12 });
    expect(editor.alignPreview).toHaveLength(2);
    click(editor, 110, 12);
    expect(editor.tool).toBe('select');
    expect(store.doc.sheets[sheetId]!.background!.rotation).toBeCloseTo(-1.1458, 3);

    editor.setTool('fit');
    click(editor, 8, 8);
    // A double click on the corner counts once: the tool waits for the other corner.
    click(editor, 8.5, 8.3);
    expect(editor.tool).toBe('fit');
    click(editor, 290, 203);
    const bg = store.doc.sheets[sheetId]!.background!;
    expect(bg.width).toBeGreaterThan(297);
    expect(editor.lastError).toBeUndefined();
  });
});
