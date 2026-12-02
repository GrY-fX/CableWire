# Griglia dei riferimenti personalizzabile — design

> Stato: **approvato e realizzato**, da provare. Codice: `packages/core/src/sheet.ts`,
> `packages/render/src/sheet.ts`, `apps/web/src/schema/GridStyleFields.svelte`.

## 1. Obiettivo

Scegliere come sono numerate e disegnate le colonne e le righe della cornice, per
riprodurre gli schemi dell'utente (anche quelli importati da PDF):

- colonne numerate da **0** o da **1**;
- la prima colonna che **comprende o no** la fascia delle lettere di riga (e lo
  stesso per la prima riga con la fascia dei numeri di colonna);
- numeri di colonna e lettere di riga **mostrati o nascosti**;
- righe con **lettere** (A, B, C…) o **numeri**, da 0 o da 1.

Oggi: colonne da 1 sopra, righe A, B, C… a sinistra, ognuna in una fascia di 5 mm;
le colonne dividono lo spazio a destra della fascia delle righe, le righe quello
sotto la fascia delle colonne.

## 2. Opzioni **[G1–G3]**

| Opzione | Valori | Predefinito |
|---|---|---|
| Numeri di colonna | mostrati / nascosti | mostrati |
| Prima colonna | da 0 / da 1 | da 1 |
| Prima colonna comprende la fascia delle righe | sì / no | no |
| Righe | lettere / numeri / nascoste | lettere |
| Prima riga (con i numeri) | da 0 / da 1 | da 1 |
| Prima riga comprende la fascia delle colonne | sì / no | no |

- **Nascosti**: la fascia sparisce e l'area di disegno si allarga fino alla
  cornice. La griglia resta e dà comunque la posizione ai riferimenti, solo senza
  scritte. Con la fascia nascosta l'opzione «comprende la fascia» non serve.
- **Comprende la fascia**: la prima colonna parte dal bordo sinistro della cornice
  (la fascia delle righe sta dentro di lei) e le altre si dividono il resto in parti
  uguali alla prima. Lo stesso per la prima riga, dal bordo superiore.
- Con le lettere le righe partono sempre da A.

Le scritte calcolate seguono la griglia: `{colonna}` e `{riga}` nei rimandi, nei
contatti, nella tabella delle bobine e nelle sigle automatiche (es. colonna `0`,
riga `3`).

## 3. Dove si impostano **[G4]**

- **Progetto → Griglia dei riferimenti**: le opzioni per tutti i fogli; il
  foglio aperto mostra subito il risultato.
- **Scheda Foglio → Griglia**: «Come il progetto» oppure opzioni proprie del
  foglio (utile per gli sfondi da PDF di schemi fatti in modi diversi).
- Il numero di righe e colonne resta un dato del foglio, come oggi.

## 4. Effetti sugli schemi esistenti

- I simboli e i fili **non si spostano**: cambia solo la griglia sopra di loro.
- I riferimenti si **ricalcolano da soli** (es. con la colonna da 0, `/2.4`
  diventa `/2.3`). Le sigle automatiche già scritte restano: «Ricalcola sigle» le
  aggiorna.
- Le pagine delle tabelle stampabili usano la stessa cornice.

## 5. Struttura

- `core/model.ts`: `GridStyle` (`colNumbers`, `colStart`, `colIncludesBand`,
  `rows`, `rowStart`, `rowIncludesBand`); `ProjectSettings.grid?` e
  `Sheet.grid?` (le opzioni del foglio vincono su quelle del progetto).
- `core/sheet.ts`: `sheetLayout` con le fasce presenti o no e i bordi di
  ogni colonna e riga; `columnAt` / `rowAt` restano indici, e nuove
  `columnLabel` / `rowLabelAt` danno le scritte. Tutti gli usi (riferimenti,
  sigle, tabelle, PDF, numerazione) passano da lì.
- `render/sheet.ts`: cornice con le fasce e le scritte scelte.
- `formats/schema.ts`: i nuovi campi, facoltativi.
- `web`: sezione nel Progetto e nel Foglio.

## 6. Fuori da questo passo

- Fasce a destra o in basso (oggi sono a sinistra e in alto).
- Larghezza della fascia diversa da 5 mm.
- Colonne di larghezze diverse tra loro.

## 7. Scelte

| # | Scelta | Decisione |
|---|---|---|
| G1 | Colonne | Da 0 o da 1; la prima comprende o no la fascia delle righe |
| G2 | Righe | Lettere o numeri (da 0 o da 1); la prima comprende o no la fascia delle colonne |
| G3 | Nascondere | Numeri di colonna e righe si possono nascondere: la fascia sparisce |
| G4 | Livello | Progetto, con opzioni proprie per foglio |
