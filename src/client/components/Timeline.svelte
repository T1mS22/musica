<script lang="ts">
  import type { TimelineCard } from "../../shared/protocol";
  import TimelineCardView from "./TimelineCardView.svelte";

  let {
    cards,
    highlightId = null,
    highlight = null,
    compact = false,
  }: {
    cards: TimelineCard[];
    highlightId?: number | null;
    highlight?: "kept" | "joker" | null;
    compact?: boolean;
  } = $props();
</script>

<!-- Top to bottom on phones, left to right (wrapping) on wide screens. -->
<ol class="flex flex-col gap-2 lg:flex-row lg:flex-wrap lg:items-stretch">
  {#each cards as card (card.id)}
    <li><TimelineCardView {card} {compact} highlight={card.id === highlightId ? highlight : null} /></li>
  {:else}
    <li class="rounded-2xl border-2 border-dashed border-white/10 px-4 py-6 text-center text-white/40">Noch keine Karten</li>
  {/each}
</ol>
