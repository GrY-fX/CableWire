# Schemi da PDF: sfondo e coperture — design

> Stato: **approvato e realizzato** sul ramo `scan-background`, da provare.
> Codice: `packages/core/src/commands/backgrounds.ts`, `packages/render/src/build.ts`,
> `packages/editor/src/schematic/controller.ts`, `apps/web/src/files/pdfImport.ts`,
> `apps/web/src/schema/PdfImportDialog.svelte`.

## 1. Obiettivo

Modificare con CableWire schemi di cui esiste solo la carta o un PDF, senza
ridisegnarli tutti:

- ogni pagina del PDF diventa lo **sfondo** di un foglio;
- **coperture** bianche (rettangoli e poligoni) nascondono le parti vecchie;
- sopra si ridisegna con CableWire la parte modificata e i rimandi, le bobine
  e i contatti collegati a lei, così i riferimenti incrociati sono calcolati e
  controllati da CableWire;
- in stampa e nel PDF esce lo sfondo con le coperture e le parti nuove: il
  risultato sembra l'originale modificato.

Il resto dello schema rimane immagine; il progetto diventa modificabile un
pezzo alla volta, a ogni intervento.

## 2. Import del PDF **[S1, S4]**

- Menu **Progetto → Importa → PDF come fogli…**: si sceglie un PDF, si vedono le
  miniature delle pagine (tutte selezionate) e si confermano.
- Ogni pagina scelta diventa un **nuovo foglio** in coda: titolo «Pagina n»,
  formato e orientamento del formato A più vicino alle misure della pagina,
  righe e colonne del progetto.
- Vale per **scansioni e PDF esportati da CAD**: in tutti e due i casi la
  pagina è trasformata in immagine (200 dpi, scala di grigi, JPEG). I testi
  veri dei PDF da CAD non sono usati in questo passo (vedi §8).
- La lettura del PDF usa **pdf.js** (Mozilla, Apache-2.0), caricato solo quando
  si importa: l'applicazione non diventa più pesante all'avvio.

## 3. Lo sfondo del foglio **[S2, S3, S5]**

- Un foglio può avere **uno sfondo**: l'immagine, la sua posizione e
  dimensione in mm sul foglio, una piccola rotazione e la trasparenza.
- È sempre sotto a tutto, **bloccato**: non si seleziona né si sposta con il
  mouse per sbaglio.
- **Trasparenza**: un cursore nella scheda **Foglio** (da 0 a 90 %,
  predefinita 50 %) e un interruttore «Mostra sfondo». Vale **solo a
  schermo**: in stampa e nel PDF lo sfondo esce pieno.
- **Allineamento**, nella scheda Foglio:
  - *Raddrizza*: due clic su una linea che deve essere orizzontale (es. il
    bordo della cornice); lo sfondo ruota per raddrizzarla. Serve per le
    scansioni storte.
  - *Adatta alla cornice*: due clic su due angoli opposti della cornice
    originale; lo sfondo si sposta e si scala perché coincidano con gli angoli
    della cornice di CableWire, così la griglia dei riferimenti cade sulle
    colonne dell'originale.
  - *Ripristina*: lo sfondo torna a coprire la pagina intera.
- **Cornice e cartiglio di CableWire**: sui fogli importati sono **nascosti**
  (si vedono quelli della scansione), ma la griglia resta e dà la posizione
  ai riferimenti (es. `12.3`). Righe e colonne si impostano come
  nell'originale. Una casella nella scheda Foglio li fa riapparire.
- **Rimuovi sfondo**: il foglio torna normale.

## 4. Coperture **[S6]**

- Nuovo strumento **Copertura** nella barra dello schema:
  - *trascinando* si disegna un rettangolo;
  - *a clic* si disegna un poligono, punto per punto; doppio clic o Invio lo
    chiude, Esc annulla.
- La copertura è **bianca e senza bordo** in stampa e nel PDF. Nell'editor ha
  un bordo tratteggiato leggero, così si vede dove è.
