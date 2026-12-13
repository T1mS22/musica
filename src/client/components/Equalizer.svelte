<script lang="ts">
  let { playing = true, bars = 5 }: { playing?: boolean; bars?: number } = $props();
</script>

<div class="flex h-16 items-end gap-1.5" aria-hidden="true">
  {#each Array.from({ length: bars }, (_, i) => i) as i (i)}
    <span
      class="block h-full w-2.5 origin-bottom rounded-full bg-gradient-to-t from-pink-500 to-indigo-400 transition-transform"
      style="animation: eq {0.7 + (i % 3) * 0.18}s ease-in-out {i * 0.11}s infinite; animation-play-state: {playing
        ? 'running'
        : 'paused'}; {playing ? '' : 'transform: scaleY(0.2)'}"
    ></span>
  {/each}
</div>
