<script lang="ts">
  import type { PublicState } from "../../shared/protocol";
  import { groupPath, groups } from "../lib/groups.svelte";

  /** After a game: whether it was saved, with a link for everyone whose browser knows the group. */
  let { game }: { game: PublicState } = $props();
  const known = $derived(groups.saved.find((g) => g.tag === game.group?.tag));
</script>

{#if game.group && game.saved}
  <p class="text-center text-sm text-white/55">
    {#if game.saved.status === "saving"}
      Spiel wird gespeichert …
    {:else if game.saved.status === "error"}
      <span class="text-rose-200">Das Spiel konnte nicht gespeichert werden.</span>
    {:else}
      Gespeichert in „{game.group.name}“{#if known}
        · <a class="text-pink-200 underline underline-offset-4" href={groupPath(known.id)} target="_blank">Statistik ansehen</a>{/if}
    {/if}
  </p>
{/if}
