import type { WireId } from './ids.ts';
import type { Element, ProjectDoc } from './model.ts';
import { getPotentials, terminalKey } from './potentials.ts';
import { columnNumber, rowNameAt } from './sheet.ts';
import { titleBlockReserve } from './titleblock.ts';
import { omitsSameFields, sheetFieldKeys, sheetValues } from './sheetfields.ts';

// Sheet references (symbols of kind `report`) continue a wire on another sheet. An
// outgoing reference is linked to one incoming reference (1:1, `link` on both sides);
// linked references join their potentials, so both ends show the same wire number.

/** Text next to a reference telling where the wire continues. */
export const DEFAULT_REFERENCE_PATTERN = '→ {foglio}.{colonna}';
/** Placeholders accepted by the reference pattern. */
export const REFERENCE_PLACEHOLDERS = ['foglio', 'colonna', 'riga', 'titolo'] as const;
/** Prefix of the id of references whose wire has no number yet: N/C_1, N/C_2, ... */
export const REFERENCE_ID_PREFIX = 'N/C_';

export function getReferencePattern(doc: ProjectDoc): string {
  return doc.settings.referencePattern ?? DEFAULT_REFERENCE_PATTERN;
}

export function isReport(doc: ProjectDoc, element: Element): boolean {
  return doc.symbols[element.symbolId]?.kind === 'report';
}

/** Direction of a reference; undefined for symbols that don't say (older libraries). */
export function reportDirection(doc: ProjectDoc, element: Element): 'in' | 'out' | undefined {
  const symbol = doc.symbols[element.symbolId];
  return symbol?.kind === 'report' ? symbol.report : undefined;
}

/** The reference linked to `element`, if the link is mutual and both are references. */
export function linkedReport(doc: ProjectDoc, element: Element): Element | undefined {
  const partner = element.link && doc.elements[element.link];
  if (!partner || partner.link !== element.id) return undefined;
  return isReport(doc, element) && isReport(doc, partner) ? partner : undefined;
}

/** True if `a` and `b` may be linked: two distinct references, not both in or both out. */
export function canLink(doc: ProjectDoc, a: Element, b: Element): boolean {
  if (a.id === b.id || !isReport(doc, a) || !isReport(doc, b)) return false;
  const da = reportDirection(doc, a);
  const db = reportDirection(doc, b);
  return !da || !db || da !== db;
}

/** Position of an element in the project: sheet order, then top to bottom, left to right. */
function readingOrder(doc: ProjectDoc) {
  return (a: Element, b: Element) =>
    doc.sheetOrder.indexOf(a.sheetId) - doc.sheetOrder.indexOf(b.sheetId) || a.y - b.y || a.x - b.x;
}

/** References of the opposite direction that are not linked yet, in reading order. */
export function availablePartners(doc: ProjectDoc, element: Element): Element[] {
  return Object.values(doc.elements)
    .filter((e) => canLink(doc, element, e) && !linkedReport(doc, e))
    .sort(readingOrder(doc));
}

/** Next free id for a new reference (N/C_1, N/C_2, ...). */
export function nextReferenceId(doc: ProjectDoc, taken: Iterable<string> = []): string {
  let max = 0;
  const pattern = /^N\/C_(\d+)$/;
  const ids = [...Object.values(doc.elements).map((e) => e.info['ref_id'] ?? ''), ...taken];
  for (const id of ids) {
    const m = pattern.exec(id);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `${REFERENCE_ID_PREFIX}${max + 1}`;
}

/** Wires of the reference's potential (through linked references too). */
export function reportWires(doc: ProjectDoc, element: Element): WireId[] {
  const terminal = doc.symbols[element.symbolId]?.terminals[0];
  if (!terminal) return [];
  const potentials = getPotentials(doc);
  const p = potentials.potentialOf(terminalKey(element.id, terminal.id));
  return p === undefined ? [] : [...potentials.wires(p)];
}

/** Number of the wire connected to the reference (through its potential), if any. */
export function reportWireNumber(doc: ProjectDoc, element: Element): string | undefined {
  return reportWires(doc, element)
    .map((id) => doc.wires[id]?.props.number)
    .find((n) => !!n);
}

/** Name shown on a reference: its wire number, else its own id (N/C_n). */
export function reportName(doc: ProjectDoc, element: Element): string {
  return reportWireNumber(doc, element) ?? element.info['ref_id'] ?? '';
}

/** Values of the reference placeholders for the place where `element` sits. */
export function referenceValues(doc: ProjectDoc, element: Element): Record<string, string> {
  const sheet = doc.sheets[element.sheetId];
  if (!sheet) return {};
  return {
    foglio: String(doc.sheetOrder.indexOf(sheet.id) + 1),
    colonna: String(columnNumber(doc, sheet, element)),
    riga: rowNameAt(doc, sheet, element, titleBlockReserve(doc)),
    titolo: sheet.title,
    ...sheetValues(doc, sheet),
  };
}

/** How a reference drawn on a sheet is written: that sheet's values and whether `[...]` may go. */
export interface ReferenceContext {
  /** Sheet properties that can be filled in (besides foglio, colonna, riga, titolo). */
  fields: readonly string[];
  /** Values of the sheet the text is drawn on. */
  from?: Record<string, string>;
  /** Omit an optional part `[...]` whose sheet properties are equal on both sheets. */
  omit?: boolean;
}

/** Context of a reference text drawn on `element`'s sheet. */
export function referenceContext(doc: ProjectDoc, element: Element): ReferenceContext {
  const sheet = doc.sheets[element.sheetId];
  return {
    fields: sheetFieldKeys(doc),
    from: sheetValues(doc, sheet),
    omit: omitsSameFields(doc, sheet),
  };
}

/**
 * Fills a reference pattern; unknown placeholders stay as written, missing values are
 * "?". A part in square brackets is optional: with `omit`, it goes when every sheet
 * property in it has the same value as on the sheet the text is drawn on (`from`);
 * otherwise only the brackets go.
 */
export function formatReference(
  pattern: string,
  values: Record<string, string>,
  context: ReferenceContext = { fields: [] },
): string {
  const known = [...REFERENCE_PLACEHOLDERS, ...context.fields];
  const fill = (text: string) =>
    text.replace(/\{(\w+)\}/g, (all, name: string) =>
      known.includes(name) ? (values[name] ?? '?') : all,
    );
  const optional = pattern.replace(/\[([^\]]*)\]/g, (_all, part: string) => {
    const names = [...part.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!);
    const props = names.filter((n) => context.fields.includes(n));
    const same =
      context.omit &&
      context.from &&
      props.length > 0 &&
      props.every((n) => values[n] !== undefined && values[n] === context.from![n]);
    return same ? '' : part;
  });
  return fill(optional);
}

/** Text telling where the wire continues (the linked reference's place), "?" if unlinked. */
export function referenceTarget(doc: ProjectDoc, element: Element): string {
  const partner = linkedReport(doc, element);
  return formatReference(
    getReferencePattern(doc),
    partner ? referenceValues(doc, partner) : {},
    referenceContext(doc, element),
  );
}

/** References with no partner, for warnings. */
export function unlinkedReports(doc: ProjectDoc): Element[] {
  return Object.values(doc.elements)
    .filter((e) => isReport(doc, e) && !linkedReport(doc, e))
    .sort(readingOrder(doc));
}
