import * as v from 'valibot';
import type {
  CableId,
  CableMark,
  ElementId,
  ImageId,
  JunctionId,
  MaskId,
  ProjectDoc,
  SheetId,
  SymbolDef,
  SymbolId,
  TerminalId,
  TextId,
  WireId,
} from '@cablewire/core';

// Shape checks for files. Unknown properties are stripped (and reported as warnings
// by the parser); referential integrity is checked afterwards by core's validate().

const id = <T extends string>() =>
  v.pipe(
    v.string(),
    v.minLength(1, 'atteso un identificativo non vuoto'),
    v.transform((s) => s as T),
  );
/** A table keyed by id; keys are plain strings in JSON, typed ids in the model. */
const table = <K extends string, S extends v.GenericSchema>(row: S) =>
  v.pipe(
    v.record(v.string(), row),
    v.transform((r) => r as Record<K, v.InferOutput<S>>),
  );
const num = v.pipe(v.number(), v.finite());
const point = v.object({ x: num, y: num });
const strings = v.record(v.string(), v.string());

const lineStyle = {
  lineWidth: v.exactOptional(v.pipe(num, v.minValue(0.05))),
  dash: v.exactOptional(v.picklist(['dashed', 'dashdot'])),
};

const primitive = v.variant('type', [
  v.object({ type: v.literal('line'), x1: num, y1: num, x2: num, y2: num, ...lineStyle }),
  v.object({
    type: v.literal('polyline'),
    points: v.array(point),
    closed: v.boolean(),
    filled: v.exactOptional(v.boolean()),
    ...lineStyle,
  }),
  v.object({
    type: v.literal('arc'),
    cx: num,
    cy: num,
    r: num,
    start: num,
    sweep: num,
    ...lineStyle,
  }),
  v.object({
    type: v.literal('circle'),
    cx: num,
    cy: num,
    r: num,
    filled: v.exactOptional(v.boolean()),
    ...lineStyle,
  }),
  v.object({
    type: v.literal('rect'),
    x: num,
    y: num,
    width: num,
    height: num,
    filled: v.exactOptional(v.boolean()),
    ...lineStyle,
  }),
  v.object({
    type: v.literal('text'),
    x: num,
    y: num,
    text: v.string(),
    size: num,
    anchor: v.exactOptional(v.picklist(['start', 'middle', 'end'])),
    rotation: v.exactOptional(v.picklist([0, 90, 180, 270])),
  }),
]);

const direction = v.picklist(['n', 'e', 's', 'w']);

export const symbolSchema = v.object({
  id: id<SymbolId>(),
  name: v.string(),
  category: v.string(),
  kind: v.picklist(['simple', 'master', 'slave', 'report', 'terminal', 'plc', 'titleblock']),
  graphics: v.array(primitive),
  terminals: v.array(
    v.object({ id: id<TerminalId>(), name: v.string(), x: num, y: num, dir: direction }),
  ),
  bridges: v.array(v.tuple([id<TerminalId>(), id<TerminalId>()])),
  defaultInfo: strings,
  version: v.pipe(v.number(), v.integer()),
  author: v.exactOptional(v.string()),
  license: v.exactOptional(v.string()),
  report: v.exactOptional(v.picklist(['in', 'out'])),
  contact: v.exactOptional(v.picklist(['no', 'nc', 'changeover', 'power'])),
  master: v.exactOptional(v.picklist(['coil', 'device'])),
  titleBlock: v.exactOptional(
    v.object({
      anchor: v.picklist(['corner', 'band']),
      width: v.pipe(num, v.minValue(1)),
      height: v.pipe(num, v.minValue(1)),
    }),
  ),
});

const xrefStyle = v.picklist(['table', 'contacts']);

