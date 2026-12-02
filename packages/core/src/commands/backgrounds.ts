import { defineCommand, fail, ok } from '../command.ts';
import type { ImageId, MaskId, SheetId } from '../ids.ts';
import { newId } from '../ids.ts';
import type {
  ImageAsset,
  Point,
  ProjectDoc,
  Sheet,
  SheetBackground,
  SheetFormat,
} from '../model.ts';
import { createSheet } from '../model.ts';
import type { Op, Patch } from '../ops.ts';
import { del, meta, patch, put } from '../ops.ts';
import type { Rect } from '../sheet.ts';
import { sheetDimensions, sheetLayout } from '../sheet.ts';

/** Transparency of a background on screen when the sheet does not say. */
export const DEFAULT_BACKGROUND_TRANSPARENCY = 0.5;
export const MAX_BACKGROUND_TRANSPARENCY = 0.9;

/** The whole paper of a sheet, where an imported page lies at first. */
export function fullPage(sheet: Sheet): Rect {
  return { x: 0, y: 0, ...sheetDimensions(sheet) };
}

/** The image of a sheet's background when no other sheet uses it (to delete with it). */
export function unusedImage(doc: ProjectDoc, sheetId: SheetId): ImageId | undefined {
  const image = doc.sheets[sheetId]?.background?.image;
  if (!image) return undefined;
  const elsewhere = Object.values(doc.sheets).some(
    (s) => s.id !== sheetId && s.background?.image === image,
  );
  return elsewhere ? undefined : image;
}

function turn(p: Point, deg: number): Point {
  const r = (deg * Math.PI) / 180;
  const c = Math.cos(r);
  const s = Math.sin(r);
  return { x: p.x * c - p.y * s, y: p.x * s + p.y * c };
}

/** Angle in (-180, 180], or undefined for none. */
function normalized(deg: number): number | undefined {
  let a = deg % 360;
  if (a > 180) a -= 360;
  if (a <= -180) a += 360;
  return Math.abs(a) < 1e-9 ? undefined : Math.round(a * 1e4) / 1e4;
}

/** Where a point of the sheet falls on the background, as fractions of its width and height. */
export function backgroundFraction(bg: SheetBackground, p: Point): Point {
  const c = { x: bg.x + bg.width / 2, y: bg.y + bg.height / 2 };
  const d = turn({ x: p.x - c.x, y: p.y - c.y }, -(bg.rotation ?? 0));
  return { x: (c.x + d.x - bg.x) / bg.width, y: (c.y + d.y - bg.y) / bg.height };
}

/** One page of an imported PDF: its picture and the format of the sheet it becomes. */
export interface ImportedPage {
  sheetId?: SheetId;
  title: string;
  format: SheetFormat;
  image: Omit<ImageAsset, 'id'>;
}

/** Adds a sheet for each page, with the page as background and CableWire's frame hidden. */
export const importSheets = defineCommand<{ pages: readonly ImportedPage[]; index?: number }>(
  'Importa PDF',
  (doc, { pages, index = doc.sheetOrder.length }) => {
    if (!pages.length) return fail('empty', 'Nessuna pagina da importare');
    const ops: Op[] = [];
    const ids: SheetId[] = [];
    for (const page of pages) {
      const id = page.sheetId ?? newId<'sheet'>();
      if (doc.sheets[id]) return fail('exists', 'A sheet with this id already exists');
      const image: ImageAsset = { ...page.image, id: newId<'image'>() };
      const sheet = createSheet(page.title, id, page.format);
      sheet.background = { image: image.id, ...fullPage(sheet) };
      sheet.hideFrame = true;
      ops.push(put('images', image), put('sheets', sheet));
      ids.push(id);
    }
    const sheetOrder = [...doc.sheetOrder];
    sheetOrder.splice(index, 0, ...ids);
    ops.push(meta({ sheetOrder }));
    return ok(ops);
  },
);

/** Changes a sheet's background; a field set to `undefined` goes back to its default. */
export const setBackground = defineCommand<{ sheetId: SheetId; set: Patch<SheetBackground> }>(
  'Modifica sfondo',
  (doc, { sheetId, set }) => {
    const bg = doc.sheets[sheetId]?.background;
    if (!bg) return fail('not-found', 'Il foglio non ha uno sfondo');
    const next: Record<string, unknown> = { ...bg };
    for (const [key, value] of Object.entries(set)) {
      if (value === undefined) delete next[key];
      else next[key] = value;
    }
    const t = next['transparency'];
    if (typeof t === 'number' && !(t >= 0 && t <= MAX_BACKGROUND_TRANSPARENCY))
      return fail('invalid', 'Trasparenza non valida');
    return ok([patch('sheets', sheetId, { background: next as unknown as SheetBackground })]);
  },
);

/** Removes a sheet's background (and its image if no other sheet uses it). */
export const removeBackground = defineCommand<{ sheetId: SheetId }>(
  'Rimuovi sfondo',
  (doc, { sheetId }) => {
    if (!doc.sheets[sheetId]?.background) return fail('not-found', 'Il foglio non ha uno sfondo');
    const image = unusedImage(doc, sheetId);
    return ok([
      patch('sheets', sheetId, { background: undefined, hideFrame: undefined }),
      ...(image ? [del('images', image)] : []),
    ]);
  },
);

