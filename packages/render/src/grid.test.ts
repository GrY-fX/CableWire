import { describe, expect, it } from 'vitest';
import { createEmptyProject } from '@cablewire/core';
import type { GridStyle, ProjectDoc } from '@cablewire/core';
import type { SceneNode } from './scene.ts';
import { buildFrame } from './sheet.ts';

const texts = (node: SceneNode): string[] =>
  node.kind === 'text' ? [node.text] : node.kind === 'group' ? node.children.flatMap(texts) : [];

function frameTexts(grid: GridStyle): string[] {
  const doc: ProjectDoc = createEmptyProject('t');
  doc.settings = { ...doc.settings, grid, showCredit: false };
  const sheet = doc.sheets[doc.sheetOrder[0]!]!;
  return texts(buildFrame(doc, sheet)).filter((t) => /^[0-9A-Z]{1,2}$/.test(t));
}

describe('frame with a custom grid', () => {
  it('writes the chosen column numbers and row names', () => {
    expect(frameTexts({}).slice(0, 3)).toEqual(['1', '2', '3']);
    const t = frameTexts({ colStart: 0, rows: 'numbers', rowStart: 0 });
    expect(t.slice(0, 2)).toEqual(['0', '1']);
    expect(t.slice(10, 12)).toEqual(['0', '1']);
  });

  it('leaves out hidden bands', () => {
    // The last "1" is the sheet number in the title block.
    expect(frameTexts({ colNumbers: false })).toEqual(['A', 'B', 'C', 'D', 'E', 'F', '1']);
    expect(frameTexts({ colNumbers: false, rows: 'hidden' })).toEqual(['1']);
  });
});
