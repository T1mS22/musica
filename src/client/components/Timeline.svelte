<script lang="ts">
  import type { TimelineCard } from "../../shared/protocol";
  import TimelineCardView from "./TimelineCardView.svelte";

  let {
    cards,
    highlightId = null,
    highlight = null,
  }: {
    cards: TimelineCard[];
    highlightId?: number | null;
    highlight?: "kept" | "joker" | null;
  } = $props();
</script>

<ol class="flex flex-col gap-2">
  {#each cards as card (card.id)}
    <li><TimelineCardView {card} highlight={card.id === highlightId ? highlight : null} /></li>
  {:else}
    <li class="rounded-2xl border-2 border-dashed border-white/10 px-4 py-6 text-center text-white/40">Noch keine Karten</li>
  {/each}
</ol>
