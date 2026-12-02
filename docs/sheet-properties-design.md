# Proprietà dei fogli — design

> Stato: **approvato e realizzato** sul ramo `scan-background`, da provare.
> Codice: `packages/core/src/sheetfields.ts`, `references.ts`, `xref.ts`, `labels.ts`.

## 1. Obiettivo

Dare ai fogli delle **proprietà** (es. Zona, Impianto, Quadro) da usare nei testi
calcolati, come negli schemi dell'utente dove un rimando al foglio 1 della zona
D1, colonna 6, si scrive:

```
=.D1/1.6
```

Le proprietà si definiscono una volta nel progetto, ogni foglio ne ha il suo
valore, e i valori entrano nei rimandi, nei riferimenti di contatti e bobine, nel
cartiglio e nelle sigle automatiche.

## 2. Definizione **[F1]**

- **Progetto → Proprietà dei fogli**: elenco di proprietà, ognuna con nome
  (es. «Zona»), chiave del segnaposto (`zona`, ricavata dal nome e modificabile)
  e **valore predefinito** (es. `D1`).
- **Scheda Foglio → Proprietà del foglio**: un campo per ogni proprietà del
  progetto. Vuoto significa «come il progetto» (il predefinito si vede in grigio
  nel campo); scrivendo un valore il foglio lo cambia solo per sé.
- Le chiavi non possono coincidere con i segnaposto già esistenti (`foglio`,
  `fogli`, `colonna`, `riga`, `titolo`, `titolo_foglio`, `autore`, `data`, `n`) né
  con i campi del progetto.
- Eliminare una proprietà dal progetto toglie i valori dai fogli (con conferma).

## 3. Dove si usano **[F2]**

Il segnaposto è la chiave tra graffe, es. `{zona}`. Il valore è sempre quello del
**foglio di cui si parla**:

| Dove | Regola (Progetto → Riferimenti) | Valore di | Esempio |
|---|---|---|---|
| Rimandi di foglio | Testo del rimando, oggi `→ {foglio}.{colonna}` | foglio di arrivo | `=.{zona}/{foglio}.{colonna}` → `=.D1/1.6` |
| Contatto → bobina | Riferimento alla bobina, oggi `/{foglio}.{colonna}` | foglio della bobina | `=.{zona}/{foglio}.{colonna}` |
| Tabella dei contatti della bobina | **nuova regola**, predefinita `{foglio}.{colonna}` (come oggi) | foglio del contatto | `{zona}/{foglio}.{colonna}` |
| Cartiglio | testi del cartiglio | il foglio stesso | `Zona: {zona}` |
| Sigle automatiche | regola della sigla nel simbolo | il foglio dove si posa | `{zona}K{n}` → `D1K1` |

- Nell'editor dei simboli le proprietà dei fogli compaiono tra i segnaposto
  offerti (per cartigli e regole delle sigle), come già le proprietà dei
  dispositivi.
- **Sigle automatiche**: con `{foglio}` nella regola il numero riparte su ogni
  foglio (come oggi). Senza `{foglio}` ma con proprietà dei fogli, il numero
  conta su **tutti i fogli con gli stessi valori**: `{zona}K{n}` dà D1K1, D1K2…
  attraverso tutti i fogli della zona D1, e riparte da D2K1 nella zona D2.
  «Ricalcola sigle» segue la stessa regola.
- Una proprietà senza valore (né nel foglio né nel progetto) si scrive vuota.

## 4. Stessa zona: mostrare o no **[F3]**

- Nelle regole dei riferimenti una parte tra **parentesi quadre** è
  facoltativa: `[=.{zona}]/{foglio}.{colonna}`.
- Opzione **«Ometti le parti tra [ ] uguali al foglio di partenza»**:
  - **progetto**: spenta (si mostra sempre: `=.D1/1.6`, come richiesto);
  - **foglio**: «Come il progetto» / «Sì» / «No», per cambiarla su un foglio.
- Quando l'opzione vale per il foglio dove il testo è disegnato, una parte tra
  `[ ]` sparisce se tutte le proprietà che contiene hanno lo stesso valore sul
  foglio di partenza e su quello di arrivo: tra due fogli della zona D1 resta
  `/1.6`, verso la zona D2 si legge `=.D2/4.3`.
- Con l'opzione spenta le parentesi quadre non si vedono e il contenuto resta.
  Una regola senza `[ ]` non omette mai niente.

## 5. Struttura

- `core/model.ts`: `ProjectSettings.sheetFields?: SheetField[]` (`key`,
  `label`, `value?`), `ProjectSettings.omitSameSheetFields?`,
  `ProjectSettings.contactRefPattern?`; `Sheet.fields?: Record<string, string>`,
  `Sheet.omitSameFields?: boolean`.
- `core`: `sheetValues(doc, sheet)` (proprietà con i predefiniti), usata da
  `referenceValues`, `titleBlockValues` e dalle sigle; `formatReference` con le
  parti `[ ]` e il foglio di partenza; `parsePattern` accetta le chiavi delle
  proprietà; comandi per l'elenco del progetto e i valori dei fogli.
- `formats/schema.ts`: i nuovi campi, facoltativi (i file vecchi si aprono come
  sono).
- `web`: sezione «Proprietà dei fogli» nella scheda Progetto, «Proprietà del
  foglio» nella scheda Foglio, nuova regola e opzione nella sezione dei
  riferimenti, segnaposto nell'editor dei simboli.

## 6. Fuori da questo passo

- Proprietà aggiunte a un solo foglio e non al progetto.
- Formule in stile QElectroTech (`%f`, `%l`…): qui si usano i segnaposto tra
  graffe.
- Elenchi di valori ammessi (es. scegliere la zona da un menu).

## 7. Scelte

| # | Scelta | Decisione |
|---|---|---|
| F1 | Definizione | Elenco nel progetto con valore predefinito; ogni foglio può cambiare il valore |
| F2 | Uso | Rimandi, contatti e bobine (anche la tabella dei contatti), cartiglio, sigle automatiche |
| F3 | Stessa zona | Si mostra sempre; parti `[ ]` omesse se uguali, attivabile nel progetto e per foglio |