const sheetText = v.object({
  id: id<TextId>(),
  sheetId: id<SheetId>(),
  x: num,
  y: num,
  text: v.string(),
  size: v.pipe(num, v.minValue(0.5)),
  anchor: v.exactOptional(v.picklist(['start', 'middle', 'end'])),
  rotation: v.exactOptional(v.picklist([0, 90, 180, 270])),
});

const gridStyle = v.object({
  colNumbers: v.exactOptional(v.boolean()),
  colStart: v.exactOptional(v.picklist([0, 1])),
  colIncludesBand: v.exactOptional(v.boolean()),
  rows: v.exactOptional(v.picklist(['letters', 'numbers', 'hidden'])),
  rowStart: v.exactOptional(v.picklist([0, 1])),
  rowIncludesBand: v.exactOptional(v.boolean()),
});

const sheet = v.object({
  id: id<SheetId>(),
  title: v.string(),
  size: v.picklist(['A4', 'A3', 'A2', 'A1', 'A0']),
  orientation: v.picklist(['landscape', 'portrait']),
  rows: v.pipe(v.number(), v.integer(), v.minValue(1)),
  cols: v.pipe(v.number(), v.integer(), v.minValue(1)),
  background: v.exactOptional(
    v.object({
      image: id<ImageId>(),
      x: num,
      y: num,
      width: v.pipe(num, v.gtValue(0)),
      height: v.pipe(num, v.gtValue(0)),
      rotation: v.exactOptional(num),
      transparency: v.exactOptional(v.pipe(num, v.minValue(0), v.maxValue(0.9))),
      hidden: v.exactOptional(v.boolean()),
    }),
  ),
  hideFrame: v.exactOptional(v.boolean()),
  fields: v.exactOptional(v.record(v.string(), v.string())),
  omitSameFields: v.exactOptional(v.boolean()),
  grid: v.exactOptional(gridStyle),
});

const image = v.object({
  id: id<ImageId>(),
  mime: v.picklist(['image/jpeg', 'image/png']),
  width: v.pipe(v.number(), v.integer(), v.minValue(1)),
  height: v.pipe(v.number(), v.integer(), v.minValue(1)),
  data: v.string(),
});

const mask = v.object({
  id: id<MaskId>(),
  sheetId: id<SheetId>(),
  points: v.pipe(v.array(point), v.minLength(3)),
});

const element = v.object({
  id: id<ElementId>(),
  sheetId: id<SheetId>(),
  symbolId: id<SymbolId>(),
  x: num,
  y: num,
  rotation: v.picklist([0, 90, 180, 270]),
  mirrored: v.boolean(),
  info: strings,
  link: v.exactOptional(id<ElementId>()),
  xrefOffset: v.exactOptional(num),
  xrefOffsetX: v.exactOptional(num),
  xrefStyle: v.exactOptional(xrefStyle),
  strip: v.exactOptional(v.string()),
  terminalNo: v.exactOptional(v.string()),
});

const junction = v.object({ id: id<JunctionId>(), sheetId: id<SheetId>(), x: num, y: num });

const numberMode = v.picklist(['each', 'once']);

const wireEnd = v.union([
  v.object({ element: id<ElementId>(), terminal: id<TerminalId>() }),
  v.object({ junction: id<JunctionId>() }),
]);

const wire = v.object({
  id: id<WireId>(),
  sheetId: id<SheetId>(),
  from: wireEnd,
  to: wireEnd,
  bends: v.array(point),
  props: v.object({
    number: v.exactOptional(v.string()),
    numberLocked: v.exactOptional(v.boolean()),
    section: v.exactOptional(v.string()),
    color: v.exactOptional(v.string()),
    width: v.exactOptional(v.pipe(num, v.minValue(0.05))),
    numberMode: v.exactOptional(numberMode),
  }),
});

