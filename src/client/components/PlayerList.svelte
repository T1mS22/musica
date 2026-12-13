<script lang="ts">
  import type { PublicPlayer } from "../../shared/protocol";

  let {
    players,
    hostId,
    meId,
    showScores = false,
  }: { players: PublicPlayer[]; hostId: string | null; meId: string; showScores?: boolean } = $props();

  const sorted = $derived(showScores ? [...players].sort((a, b) => b.score - a.score) : players);
</script>

<ul class="flex flex-col gap-2">
  {#each sorted as p (p.id)}
    <li class="flex items-center gap-3 rounded-2xl bg-white/5 px-3 py-2.5 {p.connected ? '' : 'opacity-40'}">
      <span
        class="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-pink-500/80 to-indigo-500/80 font-bold"
      >
        {p.name.slice(0, 1).toUpperCase()}
      </span>
      <span class="min-w-0 flex-1 truncate font-medium">
        {p.name}
        {#if p.id === meId}<span class="text-white/40"> (du)</span>{/if}
      </span>
      {#if p.id === hostId}<span title="Host" class="text-amber-300">♛</span>{/if}
      {#if !p.connected}<span class="text-xs text-white/50">offline</span>{/if}
      {#if showScores}<span class="font-mono font-semibold tabular-nums">{p.score}</span>{/if}
    </li>
  {/each}
</ul>
