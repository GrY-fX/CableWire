<script lang="ts">
  import { onMount } from 'svelte';
  import {
    countLocked,
    createEmptyProject,
    createStore,
    importSymbol,
    getDeviceFields,
    getSheetFields,
    LIST_NAMES,
    projectLists,
    setTitleBlock,
    linkedReport,
    masterOf,
    numberingConflicts,
    renumber,
    renumberLabels,
    renumberTerminals,
    stripOf,
  } from '@cablewire/core';
  import type { ElementId, ListKind, SheetId, SymbolDef, SymbolId } from '@cablewire/core';
  import { parseItemKey, SchematicEditor } from '@cablewire/editor';
  import { fontCss, pngSize, safeFileName, sheetSvg, svgToPng } from '../files/export.ts';
  import { download } from '../files/fileAccess.ts';
  import { buildPdf } from '../files/pdf.ts';
  import { openProject } from './openProject.svelte.ts';
  import { printSheets } from '../files/print.ts';
  import { ProjectFiles } from '../files/projectFiles.svelte.ts';
  import type { Library } from '../library/library.svelte.ts';
  import LibraryPanel from '../library/LibraryPanel.svelte';
  import { outdatedSymbols, sameSymbol } from '../library/logic.ts';
  import type { LibraryItem } from '../library/logic.ts';
  import { ProjectAutosave } from './autosave.ts';
  import ConflictsPanel from './ConflictsPanel.svelte';
  import SchematicCanvas from './SchematicCanvas.svelte';
  import SchemaProperties from './SchemaProperties.svelte';
  import PdfImportDialog from './PdfImportDialog.svelte';
  import { loadAutoConnect, saveAutoConnect } from './preferences.ts';
  import { loadSheetFormat } from './sheetFormat.ts';
  import SheetTabs from './SheetTabs.svelte';

  let { active, library }: { active: boolean; library: Library } = $props();

  const store = createStore(createEmptyProject('Nuovo progetto', undefined, loadSheetFormat()));
  const editor = new SchematicEditor(store);
  let version = $state(0);
  let scale = $state(2);
  let showGrid = $state(true);
  let autoConnect = $state(loadAutoConnect());
  $effect(() => {
    editor.autoConnect = autoConnect;
    saveAutoConnect(autoConnect);
  });
  let canvas: SchematicCanvas | undefined = $state();
  let properties: SchemaProperties | undefined = $state();
  let autosave: ProjectAutosave | undefined;
  let saveState = $state<'saved' | 'pending' | 'off'>('saved');
  let notice = $state<{ kind: 'info' | 'error'; lines: string[] } | undefined>();

  onMount(() => {
    // Straighten and fit end on their second click: say why when it did not work.
    let aligning = false;
    const unsubscribe = editor.subscribe(() => {
      version++;
      if (aligning && editor.tool === 'select') showError();
      aligning = editor.tool === 'straighten' || editor.tool === 'fit';
    });
    const unwatch = store.subscribe((doc) => {
      if (!autosave) return;
      saveState = 'pending';
      autosave.schedule(doc);
    });
    ProjectAutosave.open()
      .then(async (a) => {
        autosave = a;
        const loaded = await a.load();
        if (loaded?.ok) {
          store.reset(loaded.value);
          await files.restore();
        } else if (loaded) {
          notice = {
            kind: 'error',
            lines: [
              'Il progetto salvato non si può aprire: si parte da un progetto nuovo.',
              loaded.error.message,
              ...loaded.error.details,
            ],
          };
        }
        saveState = 'saved';
      })
      .catch(() => (saveState = 'off'));
    // Write a pending save when the page goes away.
    const pagehide = () => void autosave?.flush();
    window.addEventListener('pagehide', pagehide);
    // An open file with changes not saved to disk: ask before leaving.
    const beforeunload = (e: BeforeUnloadEvent) => {
      if (files.file && files.dirty(store.doc)) e.preventDefault();
    };
    window.addEventListener('beforeunload', beforeunload);
    // Close menus on a click elsewhere.
    const closeMenus = (e: MouseEvent) => {
      if (!(e.target as HTMLElement).closest('.menu')) {
        menu = undefined;
      }
    };
    window.addEventListener('click', closeMenus);
    return () => {
      unsubscribe();
      unwatch();
      window.removeEventListener('pagehide', pagehide);
      window.removeEventListener('beforeunload', beforeunload);
      window.removeEventListener('click', closeMenus);
      void autosave?.flush().then(() => autosave?.close());
    };
  });

  // The save indicator turns back to "saved" a moment after the last change.
  $effect(() => {
    if (saveState !== 'pending') return;
    const t = setTimeout(() => (saveState = 'saved'), 1300);
    return () => clearTimeout(t);
  });

  // The symbol editor offers the project's device properties as text placeholders.
  $effect(() => {
    void version;
    openProject.deviceFields = getDeviceFields(store.doc);
    openProject.sheetFields = getSheetFields(store.doc);
  });

  const view = $derived.by(() => {
    void version;
    return {
      title: editor.doc.meta.title,
      tool: editor.tool,
      ghost: editor.ghost,
      count: editor.selection.size,
      cursor: editor.cursorPoint,
      undo: store.undoLabel,
      redo: store.redoLabel,
      canPaste: editor.canPaste,
      wiring: editor.isWiring,
      highlight: editor.highlight,
    };
  });
  const hint = $derived(
    view.tool === 'place'
      ? `Clic per posare «${view.ghost?.symbol.name ?? ''}» · R ruota · M specchia · Esc per finire.`
      : view.tool === 'wire'
        ? view.wiring
          ? 'Clic su un terminale o un filo per finire · clic nel vuoto fissa una piega · Backspace la toglie · Esc annulla.'
          : 'Clic su un terminale, una giunzione o un filo per iniziare · Esc per tornare a Seleziona.'
        : view.tool === 'mask'
          ? 'Trascina per una copertura rettangolare · oppure clic punto per punto, poi doppio clic, Invio o clic sul primo punto · Backspace toglie un punto · Esc annulla.'
          : view.tool === 'straighten'
            ? 'Raddrizza: clic su due punti di una linea che deve essere orizzontale o verticale (es. il bordo della cornice) · Esc annulla.'
            : view.tool === 'fit'
              ? 'Adatta: clic su due angoli opposti della cornice originale · Esc annulla.'
              : view.highlight
                ? `Potenziale: ${view.highlight.wires} fili su ${view.highlight.sheets} ${view.highlight.sheets === 1 ? 'foglio' : 'fogli'} · trascina le maniglie per spostare i tratti o ricollegare i capi.`
                : view.count
                  ? `${view.count} selezionati · trascina per spostare · R ruota · M specchia · Canc elimina · Ctrl+C/V copia.`
                  : 'Scegli un simbolo dalla libreria · W o clic su un terminale libero per un filo · trascina su area vuota per selezionare.',
  );

  // Symbol changed in the library while the project has another version (E4).
  // Lists to print: chosen in a dialog, alone or after the sheets.
  let tablesDialog: HTMLDialogElement;
  let tablesWithSheets = $state(false);
  let tableKinds = $state<ListKind[]>(['wires', 'devices', 'cables', 'strips']);
  const LIST_KINDS = Object.keys(LIST_NAMES) as ListKind[];

  function openTables(withSheets: boolean) {
    menu = undefined;
    tablesWithSheets = withSheets;
    tablesDialog.showModal();
  }

  async function exportTables() {
    tablesDialog.close();
    const doc = store.doc;
    const lists = projectLists(doc, tableKinds);
    const sheets = tablesWithSheets ? doc.sheetOrder : [];
    const name = safeFileName(
      tablesWithSheets ? doc.meta.title : `${doc.meta.title} - tabelle`,
      '.pdf',
      'tabelle',
    );
    notice = { kind: 'info', lines: ['Creazione del PDF…'] };
    try {
      download(name, await buildPdf(doc, sheets, lists));
      notice = undefined;
    } catch (e) {
      notice = { kind: 'error', lines: ['PDF non creato.', String((e as Error).message ?? e)] };
    }
  }

  let versionDialog: HTMLDialogElement;
  let versionName = $state('');
  let answerVersion: ((choice: 'update' | 'keep' | 'cancel') => void) | undefined;

  function askVersion(name: string): Promise<'update' | 'keep' | 'cancel'> {
    versionName = name;
    versionDialog.showModal();
    return new Promise((resolve) => (answerVersion = resolve));
  }

  function chooseVersion(choice: 'update' | 'keep' | 'cancel') {
    versionDialog.close();
    answerVersion?.(choice);
    answerVersion = undefined;
  }

  /** Title blocks of the library, offered in the project's properties. */
  const titleBlocks = $derived(
    library.items.filter((i) => i.symbol.kind === 'titleblock').map((i) => i.symbol),
  );

  // Last 3 symbols chosen from the library, for this session only.
  let recentIds = $state.raw<SymbolId[]>([]);
  const recent = $derived(recentIds.flatMap((id) => library.find(id) ?? []));

  async function placeFromLibrary(item: LibraryItem) {
    const fromLibrary = item.symbol;
    // A title block is not placed: it becomes the project's title block.
    if (fromLibrary.kind === 'titleblock') {
      if (confirm(`Usare «${fromLibrary.name}» come cartiglio del progetto?`)) {
        store.run(setTitleBlock, { symbol: fromLibrary });
      }
      return;
    }
    recentIds = [fromLibrary.id, ...recentIds.filter((id) => id !== fromLibrary.id)].slice(0, 3);
    const inProject: SymbolDef | undefined = editor.doc.symbols[fromLibrary.id];
    if (!inProject || sameSymbol(inProject, fromLibrary)) {
      editor.startPlacing(fromLibrary);
      return;
    }
    const choice = await askVersion(fromLibrary.name);
    if (choice === 'update') editor.startPlacing(fromLibrary);
    else if (choice === 'keep') editor.startPlacing(inProject);
  }

  function showError() {
    if (editor.lastError) notice = { kind: 'error', lines: [editor.lastError] };
  }

  function onkey(e: KeyboardEvent) {
    if (!active) return;
    if (fileShortcut(e)) {
      e.preventDefault();
      return;
    }
    if ((e.target as HTMLElement).closest('input, textarea, select')) return;
    if (canvas?.key(e)) {
      e.preventDefault();
      return;
    }
    if (e.type !== 'keydown') return;
    if (editor.key(e.key, { ctrl: e.ctrlKey || e.metaKey, shift: e.shiftKey })) {
      e.preventDefault();
      showError();
    }
  }

  let showConflicts = $state(false);
  const conflicts = $derived.by(() => {
    void version;
    return numberingConflicts(editor.doc);
  });

  /**
   * Double click: a linked sheet reference jumps to its partner, a linked contact to
   * its coil; anything else edits the label.
   */
  function dblElement(key: string) {
    const item = parseItemKey(key);
    if (item?.kind === 'text') {
      void properties?.focusText();
      return;
    }
    const element =
      item?.kind === 'element' ? editor.doc.elements[item.id as ElementId] : undefined;
    const partner = element && (linkedReport(editor.doc, element) ?? masterOf(editor.doc, element));
    if (!partner) {
      void properties?.focusLabel();
      return;
    }
    editor.setSheet(partner.sheetId);
    editor.select([`element:${partner.id}`]);
  }

  function recalc(sheetId: SheetId | undefined) {
    menu = undefined;
    const before = store.undoLabel;
    const result = store.run(renumber, sheetId === undefined ? {} : { sheetId });
    if (!result.ok) {
      notice = { kind: 'error', lines: [result.error.message] };
      return;
    }
    const lines = [
      store.undoLabel === before
        ? 'La numerazione è già in ordine: nessun numero cambiato.'
        : 'Numerazione ricalcolata.',
    ];
    // Numbers typed by hand are kept on purpose: say so, or it looks like a bug.
    const locked = countLocked(store.doc, sheetId);
    if (locked) {
      lines.push(
        `${locked} ${locked === 1 ? 'numero bloccato non è stato modificato' : 'numeri bloccati non sono stati modificati'}: sbloccali con il pulsante «Bloccato» nel pannello del filo, o cancellane il numero, per ricalcolarli.`,
      );
    }
    notice = { kind: 'info', lines };
  }

  /** Strip of the selected terminal, for "Ricalcola morsetti". */
  const selectedStrip = $derived.by(() => {
    void version;
    const keys = [...editor.selection];
    const item = keys.length === 1 ? parseItemKey(keys[0]!) : undefined;
    const element =
      item?.kind === 'element' ? editor.doc.elements[item.id as ElementId] : undefined;
    return element && stripOf(editor.doc, element)?.id;
  });

  /** Renumbers terminals 1, 2, 3… in reading order; text numbers (PE) are kept. */
  function recalcTerminals(strip: string | undefined) {
    menu = undefined;
    const before = store.undoLabel;
    const result = store.run(renumberTerminals, strip === undefined ? {} : { strip });
    if (!result.ok) {
      notice = { kind: 'error', lines: [result.error.message] };
      return;
    }
    notice = {
      kind: 'info',
      lines: [
        store.undoLabel === before
          ? 'I morsetti sono già in ordine: nessun numero cambiato.'
          : "Morsetti rinumerati in ordine di lettura (foglio, colonna, dall'alto in basso).",
        'I numeri scritti come testo (es. PE) restano come sono.',
      ],
    };
  }

  /** Renumbers automatic labels; labels written by hand are kept. */
  function recalcLabels(sheetId: SheetId | undefined) {
    menu = undefined;
    const before = store.undoLabel;
    const result = store.run(renumberLabels, sheetId === undefined ? {} : { sheetId });
    if (!result.ok) {
      notice = { kind: 'error', lines: [result.error.message] };
      return;
    }
    notice = {
      kind: 'info',
      lines: [
        store.undoLabel === before
          ? 'Le sigle sono già in ordine: nessuna sigla cambiata.'
          : "Sigle ricalcolate in ordine di lettura (foglio, colonna, dall'alto in basso).",
        'Le sigle scritte a mano, che non seguono il modello del simbolo, restano come sono.',
      ],
    };
  }

  // Symbols updated in the library (saved in the symbol editor, or newer than the
  // copies of a project just opened): proposed for update, until dismissed.
  let dismissed = $state.raw<ReadonlySet<string>>(new Set());
  const updates = $derived.by(() => {
    void version;
    return outdatedSymbols(store.doc, (id) => library.find(id)?.symbol).filter(
      (u) => !dismissed.has(`${u.project.id}@${u.library.version}`),
    );
  });

  function dismissUpdates() {
    dismissed = new Set([
      ...dismissed,
      ...updates.map((u) => `${u.project.id}@${u.library.version}`),
    ]);
  }

  /** Replaces the project's copies with the library versions, as one undo step. */
  function applyUpdates() {
    const failed: string[] = [];
    store.begin('Aggiorna simboli');
    for (const u of updates) {
      const result = store.run(importSymbol, { symbol: u.library });
      if (!result.ok) failed.push(u.library.name);
    }
    store.commit();
    if (failed.length) {
      dismissUpdates();
      notice = {
        kind: 'error',
        lines: [
          `Non aggiornati: ${failed.join(', ')}.`,
          'La nuova versione toglie un terminale a cui sono collegati dei fili: scollega quei fili e riprova dalla libreria.',
        ],
      };
    } else {
      notice = { kind: 'info', lines: ['Simboli aggiornati nello schema.'] };
    }
  }

  // Project file on disk (open/save) and its "changed since saved" state.
  const files = new ProjectFiles(store, (kind, lines) => (notice = { kind, lines }));
  const dirty = $derived.by(() => {
    void version;
    return files.dirty(store.doc);
  });
  let menu = $state<'file' | 'sheet' | 'project' | undefined>();
  const RECALC_WIRES_HINT =
    'Rifà i numeri dei fili in ordine di lettura, chiudendo i buchi (i numeri bloccati restano)';

  function showPanel(tab: 'sheet' | 'project') {
    menu = undefined;
    properties?.showTab(tab);
  }

  /** Asks before throwing away changes not saved to disk (the browser copy is replaced too). */
  function confirmDiscard(): boolean {
    const empty = Object.keys(store.doc.elements).length === 0;
    return (
      !dirty ||
      (empty && !files.file) ||
      confirm('Le modifiche al progetto non sono salvate su disco. Continuare?')
    );
  }

  async function fileAction(action: 'new' | 'open' | 'save' | 'saveAs') {
    menu = undefined;
    if ((action === 'new' || action === 'open') && !confirmDiscard()) return;
    if (action === 'new') files.newProject();
    else if (action === 'open') await files.open();
    else if (action === 'save') await files.save();
    else await files.saveAs();
    canvas?.fit();
  }

  async function exportSheet(format: 'svg' | 'png', dpi = 150) {
    menu = undefined;
    const doc = editor.doc;
    const sheet = doc.sheets[editor.sheetId]!;
    const svg = sheetSvg(doc, sheet.id, await fontCss());
    const name = safeFileName(`${doc.meta.title} - ${sheet.title}`, `.${format}`, 'foglio');
    if (format === 'svg') {
      download(name, new Blob([svg], { type: 'image/svg+xml' }));
      return;
    }
    const { width, height } = pngSize(sheet, dpi);
    try {
      download(name, await svgToPng(svg, width, height));
    } catch (e) {
      notice = { kind: 'error', lines: ['PNG non creato.', String((e as Error).message ?? e)] };
    }
  }

  /** PDF with one page per sheet; linked sheet references become links. */
  async function exportPdf(all: boolean) {
    menu = undefined;
    const doc = store.doc;
    const sheets = all ? doc.sheetOrder : [editor.sheetId];
    const sheetTitle = doc.sheets[editor.sheetId]!.title;
    const name = all
      ? safeFileName(doc.meta.title, '.pdf')
      : safeFileName(`${doc.meta.title} - ${sheetTitle}`, '.pdf', 'foglio');
    notice = { kind: 'info', lines: ['Creazione del PDF…'] };
    try {
      download(name, await buildPdf(doc, sheets));
      notice = undefined;
    } catch (e) {
      notice = { kind: 'error', lines: ['PDF non creato.', String((e as Error).message ?? e)] };
    }
  }

  let pdfImport: PdfImportDialog | undefined = $state();

  function importPdf() {
    menu = undefined;
    void pdfImport?.open();
  }

  function pdfImported(sheetId: SheetId, count: number) {
    editor.setSheet(sheetId);
    canvas?.fit();
    notice = {
      kind: 'info',
      lines: [
        count === 1 ? 'Importata 1 pagina.' : `Importate ${count} pagine.`,
        'Nella scheda Foglio: raddrizza o adatta lo sfondo alla cornice e regola la trasparenza. Lo strumento Copertura (C) nasconde le parti da ridisegnare.',
      ],
    };
  }

  async function print(all: boolean) {
    menu = undefined;
    const sheets = all ? store.doc.sheetOrder : [editor.sheetId];
    printSheets(store.doc, sheets, await fontCss());
  }

  /** File shortcuts work even while typing in a field. */
  function fileShortcut(e: KeyboardEvent): boolean {
    if (e.type !== 'keydown' || !(e.ctrlKey || e.metaKey)) return false;
    const k = e.key.toLowerCase();
    if (k === 's') void fileAction(e.shiftKey ? 'saveAs' : 'save');
    else if (k === 'o') void fileAction('open');
    else if (k === 'p') void print(true);
    else return false;
    (document.activeElement as HTMLElement | null)?.blur();
    return true;
  }