/** Puts the background back on the whole paper, not turned. */
export const resetBackground = defineCommand<{ sheetId: SheetId }>(
  'Ripristina sfondo',
  (doc, { sheetId }) => {
    const sheet = doc.sheets[sheetId];
    if (!sheet?.background) return fail('not-found', 'Il foglio non ha uno sfondo');
    const background = { ...sheet.background, ...fullPage(sheet) };
    delete background.rotation;
    return ok([patch('sheets', sheetId, { background })]);
  },
);

/**
 * Turns the background so that the line from `from` to `to` (two points clicked on a
 * line that should be horizontal or vertical) becomes so.
 */
export const straightenBackground = defineCommand<{ sheetId: SheetId; from: Point; to: Point }>(
  'Raddrizza sfondo',
  (doc, { sheetId, from, to }) => {
    const bg = doc.sheets[sheetId]?.background;
    if (!bg) return fail('not-found', 'Il foglio non ha uno sfondo');
    if (Math.hypot(to.x - from.x, to.y - from.y) < 1) return fail('invalid', 'Punti troppo vicini');
    const angle = (Math.atan2(to.y - from.y, to.x - from.x) * 180) / Math.PI;
    const off = angle - 90 * Math.round(angle / 90);
    const background = { ...bg };
    const rotation = normalized((bg.rotation ?? 0) - off);
    if (rotation === undefined) delete background.rotation;
    else background.rotation = rotation;
    return ok([patch('sheets', sheetId, { background })]);
  },
);

/**
 * Moves and scales the background so that two opposite corners of the original frame,
 * clicked on it, land on the corners of CableWire's frame nearest to them.
 */
export const fitBackground = defineCommand<{ sheetId: SheetId; points: [Point, Point] }>(
  'Adatta sfondo alla cornice',
  (doc, { sheetId, points: [p1, p2] }) => {
    const sheet = doc.sheets[sheetId];
    const bg = sheet?.background;
    if (!sheet || !bg) return fail('not-found', 'Il foglio non ha uno sfondo');
    const { frame } = sheetLayout(sheet);
    const corners = [
      { x: frame.x, y: frame.y },
      { x: frame.x + frame.width, y: frame.y },
      { x: frame.x + frame.width, y: frame.y + frame.height },
      { x: frame.x, y: frame.y + frame.height },
    ];
    const nearest = corners.reduce(
      (best, c, i) =>
        Math.hypot(c.x - p1.x, c.y - p1.y) <
        Math.hypot(corners[best]!.x - p1.x, corners[best]!.y - p1.y)
          ? i
          : best,
      0,
    );
    const q1 = corners[nearest]!;
    const q2 = corners[(nearest + 2) % 4]!;
    const f1 = backgroundFraction(bg, p1);
    const f2 = backgroundFraction(bg, p2);
    const R = bg.rotation ?? 0;
    const d = turn({ x: q2.x - q1.x, y: q2.y - q1.y }, -R);
    const width = d.x / (f2.x - f1.x);
    const height = d.y / (f2.y - f1.y);
    // Opposite corners lie far apart on the picture; two clicks close together (a double
    // click, a drag) would blow the background up hugely. A frame never needs more than
    // doubling or halving the picture either.
    const apart = Math.abs(f2.x - f1.x) >= 0.3 && Math.abs(f2.y - f1.y) >= 0.3;
    const sane =
      width > 0 &&
      height > 0 &&
      width / bg.width >= 0.5 &&
      width / bg.width <= 2 &&
      height / bg.height >= 0.5 &&
      height / bg.height <= 2;
    if (!apart || !sane)
      return fail(
        'invalid',
        'Sfondo non adattato: clicca su due angoli opposti della cornice originale (in alto a sinistra e in basso a destra, o viceversa).',
      );
    const shift = turn({ x: (f1.x - 0.5) * width, y: (f1.y - 0.5) * height }, R);
    const c = { x: q1.x - shift.x, y: q1.y - shift.y };
    const round = (v: number) => Math.round(v * 1000) / 1000;
    const background = {
      ...bg,
      x: round(c.x - width / 2),
      y: round(c.y - height / 2),
      width: round(width),
      height: round(height),
    };
    return ok([patch('sheets', sheetId, { background })]);
  },
);

/** Adds a white polygon hiding part of the background (at least 3 points). */
export const addMask = defineCommand<{ id?: MaskId; sheetId: SheetId; points: readonly Point[] }>(
  'Inserisci copertura',
  (doc, { id = newId<'mask'>(), sheetId, points }) => {
    if (!doc.sheets[sheetId]) return fail('not-found', 'Sheet not found');
    if (doc.masks[id]) return fail('exists', 'A mask with this id already exists');
    if (points.length < 3) return fail('invalid', 'Una copertura ha almeno 3 punti');
    return ok([put('masks', { id, sheetId, points: points.map((p) => ({ ...p })) })]);
  },
);

/** Changes the points of a mask. */
export const updateMask = defineCommand<{ id: MaskId; points: readonly Point[] }>(
  'Modifica copertura',
  (doc, { id, points }) => {
    if (!doc.masks[id]) return fail('not-found', 'Mask not found');
    if (points.length < 3) return fail('invalid', 'Una copertura ha almeno 3 punti');
    return ok([patch('masks', id, { points: points.map((p) => ({ ...p })) })]);
  },
);
