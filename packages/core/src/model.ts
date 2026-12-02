import { newId } from './ids.ts';
import type {
  CableId,
  ElementId,
  ImageId,
  JunctionId,
  MaskId,
  SheetId,
  SymbolId,
  TerminalId,
  TextId,
  WireId,
} from './ids.ts';

/** Coordinates are millimetres, origin top-left, Y pointing down (as in SVG). */
export interface Point {
  x: number;
  y: number;
}

export type Rotation = 0 | 90 | 180 | 270;
export type Direction = 'n' | 'e' | 's' | 'w';

export type SheetSize = 'A4' | 'A3' | 'A2' | 'A1' | 'A0';

export interface Sheet {
  id: SheetId;
  title: string;
  size: SheetSize;
  orientation: 'landscape' | 'portrait';
  /** Grid used for cross references (columns 1..n, rows A..). */
  rows: number;
  cols: number;
  /** A scanned or imported page drawn under everything (see docs/scan-background-design.md). */
  background?: SheetBackground;
  /** Hides CableWire's frame and title block (the background has its own); the grid stays. */
  hideFrame?: boolean;
  /** Values of the project's sheet properties for this sheet (see ProjectSettings.sheetFields). */
  fields?: Record<string, string>;
  /** Omits optional parts `[...]` of references equal on both sheets; the project's choice when missing. */
  omitSameFields?: boolean;
  /** This sheet's own reference grid style, instead of the project's. */
  grid?: GridStyle;
}

/**
 * How the reference grid is numbered and drawn (docs/reference-grid-design.md);
 * missing fields keep today's frame: columns from 1, rows A, B, C…, both bands shown.
 */
export interface GridStyle {
  /** Column numbers in their band on top; false removes the band. */
  colNumbers?: boolean;
  colStart?: 0 | 1;
  /** The first column starts at the frame's edge, the row band inside it. */
  colIncludesBand?: boolean;
  /** Row names in their band on the left: letters, numbers, or no band. */
  rows?: 'letters' | 'numbers' | 'hidden';
  /** First row number (with numbers; letters always start from A). */
  rowStart?: 0 | 1;
  /** The first row starts at the frame's top edge, the column band inside it. */
  rowIncludesBand?: boolean;
}

/**
 * Where a sheet's background image lies: its rectangle in mm before turning, and a
 * turn in degrees (clockwise) around the rectangle's centre.
 */
export interface SheetBackground {
  image: ImageId;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation?: number;
  /** Transparency on screen only, 0..0.9; 0.5 when missing. Prints are always opaque. */
  transparency?: number;
  /** Not shown on screen (still printed). */
  hidden?: boolean;
}

/** An image stored in the project, e.g. a page of an imported PDF. */
export interface ImageAsset {
  id: ImageId;
  mime: 'image/jpeg' | 'image/png';
  /** Size in pixels. */
  width: number;
  height: number;
  /** Base64 data, without the `data:` prefix. */
  data: string;
}

/** A white polygon hiding part of a sheet's background (a rectangle has 4 points). */
export interface Mask {
  id: MaskId;
  sheetId: SheetId;
  points: Point[];
}

/** How the outline of a shape is drawn; a solid 0.25 mm line when missing. */
export interface LineStyle {
  /** Line width in mm (the same widths as wires). */
  lineWidth?: number;
  /** Dashed, or dash-dot (axis line, mechanical link between contacts). */
  dash?: 'dashed' | 'dashdot';
}

export type Primitive =
  | ({ type: 'line'; x1: number; y1: number; x2: number; y2: number } & LineStyle)
  | ({ type: 'polyline'; points: Point[]; closed: boolean; filled?: boolean } & LineStyle)
  /** Angles in degrees, clockwise from the positive X axis. */
  | ({ type: 'arc'; cx: number; cy: number; r: number; start: number; sweep: number } & LineStyle)
  | ({ type: 'circle'; cx: number; cy: number; r: number; filled?: boolean } & LineStyle)
  | ({
      type: 'rect';
      x: number;
      y: number;
      width: number;
      height: number;
      filled?: boolean;
    } & LineStyle)
  /**
   * (x, y) is the anchor point, vertically centred. `{field}` placeholders are replaced
   * with the element's info values when drawn.
   */
  | {
      type: 'text';
      x: number;
      y: number;
      text: string;
      size: number;
      anchor?: 'start' | 'middle' | 'end';
      /** Clockwise turn; drawn kept readable (see readableText). */
      rotation?: Rotation;
    };

