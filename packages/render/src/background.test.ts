import { describe, expect, it } from 'vitest';
import {
  addMask,
  createStore,
  createEmptyProject,
  importSheets,
  setBackground,
} from '@cablewire/core';
import type { SheetId } from '@cablewire/core';
import { buildScene } from './build.ts';
import { nodeToSvg, toSvgString } from './svg-string.ts';

const page = { mime: 'image/jpeg' as const, width: 10, height: 7, data: 'QUJD' };

function project() {
  const store = createStore(createEmptyProject('Prova'));
  const sheetId = 'p1' as SheetId;
  const format = { size: 'A3' as const, orientation: 'landscape' as const, rows: 6, cols: 10 };
  const r = store.run(importSheets, {
    pages: [{ sheetId, title: 'Pagina 1', format, image: page }],
  });
  if (!r.ok) throw new Error(r.error.message);
  return { store, sheetId };
}

describe('sheet backgrounds in the scene', () => {
  it('draws the page under masks and a faint frame, printed opaque', () => {
    const { store, sheetId } = project();
    const square = [
      { x: 10, y: 10 },
      { x: 40, y: 10 },
      { x: 40, y: 30 },
    ];
    store.run(addMask, { sheetId, points: square });
    store.run(setBackground, { sheetId, set: { rotation: 1.5, transparency: 0.7 } });
    const scene = buildScene(store.doc, sheetId);
    expect(scene.items.map((i) => i.layer)).toEqual(['background', 'masks', 'frame']);
    const [bg, mask, frame] = scene.items.map((i) => i.node);

    const screen = nodeToSvg(bg!, { screen: true });
    expect(screen).toContain('href="data:image/jpeg;base64,QUJD"');
    expect(screen).toContain('transform="rotate(1.5 210 148.5)"');
    expect(screen).toContain('opacity="0.3"');
    expect(nodeToSvg(bg!)).not.toContain('opacity');

    expect(nodeToSvg(mask!)).toBe('<g><path d="M10 10L40 10L40 30Z" class="cw-mask"/></g>');
    expect(nodeToSvg(mask!, { screen: true })).toContain('cw-mask-outline');
    // CableWire's frame: a guide on screen, not in prints.
    expect(nodeToSvg(frame!)).toBe('');
    expect(nodeToSvg(frame!, { screen: true })).toContain('cw-frame-hidden');
    expect(toSvgString(scene)).toContain('<image');
  });

  it('keeps the same background node between versions, hides it on screen only', () => {
    const { store, sheetId } = project();
    const before = buildScene(store.doc, sheetId).items[0]!.node;
    store.run(addMask, {
      sheetId,
      points: [
        { x: 0, y: 0 },
        { x: 5, y: 0 },
        { x: 5, y: 5 },
      ],
    });
    expect(buildScene(store.doc, sheetId).items[0]!.node).toBe(before);
    store.run(setBackground, { sheetId, set: { hidden: true } });
    const hidden = buildScene(store.doc, sheetId).items[0]!.node;
    expect(nodeToSvg(hidden, { screen: true })).toBe('');
    expect(nodeToSvg(hidden)).toContain('<image');
  });
});