</script>

<svelte:window onkeydown={onkey} onkeyup={onkey} />

<div class="workspace">
  <aside class="library">
    <h3>Libreria</h3>
    {#if library.error}<p class="notice error">{library.error}</p>{/if}
    <LibraryPanel
      items={library.items}
      {recent}
      currentId={view.ghost?.symbol.id}
      onopen={placeFromLibrary}
      onfavorite={(item) => library.setFavorite(item.symbol.id, !item.favorite)}
      onremove={(item) => {
        const question = item.modified
          ? `Ripristinare «${item.symbol.name}» com'era in origine? La tua versione andrà persa.`
          : `Eliminare «${item.symbol.name}» dalla libreria?`;
        if (confirm(question)) void library.remove(item.symbol.id);
      }}
    />
  </aside>

  <section class="center">
    <div class="toolbar" role="toolbar" aria-label="Strumenti">
      <strong class="title" title="Titolo del progetto (modificabile nel pannello a destra)"
        >{view.title || '(senza titolo)'}</strong
      >
      <span
        class="file"
        class:dirty
        title={dirty
          ? 'Modifiche non salvate su disco (una copia è comunque salvata nel browser)'
          : 'Salvato su disco'}
        >{files.file ? files.file.name : 'non salvato su disco'}{dirty ? ' •' : ''}</span
      >
      <span class="save" class:pending={saveState === 'pending'}>
        {saveState === 'off'
          ? 'copia nel browser non disponibile'
          : saveState === 'pending'
            ? 'copia nel browser…'
            : 'copia nel browser ✓'}
      </span>
      <span class="sep"></span>
      <button
        class:active={view.tool === 'select'}
        title="Seleziona (S)"
        onclick={() => editor.setTool('select')}>⬚ Seleziona</button
      >
      <button
        class:active={view.tool === 'wire'}
        title="Filo (W)"
        onclick={() => editor.setTool('wire')}>⌐ Filo</button
      >
      <button
        class:active={view.tool === 'text'}
        title="Testo libero (T): clic sul foglio, poi scrivi nel pannello"
        onclick={() => editor.setTool('text')}>T Testo</button
      >
      <button
        class:active={view.tool === 'mask'}
        title="Copertura (C): trascina per un rettangolo, oppure clic punto per punto per un poligono"
        onclick={() => editor.setTool('mask')}>▭ Copertura</button
      >
      <span class="sep"></span>
      <button
        title={view.undo ? `Annulla: ${view.undo} (Ctrl+Z)` : 'Annulla'}
        disabled={!view.undo}
        onclick={() => editor.undo()}>↶</button
      >
      <button
        title={view.redo ? `Ripeti: ${view.redo} (Ctrl+Y)` : 'Ripeti'}
        disabled={!view.redo}
        onclick={() => editor.redo()}>↷</button
      >
      <span class="sep"></span>
      <button title="Riduci (−)" onclick={() => canvas?.zoom(1 / 1.2)}>−</button>
      <button title="Ingrandisci (+)" onclick={() => canvas?.zoom(1.2)}>+</button>
      <button title="Adatta al foglio (0)" onclick={() => canvas?.fit()}>Adatta</button>
      <label class="check"><input type="checkbox" bind:checked={showGrid} /> Griglia</label>
      <label
        class="check"
        title="Inserendo o spostando un simbolo, i suoi terminali liberi si collegano ai terminali allineati e rivolti verso di lui"
        ><input type="checkbox" bind:checked={autoConnect} /> Collegamenti automatici</label
      >
      {#if conflicts.length}
        <button
          class="warn"
          title="Potenziali con più numeri possibili: scegli quello giusto"
          onclick={() => (showConflicts = !showConflicts)}
          >⚠ {conflicts.length} {conflicts.length === 1 ? 'conflitto' : 'conflitti'}</button
        >
      {/if}
      <span class="spacer"></span>
      <div class="menu">
        <button onclick={() => (menu = menu === 'file' ? undefined : 'file')}>File ▾</button>
        {#if menu === 'file'}
          <div class="menu-items right">
            <button onclick={() => fileAction('new')}>Nuovo progetto</button>
            <button onclick={() => fileAction('open')}>Apri… <kbd>Ctrl+O</kbd></button>
            <button onclick={() => fileAction('save')}
              >{files.writeInPlace ? 'Salva' : 'Salva (scarica)'} <kbd>Ctrl+S</kbd></button
            >
            <button onclick={() => fileAction('saveAs')}
              >Salva con nome… <kbd>Ctrl+Maiusc+S</kbd></button
            >
            {#if files.recent.length}
              <div class="menu-label">Recenti</div>
              {#each files.recent as r (r.name)}
                <button
                  onclick={() => {
                    menu = undefined;
                    if (confirmDiscard()) void files.openRecent(r).then(() => canvas?.fit());
                  }}>{r.name}</button
                >
              {/each}
            {/if}
          </div>
        {/if}
      </div>
      <div class="menu">
        <button onclick={() => (menu = menu === 'sheet' ? undefined : 'sheet')}>Foglio ▾</button>
        {#if menu === 'sheet'}
          <div class="menu-items right">
            <div class="menu-label">Ricalcola nel foglio corrente</div>
            <button title={RECALC_WIRES_HINT} onclick={() => recalc(editor.sheetId)}
              >Numeri dei fili</button
            >
            <button onclick={() => recalcLabels(editor.sheetId)}
              >Sigle automatiche (es. {'{foglio}'}K{'{n}'})</button
            >
            <div class="menu-label">Esporta</div>
            <button onclick={() => exportSheet('svg')}>SVG</button>
            <button onclick={() => exportSheet('png', 150)}>PNG (150 dpi)</button>
            <button onclick={() => exportSheet('png', 300)}>PNG (300 dpi)</button>
            <button onclick={() => exportPdf(false)}>PDF</button>
            <div class="menu-sep"></div>
            <button onclick={() => print(false)}>Stampa…</button>
            <button onclick={() => showPanel('sheet')}>Impostazioni del foglio</button>
          </div>
        {/if}
      </div>
      <div class="menu">
        <button onclick={() => (menu = menu === 'project' ? undefined : 'project')}
          >Progetto ▾</button
        >
        {#if menu === 'project'}
          <div class="menu-items right">
            <div class="menu-label">Ricalcola in tutto il progetto</div>
            <button title={RECALC_WIRES_HINT} onclick={() => recalc(undefined)}
              >Numeri dei fili</button
            >
            <button onclick={() => recalcLabels(undefined)}
              >Sigle automatiche (es. {'{foglio}'}K{'{n}'})</button
            >
            <button onclick={() => recalcTerminals(undefined)}
              >Morsetti di tutte le morsettiere</button
            >
            <button
              disabled={!selectedStrip}
              onclick={() => recalcTerminals(selectedStrip)}
              title="Seleziona un morsetto per scegliere la morsettiera"
              >Morsetti della morsettiera selezionata</button
            >
            <div class="menu-label">Importa</div>
            <button
              title="Ogni pagina diventa lo sfondo di un nuovo foglio, da coprire e ridisegnare"
              onclick={importPdf}>PDF come fogli…</button
            >
            <div class="menu-label">Esporta</div>
            <button onclick={() => exportPdf(true)}
              >PDF di tutti i fogli (con i rimandi cliccabili)</button
            >
            <button onclick={() => openTables(true)}>PDF di tutti i fogli e tabelle…</button>
            <button onclick={() => openTables(false)}
              >Tabelle in PDF (fili, dispositivi, cavi, morsettiere)…</button
            >
            <div class="menu-sep"></div>
            <button onclick={() => print(true)}>Stampa tutti i fogli… <kbd>Ctrl+P</kbd></button>
            <button onclick={() => showPanel('project')}>Impostazioni del progetto</button>
          </div>
        {/if}
      </div>
    </div>
    {#if showConflicts && conflicts.length}
      <ConflictsPanel {editor} {conflicts} onclose={() => (showConflicts = false)} />
    {/if}
    {#if updates.length > 0}
      <div class="notice update">
        <ul>
          <li>
            {updates.length === 1
              ? 'Un simbolo usato nello schema è stato aggiornato in libreria:'
              : `${updates.length} simboli usati nello schema sono stati aggiornati in libreria:`}
          </li>
          {#each updates as u (u.project.id)}
            <li>
              {u.library.name} — versione {u.project.version} → {u.library.version}, {u.uses}
              {u.uses === 1 ? 'elemento' : 'elementi'}
            </li>
          {/each}
        </ul>
        <div class="actions">
          <button onclick={applyUpdates}>Aggiorna nello schema</button>
          <button onclick={dismissUpdates}>Non ora</button>
        </div>
      </div>
    {/if}
    {#if notice}
      <div class="notice {notice.kind}">
        <ul>
          {#each notice.lines as line, i (i)}<li>{line}</li>{/each}
        </ul>
        <button class="close" title="Chiudi" onclick={() => (notice = undefined)}>×</button>
      </div>
    {/if}
    <div class="canvas">
      <SchematicCanvas
        bind:this={canvas}
        {editor}
        {version}
        {showGrid}
        onview={(s) => (scale = s)}
        ondblelement={dblElement}
      />
    </div>
    <footer>
      <SheetTabs {editor} {version} />
      <span class="coords">
        {#if view.cursor}X {view.cursor.x} · Y {view.cursor.y} mm{/if}
      </span>
      <span class="zoom">{Math.round(scale * 100) / 100} px/mm</span>
      <span class="hint">{hint}</span>
    </footer>
  </section>

  <aside class="side">
    <SchemaProperties bind:this={properties} {editor} {version} {titleBlocks} />
  </aside>
</div>

<PdfImportDialog
  bind:this={pdfImport}
  {store}
  onimported={pdfImported}
  onerror={(lines) => (notice = { kind: 'error', lines })}
/>

<dialog bind:this={tablesDialog}>
  <p>
    {tablesWithSheets
      ? 'PDF di tutti i fogli seguiti dalle tabelle:'
      : 'PDF delle tabelle del progetto:'}
  </p>
  <div class="kinds">
    {#each LIST_KINDS as kind (kind)}
      <label
        ><input
          type="checkbox"
          checked={tableKinds.includes(kind)}
          onchange={(e) =>
            (tableKinds = e.currentTarget.checked
              ? LIST_KINDS.filter((k) => k === kind || tableKinds.includes(k))
              : tableKinds.filter((k) => k !== kind))}
        />
        {LIST_NAMES[kind]}</label
      >
    {/each}
  </div>
  <p class="dialog-hint">
    Le pagine hanno formato, cornice e cartiglio dei fogli e sono numerate dopo l'ultimo foglio.
  </p>
  <div class="dialog-actions">
    <button disabled={tableKinds.length === 0} onclick={exportTables}>Crea il PDF</button>
    <button onclick={() => tablesDialog.close()}>Annulla</button>
  </div>
</dialog>

<dialog bind:this={versionDialog} oncancel={() => chooseVersion('cancel')}>
  <p>
    Il simbolo «{versionName}» nella libreria è diverso dalla versione già usata in questo progetto.
  </p>
  <div class="dialog-actions">
    <button onclick={() => chooseVersion('update')}>Aggiorna tutte le copie nel progetto</button>
    <button onclick={() => chooseVersion('keep')}>Usa la versione del progetto</button>
    <button onclick={() => chooseVersion('cancel')}>Annulla</button>
  </div>
</dialog>

<style>
  .workspace {
    display: grid;
    grid-template-columns: 250px 1fr 280px;
    grid-template-rows: minmax(0, 1fr);
    height: 100%;
  }
  aside {
    background: var(--panel);
    overflow-y: auto;
  }
  .library {
    border-right: 1px solid var(--border);
    padding: 0 0.75rem;
  }
  .side {
    border-left: 1px solid var(--border);
  }
  h3 {
    margin: 1rem 0 0.5rem;
    font-size: 0.95rem;
  }
  .center {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }
  .toolbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.2rem;
    padding: 0.35rem 0.5rem;
    background: var(--panel);
    border-bottom: 1px solid var(--border);
  }
  .toolbar button {
    padding: 0.2rem 0.5rem;
    border: 1px solid transparent;
    border-radius: 4px;
    background: none;
    cursor: pointer;
  }
  .toolbar button:hover:not(:disabled) {
    border-color: var(--border);
  }
  .toolbar button.active {
    background: #e3edfc;
    border-color: var(--accent);
    color: var(--accent);
  }
  .title {
    max-width: 14rem;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .save {
    color: var(--muted);
    font-size: 0.8rem;
    margin-left: 0.4rem;
  }
  .save.pending {
    color: var(--warning);
  }
  .check {
    display: flex;
    align-items: center;
    gap: 0.25rem;
    font-size: 0.85rem;
    margin-left: 0.4rem;
  }
  .sep {
    width: 1px;
    height: 1.4rem;
    background: var(--border);
    margin: 0 0.3rem;
  }
  .spacer {
    flex: 1;
  }
  .menu {
    position: relative;
  }
  .toolbar button.warn {
    color: var(--warning);
    border-color: var(--warning);
    background: #fff8e6;
  }
  .menu-items {
    position: absolute;
    top: 100%;
    left: 0;
    z-index: 10;
    display: flex;
    flex-direction: column;
    min-width: 11rem;
    background: var(--panel);
    border: 1px solid var(--border);
    border-radius: 4px;
    box-shadow: 0 2px 8px rgb(0 0 0 / 0.15);
  }
  .menu-items button {
    display: flex;
    justify-content: space-between;
    gap: 1rem;
    text-align: left;
    border-radius: 0;
    padding: 0.35rem 0.6rem;
    white-space: nowrap;
  }
  .menu-items.right {
    left: auto;
    right: 0;
  }
  .menu-label {
    padding: 0.35rem 0.6rem 0.15rem;
    font-size: 0.75rem;
    color: var(--muted);
    border-top: 1px solid var(--border);
  }
  .menu-sep {
    margin-top: 0.2rem;
    border-top: 1px solid var(--border);
  }
  kbd {
    font-family: inherit;
    font-size: 0.75rem;
    color: var(--muted);
  }
  .file {
    color: var(--muted);
    font-size: 0.8rem;
    max-width: 14rem;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .file.dirty {
    color: var(--warning);
  }
  .canvas {
    flex: 1;
    min-height: 0;
  }
  footer {
    display: flex;
    gap: 1rem;
    align-items: flex-start;
    padding: 0 0.75rem 0.3rem;
    background: var(--panel);
    border-top: 1px solid var(--border);
    font-size: 0.8rem;
    white-space: nowrap;
    overflow: hidden;
  }
  footer > span {
    padding-top: 0.25rem;
  }
  .coords {
    min-width: 9rem;
    font-variant-numeric: tabular-nums;
  }
  .zoom {
    color: var(--muted);
  }
  .hint {
    color: var(--muted);
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .notice {
    position: relative;
    padding: 0.4rem 2rem 0.4rem 0.75rem;
    font-size: 0.85rem;
    border-bottom: 1px solid var(--border);
    background: #eef5ee;
  }
  .notice.update {
    background: #eef3fd;
  }
  .notice .actions {
    display: flex;
    gap: 0.4rem;
    margin-top: 0.3rem;
  }
  .notice.error {
    background: #fdecea;
    color: var(--error);
  }
  .notice ul {
    margin: 0;
    padding-left: 1rem;
  }
  .notice li:first-child {
    list-style: none;
    margin-left: -1rem;
    font-weight: 600;
  }
  .library .notice {
    padding: 0.4rem;
    border: none;
  }
  .close {
    position: absolute;
    top: 0.25rem;
    right: 0.4rem;
    border: none;
    background: none;
    font-size: 1rem;
    cursor: pointer;
    color: inherit;
  }
  dialog {
    border: 1px solid var(--border);
    border-radius: 6px;
    max-width: 30rem;
  }
  .kinds {
    display: flex;
    flex-direction: column;
    gap: 0.3rem;
    margin: 0.5rem 0;
  }
  .dialog-hint {
    font-size: 0.8rem;
    color: var(--muted);
  }
  .dialog-actions {
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
  }
</style>
