<script lang="ts">
  import type { TimelineCard } from "../../shared/protocol";

  let {
    card,
    highlight = null,
  }: {
    card: TimelineCard;
    /** Marks the song of the round just played. */
    highlight?: "kept" | "joker" | null;
  } = $props();
</script>

<div
  class="flex items-center gap-3 rounded-2xl border-2 px-3 py-2 {highlight === 'kept'
    ? 'animate-pop border-emerald-400/80 bg-emerald-400/10'
    : highlight === 'joker'
      ? 'animate-pop border-amber-300/80 bg-amber-400/10'
      : 'border-white/10 bg-white/[0.05]'}"
>
  <span class="w-16 shrink-0 text-center text-2xl font-black tabular-nums gradient-text">{card.year}</span>
  {#if card.cover}
    <img src={card.cover} alt="" class="h-10 w-10 shrink-0 rounded-lg object-cover" loading="lazy" />
  {/if}
  <span class="min-w-0 flex-1">
    <span class="block truncate font-semibold">{card.title}</span>
    <span class="block truncate text-sm text-white/55">{card.artist}</span>
  </span>
  {#if highlight === "joker"}<span class="text-sm" title="Mit Joker gerettet">🃏</span>{/if}
</div>