const cable = v.object({
  id: id<CableId>(),
  label: v.string(),
  type: v.exactOptional(v.string()),
  section: v.exactOptional(v.string()),
  length: v.exactOptional(v.pipe(num, v.minValue(0))),
  numbered: v.exactOptional(v.boolean()),
  conductors: v.array(
    v.object({ id: v.string(), code: v.string(), wire: v.exactOptional(id<WireId>()) }),
  ),
  marks: v.pipe(
    v.record(v.string(), v.object({ at: num })),
    v.transform((r) => r as Partial<Record<SheetId, CableMark>>),
  ),
});

export const projectSchema = v.object({
  formatVersion: v.literal(1),
  meta: v.object({
    title: v.string(),
    author: v.string(),
    createdAt: v.string(),
    updatedAt: v.string(),
    fields: v.exactOptional(strings),
  }),
  settings: v.object({
    gridStep: v.pipe(num, v.minValue(0.1)),
    numbering: v.exactOptional(
      v.object({
        auto: v.boolean(),
        pattern: v.string(),
        start: v.pipe(v.number(), v.integer(), v.minValue(0)),
        sources: v.array(v.picklist(['plc', 'terminal', 'label'])),
        terminalStyle: v.exactOptional(v.picklist(['number', 'full'])),
        plcPattern: v.exactOptional(v.string()),
      }),
    ),
    wireNumberMode: v.exactOptional(numberMode),
    referencePattern: v.exactOptional(v.string()),
    masterRefPattern: v.exactOptional(v.string()),
    contactRefPattern: v.exactOptional(v.string()),
    sheetFields: v.exactOptional(
      v.array(v.object({ key: v.string(), label: v.string(), value: v.exactOptional(v.string()) })),
    ),
    omitSameSheetFields: v.exactOptional(v.boolean()),
    grid: v.exactOptional(gridStyle),
    showCredit: v.exactOptional(v.boolean()),
    bindingMargin: v.exactOptional(
      v.object({
        side: v.picklist(['left', 'right', 'top', 'bottom']),
        width: v.pipe(num, v.minValue(0)),
      }),
    ),
    titleBlock: v.exactOptional(id<SymbolId>()),
    showXref: v.exactOptional(v.boolean()),
    terminalStrips: v.exactOptional(
      v.array(
        v.object({
          id: v.string(),
          mode: v.picklist(['sheet', 'custom']),
          name: v.exactOptional(v.string()),
          sheetId: v.exactOptional(id<SheetId>()),
        }),
      ),
    ),
    stripPattern: v.exactOptional(v.string()),
    cablePattern: v.exactOptional(v.string()),
    deviceFields: v.exactOptional(
      v.array(
        v.object({
          key: v.string(),
          label: v.string(),
          inTables: v.exactOptional(v.boolean()),
        }),
      ),
    ),
    xrefStyles: v.exactOptional(
      v.object({ coil: v.exactOptional(xrefStyle), device: v.exactOptional(xrefStyle) }),
    ),
  }),
  sheetOrder: v.array(id<SheetId>()),
  sheets: table<SheetId, typeof sheet>(sheet),
  symbols: table<SymbolId, typeof symbolSchema>(symbolSchema),
  elements: table<ElementId, typeof element>(element),
  wires: table<WireId, typeof wire>(wire),
  junctions: table<JunctionId, typeof junction>(junction),
  // Missing in files written before free texts existed.
  texts: v.optional(table<TextId, typeof sheetText>(sheetText), {}),
  // Missing in files written before cables existed.
  cables: v.optional(table<CableId, typeof cable>(cable), {}),
  // Missing in files written before backgrounds existed.
  images: v.optional(table<ImageId, typeof image>(image), {}),
  masks: v.optional(table<MaskId, typeof mask>(mask), {}),
});

// Compile-time guarantee that the schemas produce exactly core's types.
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
const symbolMatches: Same<v.InferOutput<typeof symbolSchema>, SymbolDef> = true;
const projectMatches: Same<v.InferOutput<typeof projectSchema>, ProjectDoc> = true;
void symbolMatches;
void projectMatches;
