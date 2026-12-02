import {
  boundsOfPoints,
  cableMarkLayout,
  cableSheets,
  distanceToSegment,
  elementBounds,
  endPosition,
  textLayout,
  xrefLayout,
} from '@cablewire/core';
import type { Bounds, ElementId, Mask, Point, ProjectDoc, SheetId, Wire } from '@cablewire/core';

// Kept here too for existing users; it lives in core (the PDF and the scene need it).
export { elementBounds } from '@cablewire/core';

/** Item keys, the same used by the sheet scene. */
export const elementKey = (id: string) => `element:${id}`;
export const wireKey = (id: string) => `wire:${id}`;
export const junctionKey = (id: string) => `junction:${id}`;
export const textKey = (id: string) => `text:${id}`;
export const cableKey = (id: string) => `cable:${id}`;
export const maskKey = (id: string) => `mask:${id}`;

export type ParsedKey = {
  kind: 'element' | 'wire' | 'junction' | 'text' | 'cable' | 'mask';
  id: string;
};

export function parseItemKey(key: string): ParsedKey | undefined {
  const i = key.indexOf(':');
  const kind = key.slice(0, i);
  if (
    kind === 'element' ||
    kind === 'wire' ||
    kind === 'junction' ||
    kind === 'text' ||
    kind === 'cable' ||
    kind === 'mask'
  )
    return { kind, id: key.slice(i + 1) };
  return undefined;
}

/** Points of a wire from start to end, or undefined if an end does not resolve. */
export function wirePath(doc: ProjectDoc, wire: Wire): Point[] | undefined {
  const a = endPosition(doc, wire.from);
  const b = endPosition(doc, wire.to);
  return a && b ? [a, ...wire.bends, b] : undefined;
}

export function distanceToPath(p: Point, path: readonly Point[]): number {
  let best = Infinity;
  for (let i = 0; i < path.length - 1; i++)
    best = Math.min(best, distanceToSegment(p, path[i]!, path[i + 1]!));
  return best;
}

const inside = (p: Point, b: Bounds, margin: number) =>
  p.x >= b.minX - margin &&
  p.x <= b.maxX + margin &&
  p.y >= b.minY - margin &&
  p.y <= b.maxY + margin;

/**
 * Topmost item under `p` on a sheet: junctions, then wires, then elements (texts
 * of elements are not part of their box yet).
 */
export function hitSheet(
  doc: ProjectDoc,
  sheetId: SheetId,
  p: Point,
  tolerance: number,
): string | undefined {
  for (const j of Object.values(doc.junctions)) {
    if (j.sheetId === sheetId && Math.hypot(p.x - j.x, p.y - j.y) <= tolerance)
      return junctionKey(j.id);
  }
  for (const w of Object.values(doc.wires)) {
    if (w.sheetId !== sheetId) continue;
    const path = wirePath(doc, w);
    if (path && distanceToPath(p, path) <= tolerance) return wireKey(w.id);
  }
  const cable = hitCableMark(doc, sheetId, p, tolerance);
  if (cable) return cableKey(cable);
  for (const t of Object.values(doc.texts)) {
    if (t.sheetId === sheetId && inside(p, textLayout(doc, t).bounds, tolerance)) {
      return textKey(t.id);
    }
  }
  const elements = Object.values(doc.elements).filter((e) => e.sheetId === sheetId);
  for (let i = elements.length - 1; i >= 0; i--) {
    const e = elements[i]!;
    const symbol = doc.symbols[e.symbolId];
    if (symbol && inside(p, elementBounds(e, symbol), tolerance)) return elementKey(e.id);
  }
  // Masks by their outline only: clicks inside them stay free for drawing and selecting.
  for (const m of Object.values(doc.masks)) {
    if (m.sheetId === sheetId && distanceToPath(p, maskOutline(m)) <= tolerance) {
      return maskKey(m.id);
    }
  }
  return undefined;
}

/** A mask's outline as a closed path. */
export function maskOutline(mask: Mask): Point[] {
  return [...mask.points, mask.points[0]!];
}

/** The cable whose mark (line or label) is under `p`; on a wire, the wire wins. */
export function hitCableMark(
  doc: ProjectDoc,
  sheetId: SheetId,
  p: Point,
  tolerance: number,
): string | undefined {
  for (const cable of Object.values(doc.cables)) {
    if (!cableSheets(doc, cable).includes(sheetId)) continue;
    const layout = cableMarkLayout(doc, cable, sheetId);
    if (!layout) continue;
    const { line, label } = layout;
    if (distanceToSegment(p, { x: line.x1, y: line.y1 }, { x: line.x2, y: line.y2 }) <= tolerance) {
      return cable.id;
    }
    // Label: about 0.6 of the height per character, centred on its line.
    const box = {
      minX: label.x,
      maxX: label.x + label.text.length * CABLE_LABEL_SIZE * 0.6,
      minY: label.y - CABLE_LABEL_SIZE / 2,
      maxY: label.y + CABLE_LABEL_SIZE / 2,
    };
    if (inside(p, box, tolerance)) return cable.id;
  }
  return undefined;
}
const CABLE_LABEL_SIZE = 2.5;

/** The coil whose contact table is under `p`, if any (tables lie over the drawing). */
export function hitXref(
  doc: ProjectDoc,
  sheetId: SheetId,
  p: Point,
  tolerance: number,
): ElementId | undefined {
  for (const e of Object.values(doc.elements)) {
    if (e.sheetId !== sheetId) continue;
    const layout = xrefLayout(doc, e);
    if (layout && inside(p, layout.box, tolerance)) return e.id;
  }
  return undefined;
}

/** Items of a sheet entirely inside a rectangle. */
export function itemsInside(doc: ProjectDoc, sheetId: SheetId, rect: Bounds): string[] {
  const contained = (b: Bounds) =>
    b.minX >= rect.minX && b.maxX <= rect.maxX && b.minY >= rect.minY && b.maxY <= rect.maxY;
  const keys: string[] = [];
  for (const e of Object.values(doc.elements)) {
    const symbol = doc.symbols[e.symbolId];
    if (e.sheetId === sheetId && symbol && contained(elementBounds(e, symbol)))
      keys.push(elementKey(e.id));
  }
  for (const t of Object.values(doc.texts)) {
    if (t.sheetId === sheetId && contained(textLayout(doc, t).bounds)) keys.push(textKey(t.id));
  }
  for (const j of Object.values(doc.junctions)) {
    if (j.sheetId === sheetId && contained({ minX: j.x, maxX: j.x, minY: j.y, maxY: j.y })) {
      keys.push(junctionKey(j.id));
    }
  }
  for (const m of Object.values(doc.masks)) {
    const b = m.sheetId === sheetId ? boundsOfPoints(m.points) : undefined;
    if (b && contained(b)) keys.push(maskKey(m.id));
  }
  for (const w of Object.values(doc.wires)) {
    const path = w.sheetId === sheetId ? wirePath(doc, w) : undefined;
    const b = path && boundsOfPoints(path);
    if (b && contained(b)) keys.push(wireKey(w.id));
  }
  return keys;
}
