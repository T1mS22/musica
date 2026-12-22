<script lang="ts">
  import type { PublicState } from "../../shared/protocol";
  import type { RoomConnection } from "../lib/connection.svelte";
  import { formatSeconds } from "../lib/labels";
  import SavedNote from "./SavedNote.svelte";

  let { game, conn }: { game: PublicState; conn: RoomConnection } = $props();

  const isHost = $derived(game.hostId === conn.playerId);
  const host = $derived(game.players.find((p) => p.id === game.hostId));
  const medals = ["🥇", "🥈", "🥉"];

  const stats = $derived(
    [...game.players]
      .sort((a, b) => b.score - a.score)
      .map((p) => {
        let correct = 0;
        let streak = 0;
        let bestStreak = 0;
        const times: number[] = [];
        for (const round of game.history) {
          const r = round.results[p.id];
          if (r?.correct) {
            correct++;
            streak++;
            bestStreak = Math.max(bestStreak, streak);
            if (r.elapsedMs !== null) times.push(r.elapsedMs);
          } else {
            streak = 0;
          }
        }
        const fastest = times.length ? Math.min(...times) : null;
        const average = times.length ? times.reduce((a, b) => a + b, 0) / times.length : null;
        return { player: p, correct, bestStreak, fastest, average };
      }),
  );

  const winner = $derived(stats[0]);
  const isTie = $derived(stats.length > 1 && stats[0].player.score === stats[1].player.score);
</script>

<div class="flex flex-1 flex-col gap-5">
  <section class="card animate-pop flex flex-col items-center gap-2 py-8 text-center">
    <span class="text-6xl">🏆</span>
    <h2 class="text-4xl font-black sm:text-5xl">
      {#if isTie}
        Unentschieden!
      {:else if winner}
        <span class="gradient-text">{winner.player.name}</span> gewinnt!
      {/if}
    </h2>
    {#if winner}<p class="text-white/60">mit {winner.player.score} Punkten</p>{/if}
  </section>

  <section class="card overflow-x-auto">
    <table class="w-full min-w-[32rem] text-left">
      <thead class="text-xs tracking-widest text-white/45 uppercase">
        <tr>
          <th class="pb-3 font-semibold">Spieler</th>
          <th class="pb-3 text-right font-semibold">Richtig</th>
          <th class="pb-3 text-right font-semibold">Ø Zeit</th>
          <th class="pb-3 text-right font-semibold">Schnellste</th>
          <th class="pb-3 text-right font-semibold">Serie</th>
          <th class="pb-3 text-right font-semibold">Punkte</th>
        </tr>
      </thead>
      <tbody class="tabular-nums">
        {#each stats as s, i (s.player.id)}
          <tr class="border-t border-white/10">
            <td class="py-3 font-semibold">
              <span class="mr-1">{medals[i] ?? `${i + 1}.`}</span>
              {s.player.name}{#if s.player.id === conn.playerId}<span class="font-normal text-white/40"> (du)</span>{/if}
            </td>
            <td class="py-3 text-right">{s.correct} / {game.history.length}</td>
            <td class="py-3 text-right">{s.average !== null ? formatSeconds(s.average) : "–"}</td>
            <td class="py-3 text-right">{s.fastest !== null ? formatSeconds(s.fastest) : "–"}</td>
            <td class="py-3 text-right">{s.bestStreak}</td>
            <td class="py-3 text-right font-mono text-lg font-bold">{s.player.score}</td>
          </tr>
        {/each}
      </tbody>
    </table>
  </section>

  <div class="flex flex-wrap justify-center gap-3">
    {#if isHost}
      <button class="btn-primary px-8 py-4 text-lg" onclick={() => conn.send({ type: "rematch" })}>Revanche!</button>
      <button class="btn-secondary py-4" onclick={() => conn.send({ type: "toLobby" })}>Einstellungen ändern</button>
    {:else}
      <p class="text-white/60">{host?.name ?? "Der Host"} entscheidet, wie es weitergeht …</p>
    {/if}
  </div>
  <SavedNote {game} />

  <section class="card">
    <p class="label">Die Songs dieser Runde</p>
    <ol class="grid gap-2 sm:grid-cols-2">
      {#each game.history as round (round.index)}
        <li>
          <a
            href={round.track.link}
            target="_blank"
            rel="noreferrer"
            class="flex items-center gap-3 rounded-2xl bg-white/5 p-2 transition hover:bg-white/10"
          >
            <img src={round.track.cover} alt="" class="h-12 w-12 shrink-0 rounded-xl object-cover" loading="lazy" />
            <span class="min-w-0 flex-1">
              <span class="block truncate font-medium">{round.track.title}</span>
              <span class="block truncate text-sm text-white/50">{round.track.artist}</span>
            </span>
            {#if round.results[conn.playerId]}
              <span class="pr-2 text-sm">{round.results[conn.playerId].correct ? "✅" : game.settings.buzzer && !round.results[conn.playerId].buzzed ? "–" : "❌"}</span>
            {/if}
          </a>
        </li>
      {/each}
    </ol>
  </section>
</div>
