import { defineCommand, fail, ok } from './command.ts';
import type { ProjectDoc, Sheet, SheetField } from './model.ts';
import type { Op } from './ops.ts';
import { meta, patch } from './ops.ts';

// Sheet properties (docs/sheet-properties-design.md): the project lists them, e.g.
// Zona with value D1; each sheet may give its own value. They fill `{zona}` in
// references, contact references, title blocks and automatic labels.

/** Placeholders that already mean something: no sheet property may take their key. */
export const RESERVED_SHEET_KEYS: readonly string[] = [
  'foglio',
  'fogli',
  'colonna',
  'riga',
  'titolo',
  'titolo_foglio',
  'autore',
  'data',
  'n',
];

export function getSheetFields(doc: ProjectDoc): SheetField[] {
  return doc.settings.sheetFields ?? [];
}

export function sheetFieldKeys(doc: ProjectDoc): string[] {
  return getSheetFields(doc).map((f) => f.key);
}

/** Values of the sheet properties on a sheet: its own, else the project's (else empty). */
export function sheetValues(doc: ProjectDoc, sheet: Sheet | undefined): Record<string, string> {
  const values: Record<string, string> = {};
  for (const f of getSheetFields(doc)) values[f.key] = sheet?.fields?.[f.key] || f.value || '';
  return values;
}

/** Whether references drawn on this sheet omit their optional parts `[...]` when equal. */
export function omitsSameFields(doc: ProjectDoc, sheet: Sheet | undefined): boolean {
  return sheet?.omitSameFields ?? doc.settings.omitSameSheetFields ?? false;
}

/** A free placeholder key from a property name, e.g. `Zona` → `zona`. */
export function sheetFieldKey(doc: ProjectDoc, label: string): string {
  const base =
    label
      .normalize('NFD')
      .replace(/\p{Diacritic}/gu, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '') || 'proprieta';
  const taken = new Set([...takenKeys(doc), ...sheetFieldKeys(doc)]);
  let key = base;
  for (let i = 2; taken.has(key); i++) key = `${base}_${i}`;
  return key;
}

function takenKeys(doc: ProjectDoc): string[] {
  return [...RESERVED_SHEET_KEYS, ...Object.keys(doc.meta.fields ?? {})];
}

/**
 * Replaces the project's sheet properties. Values the sheets gave to properties no
 * longer listed are removed with them.
 */
export const setSheetFields = defineCommand<{ fields: readonly SheetField[] }>(
  'Proprietà dei fogli',
  (doc, { fields }) => {
    const seen = new Set<string>();
    for (const f of fields) {
      if (!/^[a-z0-9_]+$/.test(f.key))
        return fail('invalid', `Chiave «${f.key}» non valida: lettere minuscole, cifre e _`);
      if (takenKeys(doc).includes(f.key))
        return fail('invalid', `La chiave «${f.key}» è già un segnaposto di CableWire`);
      if (seen.has(f.key)) return fail('invalid', `Chiave «${f.key}» ripetuta`);
      seen.add(f.key);
    }
    const ops: Op[] = [];
    for (const sheet of Object.values(doc.sheets)) {
      if (!sheet.fields) continue;
      const kept = Object.fromEntries(Object.entries(sheet.fields).filter(([k]) => seen.has(k)));
      if (Object.keys(kept).length === Object.keys(sheet.fields).length) continue;
      ops.push(patch('sheets', sheet.id, { fields: Object.keys(kept).length ? kept : undefined }));
    }
    const settings = { ...doc.settings };
    if (fields.length) settings.sheetFields = fields.map((f) => ({ ...f }));
    else delete settings.sheetFields;
    ops.push(meta({ settings }));
    return ok(ops);
  },
);

/** Gives a sheet its own value of a property; empty goes back to the project's value. */
export const setSheetValue = defineCommand<{ sheetId: Sheet['id']; key: string; value: string }>(
  'Proprietà del foglio',
  (doc, { sheetId, key, value }) => {
    const sheet = doc.sheets[sheetId];
    if (!sheet) return fail('not-found', 'Sheet not found');
    if (!sheetFieldKeys(doc).includes(key)) return fail('not-found', 'Proprietà sconosciuta');
    const fields = { ...sheet.fields };
    if (value.trim()) fields[key] = value.trim();
    else delete fields[key];
    return ok([
      patch('sheets', sheetId, { fields: Object.keys(fields).length ? fields : undefined }),
    ]);
  },
);
