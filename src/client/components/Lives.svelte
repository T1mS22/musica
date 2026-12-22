<script lang="ts">
  /** Lives left in co-op mode; `lives` is null when they are unlimited. */
  let { lives, max }: { lives: number | null; max: number } = $props();
</script>

<span class="rounded-xl bg-rose-400/15 px-3 py-1.5 text-rose-100" title={lives === null ? "Unendlich viele Leben" : `${lives} von ${max} Leben`}>
  {#if lives === null}
    ❤️ ∞
  {:else}
    {#each { length: max } as _, i (i)}<span class={i < lives ? "" : "opacity-25 grayscale"}>❤️</span>{/each}
  {/if}
</span>