export interface SymbolTerminal {
  id: TerminalId;
  name: string;
  /** Position relative to the symbol's insertion point. */
  x: number;
  y: number;
  /** Side the wire leaves from. */
  dir: Direction;
}

export type SymbolKind =
  'simple' | 'master' | 'slave' | 'report' | 'terminal' | 'plc' | 'titleblock';

export interface SymbolDef {
  id: SymbolId;
  name: string;
  category: string;
  kind: SymbolKind;
  graphics: Primitive[];
  terminals: SymbolTerminal[];
  /** Pairs of terminals that are internally the same potential (e.g. feed-through terminal). */
  bridges: [TerminalId, TerminalId][];
  defaultInfo: Record<string, string>;
  version: number;
  author?: string;
  /** SPDX identifier, e.g. `CC0-1.0`. */
  license?: string;
  /** Sheet references (kind `report`): incoming or outgoing; links join one of each. */
  report?: 'in' | 'out';
  /** Contacts (kind `slave`): normally open, normally closed, changeover or power. */
  contact?: ContactType;
  /** Masters: a coil or a command device (breaker, switch...); coil when missing. */
  master?: MasterType;
  /**
   * Title blocks (kind `titleblock`): where and how big. Graphics are relative to the
   * block's top-left corner. A `band` spans the frame's width, drawn for `width`.
   */
  titleBlock?: TitleBlockLayout;
}

export interface TitleBlockLayout {
  anchor: 'corner' | 'band';
  width: number;
  height: number;
}

export type ContactType = 'no' | 'nc' | 'changeover' | 'power';
export type MasterType = 'coil' | 'device';
/** How a master shows its contacts: an NA | NC table, or the contacts drawn small. */
export type XrefStyle = 'table' | 'contacts';

export interface Element {
  id: ElementId;
  sheetId: SheetId;
  symbolId: SymbolId;
  x: number;
  y: number;
  rotation: Rotation;
  mirrored: boolean;
  /** Free fields: label, function, location, plc_address, ... */
  info: Record<string, string>;
  /** Partner element for sheet references and master/slave links. */
  link?: ElementId;
  /**
   * Masters: vertical shift of the contacts (table or drawn) from their default place,
   * in mm. A table always stays centred on the master's X axis.
   */
  xrefOffset?: number;
  /** Masters with drawn contacts: horizontal shift from their place on the right, in mm. */
  xrefOffsetX?: number;
  /** Masters: style of the contacts, instead of the project's for this kind of master. */
  xrefStyle?: XrefStyle;
  /** Terminals: id of their terminal strip (see ProjectSettings.terminalStrips). */
  strip?: string;
  /** Terminals: number within the strip (text: `PE` or `5a` are allowed). */
  terminalNo?: string;
}

export interface Junction {
  id: JunctionId;
  sheetId: SheetId;
  x: number;
  y: number;
}

/** A free text on a sheet (notes, legends); may span lines and use placeholders. */
export interface SheetText {
  id: TextId;
  sheetId: SheetId;
  /** Point of the first line, vertically centred (as symbol texts). */
  x: number;
  y: number;
  /** Text; `\n` starts a new line. */
  text: string;
  /** Height in mm. */
  size: number;
  anchor?: 'start' | 'middle' | 'end';
  /** Clockwise turn; drawn kept readable. */
  rotation?: Rotation;
}

export type WireEnd = { element: ElementId; terminal: TerminalId } | { junction: JunctionId };

export interface WireProps {
  number?: string;
  numberLocked?: boolean;
  section?: string;
  /** Colour code (IEC 60757, e.g. BU); known codes also colour the drawing. */
  color?: string;
  /** Line width in mm; 0.25 when missing. */
  width?: number;
  /** Where the potential shows its number; the project's choice when missing. */
  numberMode?: WireNumberMode;
}

/** A potential's number on each of its wires, or once per sheet (on its longest wire). */
export type WireNumberMode = 'each' | 'once';

