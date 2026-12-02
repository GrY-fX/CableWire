import { parsePattern } from './autonumber/rule.ts';
import type { PatternToken } from './autonumber/rule.ts';
import { formatPattern } from './autonumber/rule.ts';
import type { ElementId, SheetId } from './ids.ts';
import type { Element, Point, ProjectDoc, SymbolDef } from './model.ts';
import type { Op } from './ops.ts';
import { patch } from './ops.ts';
import { columnAt, columnNumber, gridStyle } from './sheet.ts';
import { sheetFieldKeys, sheetValues } from './sheetfields.ts';

// Automatic labels: a default field of a symbol may be a pattern such as
// `{foglio}K{n}`. Placing the symbol fills it with the first free number for that
// pattern on the sheet (1K1, 1K2... on sheet 1, 5K1 on sheet 5). The result is a
// plain value, editable by hand; "Ricalcola sigle" renumbers the values that still
// follow their pattern, in reading order. With sheet properties and no `{foglio}`
// (e.g. `{zona}K{n}`) the counter runs over every sheet with the same values.

/**
 * Fields of a symbol whose default value is a numbering pattern (with `{n}`); `fields`
 * are the project's sheet properties the pattern may use.
 */
export function labelPatterns(
  symbol: SymbolDef,
  fields: readonly string[] = [],
): { key: string; tokens: PatternToken[] }[] {
  return Object.entries(symbol.defaultInfo).flatMap(([key, value]) => {
    if (!/\{\s*n(?::\d)?\s*\}/.test(value)) return [];
    const parsed = parsePattern(value, fields);
    return parsed.ok ? [{ key, tokens: parsed.tokens }] : [];
  });
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Regular expression matching values of a pattern; group 1 is the counter. */
function patternRegex(
  tokens: readonly PatternToken[],
  sheet?: number,
  fields?: Record<string, string>,
): RegExp {
  const source = tokens
    .map((t) => {
      switch (t.kind) {
        case 'text':
          return escape(t.text);
        case 'counter':
          return '(\\d+)';
        case 'sheet':
          return sheet === undefined ? '\\d+' : String(sheet);
        case 'column':
          return '\\d+';
        case 'field':
          return fields ? escape(fields[t.key] ?? '') : '.*?';
      }
    })
    .join('');
  return new RegExp(`^${source}$`);
}

/** Whether a value follows a pattern (on any sheet). */
export function followsPattern(value: string, tokens: readonly PatternToken[]): boolean {
  return patternRegex(tokens).test(value);
}

/** Whether a pattern's counter runs over the sheets with the same property values. */
function byProperties(tokens: readonly PatternToken[]): boolean {
  return !tokens.some((t) => t.kind === 'sheet') && tokens.some((t) => t.kind === 'field');
}

/**
 * Which counter a pattern uses on a sheet: the sheet's own, or the one of every sheet
 * with the same values of the properties the pattern names.
 */
function counterScope(doc: ProjectDoc, sheetId: SheetId, tokens: readonly PatternToken[]): string {
  if (!byProperties(tokens)) return sheetId;
  const values = sheetValues(doc, doc.sheets[sheetId]);
  const keys = tokens.flatMap((t) => (t.kind === 'field' ? [t.key] : []));
  return JSON.stringify(keys.map((k) => values[k] ?? ''));
}

/**
 * The first free value of a pattern on a sheet, at a position (for `{colonna}`),
 * given the values already used there plus `taken`.
 */
export function nextLabel(
  doc: ProjectDoc,
  sheetId: SheetId,
  key: string,
  tokens: readonly PatternToken[],
  at: Point,
  taken: Iterable<string> = [],
): string {
  const sheet = doc.sheets[sheetId];
  const sheetNo = doc.sheetOrder.indexOf(sheetId) + 1;
  const fields = sheetValues(doc, sheet);
  const re = patternRegex(tokens, sheetNo, fields);
  const used = new Set<number>();
  const scope = counterScope(doc, sheetId, tokens);
  const values = [
    ...Object.values(doc.elements)
      .filter((e) => e.sheetId === sheetId || counterScope(doc, e.sheetId, tokens) === scope)
      .map((e) => e.info[key] ?? ''),
    ...taken,
  ];
  for (const value of values) {
    const m = re.exec(value);
    if (m) used.add(Number(m[1]));
  }
  let n = 1;
  while (used.has(n)) n++;
  const column = sheet ? columnNumber(doc, sheet, at) : 1;
  return formatPattern(tokens, { n, sheet: sheetNo, column, fields });
}

/**
 * Default info of a symbol for a new element on a sheet: numbering patterns get their
 * next value; `{foglio}` and `{colonna}` alone are filled in. Values in `taken` count
 * as used (several elements placed at once).
 */
export function resolveDefaultInfo(
  doc: ProjectDoc,
  sheetId: SheetId,
  symbol: SymbolDef,
  at: Point,
  taken: Record<string, string[]> = {},
): Record<string, string> {
  const info = { ...symbol.defaultInfo };
  const sheet = doc.sheets[sheetId];
  const sheetNo = String(doc.sheetOrder.indexOf(sheetId) + 1);
  const column = String(sheet ? columnNumber(doc, sheet, at) : 1);
  const fields = sheetValues(doc, sheet);
  for (const [key, value] of Object.entries(info)) {
    if (!value.includes('{')) continue;
    info[key] = value
      .replace(/\{\s*foglio\s*\}/g, sheetNo)
      .replace(/\{\s*colonna\s*\}/g, column)
      .replace(/\{\s*(\w+)\s*\}/g, (all, name: string) =>
        name !== 'n' && name in fields ? fields[name]! : all,
      );
  }
  for (const { key, tokens } of labelPatterns(symbol, sheetFieldKeys(doc))) {
    info[key] = nextLabel(doc, sheetId, key, tokens, at, taken[key] ?? []);
  }
  return info;
}

/** Position of an element for numbering: sheet, column, then top to bottom. */
function numberingOrder(doc: ProjectDoc) {
  return (a: Element, b: Element) => {
    const sa = doc.sheets[a.sheetId];
    const sb = doc.sheets[b.sheetId];
    return (
      doc.sheetOrder.indexOf(a.sheetId) - doc.sheetOrder.indexOf(b.sheetId) ||
      (sa && sb ? columnAt(sa, a, gridStyle(doc, sa)) - columnAt(sb, b, gridStyle(doc, sb)) : 0) ||
      a.y - b.y ||
      a.x - b.x
    );
  };
}

/**
 * Ops renumbering, on one sheet or on all, the fields that still follow their
 * symbol's pattern (values written by hand are kept), in reading order: by sheet,
 * column, then top to bottom. Symbols with the same pattern share the counter.
 */
export function renumberLabelsOps(doc: ProjectDoc, sheetId?: SheetId): Op[] {
  const ops: Op[] = [];
  const changed = new Map<ElementId, Record<string, string>>();
  const fieldKeys = sheetFieldKeys(doc);
  // All sheets in reading order: a counter by properties runs across sheets.
  const elements = Object.values(doc.elements)
    .filter((e) => doc.sheets[e.sheetId])
    .sort(numberingOrder(doc));
  const counters = new Map<string, number>();
  for (const element of elements) {
    const symbol = doc.symbols[element.symbolId];
    if (!symbol) continue;
    const grid = doc.sheets[element.sheetId]!;
    const sheetNo = doc.sheetOrder.indexOf(element.sheetId) + 1;
    const fields = sheetValues(doc, grid);
    for (const { key, tokens } of labelPatterns(symbol, fieldKeys)) {
      const scope = counterScope(doc, element.sheetId, tokens);
      // Renumbering one sheet: its elements, and the sheets sharing their counter.
      if (sheetId !== undefined && scope !== counterScope(doc, sheetId, tokens)) continue;
      const value = element.info[key] ?? '';
      if (!followsPattern(value, tokens)) continue;
      const group = `${key}|${symbol.defaultInfo[key]}|${scope}`;
      const n = (counters.get(group) ?? 0) + 1;
      counters.set(group, n);
      const column = columnNumber(doc, grid, element);
      const next = formatPattern(tokens, { n, sheet: sheetNo, column, fields });
      if (next === value) continue;
      const info = changed.get(element.id) ?? { ...element.info };
      info[key] = next;
      changed.set(element.id, info);
    }
  }
  for (const [id, info] of changed) ops.push(patch('elements', id, { info }));
  return ops;
}