- Si seleziona, si sposta, si copia e si cancella come gli altri oggetti; i
  vertici si trascinano con le maniglie. Annulla/ripeti come sempre.
- Ordine di disegno: sfondo → coperture → cornice → fili → elementi. Quindi
  copre lo sfondo ma mai ciò che disegni con CableWire.
- Si possono usare anche su fogli senza sfondo (es. per nascondere una zona
  della cornice), anche se lo scopo principale sono gli sfondi.

## 5. Stampa ed esportazione **[S2]**

- Stampa, PDF ed esportazione SVG includono sfondo e coperture, con lo sfondo
  pieno (trasparenza ignorata).
- Le tabelle stampabili non cambiano: contengono solo ciò che è disegnato con
  CableWire.

## 6. File e dimensioni **[S7]**

- Le immagini stanno nel file `.cwp`, in una tabella a parte (`images`), una
  volta sola anche se più fogli le usano.
- Un foglio A3 a 200 dpi in scala di grigi occupa circa **0,5–1 MB**: un
  progetto di 40 fogli importati arriva a qualche decina di MB. Si potrà
  scegliere 150 dpi all'import per file più leggeri.
- I progetti senza sfondi restano identici a oggi: tutto è facoltativo e i
  file vecchi si aprono senza conversione.

## 7. Struttura

- `core/model.ts`: `Sheet.background?` (immagine, posizione, rotazione,
  trasparenza, cornice nascosta), `ProjectDoc.images`, `ProjectDoc.masks`
  (`Mask`: foglio e punti del poligono; un rettangolo ha 4 punti).
- `core/commands`: importare fogli con sfondo, cambiare/raddrizzare/adattare
  lo sfondo, rimuoverlo; creare, modificare, spostare e cancellare coperture
  (anche in `remove`, `clipboard`, `sheets` quando si elimina un foglio).
  `validate.ts` controlla immagini e coperture.
- `formats/schema.ts`: i nuovi campi, facoltativi.
- `render`: nuovo nodo `image` nella scena; livello `background` sotto
  `frame`; coperture come percorsi pieni bianchi; trasparenza solo nel
  disegno a schermo (`dom.ts`).
- `editor`: strumento copertura, selezione e maniglie dei vertici, clic di
  *Raddrizza* e *Adatta*.
- `web`: finestra di import con pdf.js, controlli nella scheda Foglio.

Il lavoro si fa su un **ramo a parte** e arriva su `main` solo dopo che l'hai
provato e approvato.

## 8. Fuori da questo passo

- **Testi dei PDF da CAD**: leggerli (esatti, senza riconoscimento) per
  cercare una sigla sui fogli o proporla quando ridisegni un dispositivo.
- **Riconoscimento del testo** sulle scansioni (Tesseract), solo come aiuto
  da confermare.
- **Sigle e numeri già sulla carta**: CableWire conosce solo ciò che è
  ridisegnato, quindi le sigle automatiche (`{foglio}K{n}`) e i numeri dei
  fili possono ripetere quelli della carta. Per ora si correggono a mano (o
  si bloccano i numeri); i testi dei PDF da CAD potranno aiutare in seguito.

## 9. Scelte

| # | Scelta | Decisione |
|---|---|---|
| S1 | PDF accettati | Scansioni e PDF da CAD, tutti trasformati in immagine |
| S2 | Stampa | Lo sfondo esce in stampa e nel PDF, con le coperture |
| S3 | Trasparenza | Regolabile per foglio, solo a schermo |
| S4 | Import | Un nuovo foglio per pagina |
| S5 | Allineamento | Raddrizza, Adatta alla cornice; cornice di CableWire nascosta, griglia attiva |
| S6 | Coperture | Rettangoli e poligoni bianchi, modificabili come gli altri oggetti |
| S7 | Immagini | Nel `.cwp`, 200 dpi in scala di grigi JPEG (150 dpi a scelta) |