export interface Wire {
  id: WireId;
  sheetId: SheetId;
  from: WireEnd;
  to: WireEnd;
  /** Intermediate bend points; the wire is drawn from → bends → to. */
  bends: Point[];
  props: WireProps;
}

/** A conductor of a cable: its colour code or number, and the wire it carries. */
export interface Conductor {
  id: string;
  /** Colour code (IEC 60757, e.g. BN, GNYE) or number ("1", "2"...). */
  code: string;
  /** The wire in this conductor; missing for a spare conductor. */
  wire?: WireId;
}

/** Where a cable's mark crosses its wires on a sheet: y for vertical wires, x for horizontal. */
export interface CableMark {
  at: number;
}

/** Several wires gathered in one cable, each in a conductor. */
export interface Cable {
  id: CableId;
  /** E.g. W1; automatic from DEFAULT_CABLE_PATTERN. */
  label: string;
  /** Commercial type, e.g. FG16OR16. */
  type?: string;
  /** Cross-section of the conductors in mm², as written (e.g. "2,5"). */
  section?: string;
  /** Length in metres. */
  length?: number;
  /** Numbered conductors instead of coloured ones. */
  numbered?: boolean;
  conductors: Conductor[];
  /** The mark on each sheet where the cable has wires; placed automatically when missing. */
  marks: Partial<Record<SheetId, CableMark>>;
}

export interface ProjectMeta {
  title: string;
  author: string;
  createdAt: string;
  updatedAt: string;
  /** Fields shown in the title block: client, job, revision… and free ones. */
  fields?: Record<string, string>;
}

/** Where a potential's number can come from, before falling back to the pattern. */
export type NumberSource = 'plc' | 'terminal' | 'label';

export interface NumberingSettings {
  /** Number new potentials as soon as they are drawn. */
  auto: boolean;
  /** E.g. `{foglio}.{n:2}`; must contain `{n}`. */
  pattern: string;
  /** First value of the counter. */
  start: number;
  /** Sources in priority order (empty: pattern only). */
  sources: NumberSource[];
  /** Terminal source: `number` takes what follows the last ":" of the label (X1:5 → 5). */
  terminalStyle?: 'number' | 'full';
  /**
   * PLC cards (symbols of kind `plc`): address of a wire on a numbered terminal, from the
   * card's byte (its PLC address field) and the terminal name, e.g. `{byte}.{morsetto}`.
   */
  plcPattern?: string;
}

export const DEFAULT_NUMBERING: NumberingSettings = {
  auto: true,
  pattern: '{foglio}.{n:2}',
  start: 1,
  sources: ['plc'],
  terminalStyle: 'number',
  plcPattern: '{byte}.{morsetto}',
};

/**
 * A terminal strip: named from the project's pattern on its sheet (`sheet`), or with
 * a name of its own usable on every sheet (`custom`).
 */
export interface TerminalStrip {
  id: string;
  mode: 'sheet' | 'custom';
  /** Custom strips: their name. */
  name?: string;
  /** Sheet strips: the sheet they belong to. */
  sheetId?: SheetId;
}

export interface BindingMargin {
  side: 'left' | 'right' | 'top' | 'bottom';
  /** Width of the strip in mm. */
  width: number;
}

