<script lang="ts">
  import { DEFAULT_GRID } from '@cablewire/core';
  import type { GridStyle } from '@cablewire/core';

  // Options of the reference grid (docs/reference-grid-design.md), for the project or a
  // sheet. Only the values different from today's frame are kept.
  let { style, onchange }: { style: GridStyle | undefined; onchange: (next: GridStyle) => void } =
    $props();

  const g = $derived({ ...DEFAULT_GRID, ...style });

  function set(change: Partial<GridStyle>) {
    const next: Record<string, unknown> = { ...style, ...change };
    for (const key of Object.keys(next) as (keyof GridStyle)[]) {
      if (next[key] === DEFAULT_GRID[key]) delete next[key];
    }
    onchange(next as GridStyle);
  }
</script>

<div class="fields">
  <label class="check wide"
    ><input
      type="checkbox"
      checked={g.colNumbers}
      onchange={(e) => set({ colNumbers: e.currentTarget.checked })}
    /> Numeri di colonna (in alto)</label
  >
  <label
    >Prima colonna
    <select
      value={String(g.colStart)}
      onchange={(e) => set({ colStart: e.currentTarget.value === '0' ? 0 : 1 })}
    >
      <option value="1">1</option>
      <option value="0">0</option>
    </select>
  </label>
  <label
    >Righe (a sinistra)
    <select
      value={g.rows}
      onchange={(e) => set({ rows: e.currentTarget.value as Required<GridStyle>['rows'] })}
    >
      <option value="letters">Lettere (A, B, C…)</option>
      <option value="numbers">Numeri</option>
      <option value="hidden">Nascoste</option>
    </select>
  </label>
  <label
    >Prima riga
    <select
      value={String(g.rowStart)}
      disabled={g.rows !== 'numbers'}
      title={g.rows === 'numbers' ? '' : 'Con le lettere si parte da A'}
      onchange={(e) => set({ rowStart: e.currentTarget.value === '0' ? 0 : 1 })}
    >
      <option value="1">1</option>
      <option value="0">0</option>
    </select>
  </label>
  <label class="check wide"
    ><input
      type="checkbox"
      checked={g.colIncludesBand}
      disabled={g.rows === 'hidden'}
      onchange={(e) => set({ colIncludesBand: e.currentTarget.checked })}
    /> La prima colonna comprende la fascia delle righe</label
  >
  <label class="check wide"
    ><input
      type="checkbox"
      checked={g.rowIncludesBand}
      disabled={!g.colNumbers}
      onchange={(e) => set({ rowIncludesBand: e.currentTarget.checked })}
    /> La prima riga comprende la fascia delle colonne</label
  >
</div>

<style>
  .fields {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 0.4rem 0.6rem;
  }
  label {
    display: flex;
    flex-direction: column;
    gap: 0.15rem;
    font-size: 0.8rem;
    color: var(--muted);
  }
  label.check {
    flex-direction: row;
    align-items: center;
    gap: 0.4rem;
    color: inherit;
  }
  .wide {
    grid-column: 1 / -1;
  }
  select {
    width: 100%;
    box-sizing: border-box;
    padding: 0.2rem 0.35rem;
    border: 1px solid var(--border);
    border-radius: 3px;
    color: #1d2329;
  }
</style>
