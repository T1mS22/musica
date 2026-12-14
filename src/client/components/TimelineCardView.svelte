<script lang="ts">
  import type { TimelineCard } from "../../shared/protocol";
  import { yearColor, yearTint } from "../lib/year-color";

  let {
    card,
    highlight = null,
    compact = false,
  }: {
    card: TimelineCard;
    /** Marks the song of the round just played. */
    highlight?: "kept" | "joker" | null;
    /** Smaller tiles on wide screens, for showing several timelines at once. */
    compact?: boolean;
  } = $props();
</script>

<!-- A row on phones; a tile on wide screens, where the timeline runs from left to right.
     The color comes from the year, so a sorted timeline forms a rainbow. -->
<div
  class="flex items-center gap-3 rounded-2xl border-2 px-3 py-2 lg:h-full lg:flex-col lg:gap-1.5 lg:px-2 lg:text-center
    {compact ? 'lg:w-28 lg:py-2' : 'lg:w-32 lg:py-3'}
    {highlight === 'kept'
    ? 'animate-pop ring-2 ring-white/80 ring-offset-2 ring-offset-transparent'
    : highlight === 'joker'
      ? 'animate-pop ring-2 ring-amber-300/90'
      : ''}"
  style={yearTint(card.year)}
>
  <span
    class="w-16 shrink-0 text-center font-black tabular-nums lg:w-auto {compact ? 'text-2xl lg:text-xl' : 'text-2xl'}"
    style="color: {yearColor(card.year)}"
  >
    {card.year}
  </span>
  {#if card.cover}
    <img
      src={card.cover}
      alt=""
      class="h-10 w-10 shrink-0 rounded-lg object-cover {compact ? '' : 'lg:h-14 lg:w-14'}"
      loading="lazy"
    />
  {/if}
  <span class="min-w-0 flex-1 lg:w-full lg:flex-none">
    <span class="block truncate font-semibold lg:line-clamp-2 lg:text-sm lg:leading-tight lg:whitespace-normal">{card.title}</span>
    <span class="block truncate text-sm text-white/55 lg:mt-0.5 lg:text-xs">{card.artist}</span>
  </span>
  {#if highlight === "joker"}<span class="text-sm" title="Mit Joker gerettet">🃏</span>{/if}
</div>