export interface ProjectSettings {
  /** Snap grid step in millimetres. */
  gridStep: number;
  /** Wire numbering; missing in older files, see getNumbering(). */
  numbering?: NumberingSettings;
  /** Where potentials show their number; `each` when missing. */
  wireNumberMode?: WireNumberMode;
  /**
   * Text next to a sheet reference telling where the wire continues, e.g.
   * `→ {foglio}.{colonna}`; see DEFAULT_REFERENCE_PATTERN.
   */
  referencePattern?: string;
  /**
   * Text next to a contact telling where its coil is, e.g. `/{foglio}.{colonna}`;
   * see DEFAULT_MASTER_REF_PATTERN.
   */
  masterRefPattern?: string;
  /**
   * Reference of each contact in a coil's contact table, e.g. `{foglio}.{colonna}`;
   * see DEFAULT_CONTACT_REF_PATTERN.
   */
  contactRefPattern?: string;
  /** Properties every sheet has (e.g. Zona), usable as `{key}` in references, title blocks, labels. */
  sheetFields?: SheetField[];
  /** Omits optional parts `[...]` of references equal on both sheets (off: shown always). */
  omitSameSheetFields?: boolean;
  /** Reference grid style of the sheets that have none of their own. */
  grid?: GridStyle;
  /** Small "made with CableWire" line under the frame; shown unless set to false. */
  showCredit?: boolean;
  /**
   * PDF export: white strip on one side of every page (e.g. for ring binders); the
   * sheet is scaled down to keep the paper size.
   */
  bindingMargin?: BindingMargin;
  /** Title block of the sheets: id of a `titleblock` symbol of the project. */
  titleBlock?: SymbolId;
  /** Contacts of masters (table or drawn); shown unless set to false. */
  showXref?: boolean;
  /** Style of the contacts per kind of master; see DEFAULT_XREF_STYLES. */
  xrefStyles?: Partial<Record<MasterType, XrefStyle>>;
  /** Terminal strips, in order of creation. */
  terminalStrips?: TerminalStrip[];
  /** Name of strips that belong to a sheet, e.g. `{foglio}X{n}`; see DEFAULT_STRIP_PATTERN. */
  stripPattern?: string;
  /** Label of new cables, e.g. `{foglio}W{n}`; see DEFAULT_CABLE_PATTERN. */
  cablePattern?: string;
  /** Properties every device of the project can have, besides the standard ones. */
  deviceFields?: DeviceField[];
}

/** A property of the project's devices (e.g. "Tensione"), optionally in the tables. */
/** A property of every sheet, e.g. Zona; each sheet may give its own value. */
export interface SheetField {
  /** Placeholder key, e.g. `zona` for `{zona}`. */
  key: string;
  label: string;
  /** Value of the sheets that do not give one. */
  value?: string;
}

export interface DeviceField {
  /** Key in the elements' info, e.g. `tensione`. */
  key: string;
  label: string;
  /** Shown as a column of the device list. */
  inTables?: boolean;
}

export function getNumbering(doc: ProjectDoc): NumberingSettings {
  return { ...DEFAULT_NUMBERING, ...doc.settings.numbering };
}

export interface ProjectDoc {
  formatVersion: 1;
  meta: ProjectMeta;
  settings: ProjectSettings;
  sheetOrder: SheetId[];
  sheets: Record<SheetId, Sheet>;
  symbols: Record<SymbolId, SymbolDef>;
  elements: Record<ElementId, Element>;
  wires: Record<WireId, Wire>;
  junctions: Record<JunctionId, Junction>;
  texts: Record<TextId, SheetText>;
  cables: Record<CableId, Cable>;
  images: Record<ImageId, ImageAsset>;
  masks: Record<MaskId, Mask>;
}

export const DEFAULT_GRID_STEP = 2.5;

/** Paper and reference grid of a sheet, without its identity. */
export type SheetFormat = Pick<Sheet, 'size' | 'orientation' | 'rows' | 'cols'>;

export const DEFAULT_SHEET_FORMAT: SheetFormat = {
  size: 'A4',
  orientation: 'landscape',
  rows: 6,
  cols: 10,
};

export function createSheet(
  title: string,
  id: SheetId = newId(),
  format: SheetFormat = DEFAULT_SHEET_FORMAT,
): Sheet {
  const { size, orientation, rows, cols } = format;
  return { id, title, size, orientation, rows, cols };
}

/** A new project with a single empty sheet. */
export function createEmptyProject(
  title = '',
  now = new Date().toISOString(),
  format: SheetFormat = DEFAULT_SHEET_FORMAT,
): ProjectDoc {
  const sheet = createSheet('1', undefined, format);
  return {
    formatVersion: 1,
    meta: { title, author: '', createdAt: now, updatedAt: now },
    settings: { gridStep: DEFAULT_GRID_STEP },
    sheetOrder: [sheet.id],
    sheets: { [sheet.id]: sheet } as Record<SheetId, Sheet>,
    symbols: {},
    elements: {},
    wires: {},
    junctions: {},
    texts: {},
    cables: {},
    images: {},
    masks: {},
  };
}

export function isJunctionEnd(end: WireEnd): end is { junction: JunctionId } {
  return 'junction' in end;
}
