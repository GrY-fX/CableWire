<script lang="ts">
  import { importSheets, newId } from '@cablewire/core';
  import type { ImportedPage, SheetId, Store } from '@cablewire/core';
  import { SvelteSet } from 'svelte/reactivity';
  import { PDF_TYPES, pickBinary } from '../files/fileAccess.ts';
  import { formatOfPage, openPdf } from '../files/pdfImport.ts';
  import type { PdfFile } from '../files/pdfImport.ts';
  import { loadSheetFormat } from './sheetFormat.ts';

  let {
    store,
    onimported,
    onerror,
  }: {
    store: Store;
    /** The first new sheet, to show it. */
    onimported: (sheetId: SheetId, count: number) => void;
    onerror: (lines: string[]) => void;
  } = $props();

  let dialog: HTMLDialogElement;
  let pdf: PdfFile | undefined;
  let name = $state('');
  let thumbs = $state<string[]>([]);
  let pageCount = $state(0);
  const chosen = new SvelteSet<number>();
  let dpi = $state(200);
  let progress = $state<string | undefined>();
  const pageNumbers = $derived(Array.from({ length: pageCount }, (_, i) => i + 1));

  /** Asks for a PDF and shows its pages to choose from. */
  export async function open() {
    const file = await pickBinary(PDF_TYPES);
    if (!file) return;
    try {
      pdf = await openPdf(file.data);
    } catch (e) {
      onerror(['PDF non leggibile.', String((e as Error).message ?? e)]);
      return;
    }
    name = file.name;
    pageCount = pdf.pages;
    thumbs = [];
    chosen.clear();
    for (let i = 1; i <= pageCount; i++) chosen.add(i);
    progress = undefined;
    dialog.showModal();
    // Thumbnails one after the other: the dialog is usable meanwhile.
    const current = pdf;
    for (let i = 1; i <= pageCount && pdf === current; i++) {
      thumbs[i - 1] = await current.thumbnail(i, 140);
    }
  }

  async function close() {
    dialog.close();
    const p = pdf;
    pdf = undefined;
    await p?.close();
  }

  async function run() {
    const file = pdf;
    if (!file) return;
    const pages = [...chosen].sort((a, b) => a - b);
    const base = loadSheetFormat();
    const imported: ImportedPage[] = [];
    try {
      for (const [i, n] of pages.entries()) {
        progress = `Pagina ${i + 1} di ${pages.length}…`;
        const size = await file.size(n);
        imported.push({
          sheetId: newId<'sheet'>(),
          title: `Pagina ${n}`,
          format: formatOfPage(size.width, size.height, base),
          image: await file.picture(n, dpi),
        });
      }
    } catch (e) {
      progress = undefined;
      onerror(['Pagine non importate.', String((e as Error).message ?? e)]);
      return;
    }
    await close();
    const result = store.run(importSheets, { pages: imported });
    if (!result.ok) onerror(['Pagine non importate.', result.error.message]);
    else onimported(imported[0]!.sheetId!, imported.length);
  }
</script>

<dialog bind:this={dialog} oncancel={() => void close()}>
  <p><strong>{name}</strong>: scegli le pagine da importare come nuovi fogli.</p>
  <div class="select-all">
    <button onclick={() => pageNumbers.forEach((n) => chosen.add(n))}>Tutte</button>
    <button onclick={() => chosen.clear()}>Nessuna</button>
    <span>{chosen.size} di {pageCount}</span>
  </div>
  <div class="pages">
    {#each pageNumbers as n (n)}
      <label class="page" class:off={!chosen.has(n)}>
        {#if thumbs[n - 1]}<img src={thumbs[n - 1]} alt="Pagina {n}" />{:else}<span class="wait"
          ></span>{/if}
        <span
          ><input
            type="checkbox"
            checked={chosen.has(n)}
            onchange={(e) => (e.currentTarget.checked ? chosen.add(n) : chosen.delete(n))}
          />
          Pagina {n}</span
        >
      </label>
    {/each}
  </div>
  <label class="dpi"
    >Risoluzione
    <select bind:value={dpi}>
      <option value={200}>200 dpi (consigliata)</option>
      <option value={150}>150 dpi (file più leggero)</option>
    </select>
  </label>
  <p class="hint">
    Ogni pagina diventa lo sfondo di un nuovo foglio, in scala di grigi. La cornice di CableWire è
    nascosta: si vede quella del PDF.
  </p>
  <div class="actions">
    {#if progress}
      <span>{progress}</span>
    {:else}
      <button disabled={chosen.size === 0} onclick={run}
        >Importa {chosen.size} {chosen.size === 1 ? 'pagina' : 'pagine'}</button
      >
      <button onclick={() => void close()}>Annulla</button>
    {/if}
  </div>
</dialog>

<style>
  dialog {
    border: 1px solid var(--border);
    border-radius: 6px;
    width: min(46rem, 90vw);
  }
  .select-all {
    display: flex;
    gap: 0.4rem;
    align-items: center;
    font-size: 0.85rem;
  }
  .pages {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
    gap: 0.6rem;
    max-height: 55vh;
    overflow: auto;
    margin: 0.6rem 0;
    padding: 0.2rem;
  }
  .page {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.25rem;
    font-size: 0.8rem;
    cursor: pointer;
  }
  .page img,
  .wait {
    width: 140px;
    border: 1px solid var(--border);
    background: #fff;
  }
  .wait {
    height: 99px;
  }
  .page.off img {
    opacity: 0.35;
  }
  .dpi {
    display: flex;
    gap: 0.5rem;
    align-items: center;
  }
  .hint {
    font-size: 0.8rem;
    color: var(--muted);
  }
  .actions {
    display: flex;
    gap: 0.4rem;
  }
</style>
