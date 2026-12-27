<script lang="ts">
  import type { TimelineCard } from "../../shared/protocol";
  import { yearColor, yearTint } from "../lib/year-color";

  let {
    card,
    highlight = null,
    compact = false,
    fill = false,
    mini = false,
  }: {
    card: TimelineCard;
    /** Marks the song of the round just played. */
    highlight?: "kept" | "joker" | null;
    /** Smaller tiles on wide screens, for showing several timelines at once. */
    compact?: boolean;
    /** On wide screens the tile takes the width of its grid column instead of a fixed width. */
    fill?: boolean;
    /** On phones a small tile (year and title) instead of a row. */
    mini?: boolean;
  } = $props();
</script>

<!-- A row on phones; a tile on wide screens, where the timeline runs from left to right.
     The color comes from the year, so a sorted timeline forms a rainbow. -->
<div
  class="flex items-center rounded-2xl border-2 lg:h-full {mini ? 'flex-col gap-0 px-1 py-1.5 text-center' : 'gap-3 px-3 py-2'} lg:flex-col lg:gap-1.5 lg:text-center
    {fill ? 'lg:w-full lg:px-1 xl:px-2' : compact ? 'lg:w-28 lg:px-2' : 'lg:w-32 lg:px-2'} {compact || fill ? 'lg:py-2' : 'lg:py-3'}
    {highlight === 'kept'
    ? 'animate-pop ring-2 ring-white/80 ring-offset-2 ring-offset-transparent'
    : highlight === 'joker'
      ? 'animate-pop ring-2 ring-amber-300/90'
      : ''}"
  style={yearTint(card.year)}
>
  <span
    class="shrink-0 text-center font-black tabular-nums lg:w-auto {mini ? '' : 'w-16'}
      {mini ? 'text-lg lg:text-base xl:text-xl' : fill ? 'text-2xl lg:text-base xl:text-xl' : compact ? 'text-2xl lg:text-xl' : 'text-2xl'}"
    style="color: {yearColor(card.year)}"
  >
    {card.year}
  </span>
  {#if card.cover}
    <img
      src={card.cover}
      alt=""
      class="h-10 w-10 shrink-0 rounded-lg object-cover {mini ? 'hidden lg:block' : ''} {compact || fill ? '' : 'lg:h-14 lg:w-14'}"
      loading="lazy"
    />
  {/if}
  <span class="min-w-0 lg:w-full lg:flex-none {mini ? 'w-full' : 'flex-1'}">
    <span
      class="block truncate font-semibold lg:line-clamp-2 lg:leading-tight lg:whitespace-normal {mini ? 'text-[0.65rem]' : ''}
        {fill ? 'lg:text-xs xl:text-sm' : 'lg:text-sm'}">{card.title}</span
    >
    <span class="truncate text-sm text-white/55 lg:mt-0.5 lg:block {mini ? 'hidden' : 'block'} {fill ? 'lg:text-[0.65rem] xl:text-xs' : 'lg:text-xs'}"
      >{card.artist}</span
    >
  </span>
  {#if highlight === "joker"}<span class="text-sm" title="Mit Joker gerettet">🃏</span>{/if}
</div>
