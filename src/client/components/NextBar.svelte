<script lang="ts">
  import { REVEAL_MS, type RevealInfo } from "../../shared/protocol";
  import type { RoomConnection } from "../lib/connection.svelte";

  /** Time until the next round, and the host's button to skip it. */
  let { reveal, conn, isHost }: { reveal: RevealInfo; conn: RoomConnection; isHost: boolean } = $props();

  let now = $state(Date.now());
  $effect(() => {
    const id = setInterval(() => (now = Date.now()), 100);
    return () => clearInterval(id);
  });
  const nextIn = $derived(Math.max(0, conn.toLocalTime(reveal.nextAt) - now));
</script>

<div class="flex flex-col items-center gap-3">
  <div class="h-1.5 w-full max-w-sm overflow-hidden rounded-full bg-white/10">
    <div class="h-full rounded-full bg-white/40" style="width: {(nextIn / REVEAL_MS) * 100}%"></div>
  </div>
  {#if isHost}
    <button class="btn-primary" onclick={() => conn.send({ type: "next" })}>
      {reveal.last ? "Zum Endstand" : "Nächster Song"} →
    </button>
  {:else}
    <p class="text-sm text-white/50">Gleich geht's weiter …</p>
  {/if}
</div>
