<script lang="ts">
  import type { TimelineCard } from "../../shared/protocol";
  import TimelineCardView from "./TimelineCardView.svelte";

  let {
    cards,
    highlightId = null,
    highlight = null,
    compact = false,
    columns = 0,
    ghostAt = null,
  }: {
    cards: TimelineCard[];
    highlightId?: number | null;
    highlight?: "kept" | "joker" | null;
    compact?: boolean;
    /**
     * On wide screens, splits the row into this many equal columns (e.g. the goal), so the
     * timeline fits in one row and several timelines line up. 0 lets the tiles wrap.
     */
    columns?: number;
    /** Shows an unknown song in front of this card (or at the end). */
    ghostAt?: number | null;
  } = $props();
</script>

{#snippet ghost()}
  <li class="flex min-h-20 items-center justify-center rounded-2xl border-2 border-dashed border-pink-400 bg-pink-500/15 text-4xl font-black text-pink-300">?</li>
{/snippet}

<!-- Top to bottom on phones, left to right on wide screens. -->
<ol
  class="flex flex-col gap-2 {columns
    ? 'lg:grid lg:grid-cols-[repeat(var(--cols),minmax(0,1fr))]'
    : 'lg:flex-row lg:flex-wrap lg:items-stretch'}"
  style={columns ? `--cols: ${columns}` : undefined}
>
  {#each cards as card, i (card.id)}
    {#if ghostAt === i}{@render ghost()}{/if}
    <li><TimelineCardView {card} {compact} fill={columns > 0} highlight={card.id === highlightId ? highlight : null} /></li>
  {:else}
    <li class="rounded-2xl border-2 border-dashed border-white/10 px-4 py-6 text-center text-white/40 lg:col-span-full">Noch keine Karten</li>
  {/each}
  {#if ghostAt !== null && ghostAt >= cards.length}{@render ghost()}{/if}
</ol>
