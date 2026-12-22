<script lang="ts">
  import type { PublicState } from "../../shared/protocol";
  import type { RoomConnection } from "../lib/connection.svelte";
  import { timelineRanking } from "../../shared/timeline";
  import Timeline from "./Timeline.svelte";
  import SavedNote from "./SavedNote.svelte";

  let { game, conn }: { game: PublicState; conn: RoomConnection } = $props();

  const isHost = $derived(game.hostId === conn.playerId);
  const host = $derived(game.players.find((p) => p.id === game.hostId));
  const medals = ["🥇", "🥈", "🥉"];

  const stats = $derived(
    timelineRanking(game.players).map((p) => {
      let correct = 0;
      let guesses = 0;
      let jokers = 0;
      for (const round of game.history) {
        const r = round.results[p.id];
        if (r?.correct) correct++;
        if (r?.guessCorrect) guesses++;
        if (r?.joker) jokers++;
      }
      return { player: p, correct, guesses, jokers };
    }),
  );

  const winner = $derived(stats[0]);
  const isTie = $derived(
    stats.length > 1 && stats[0].player.cards === stats[1].player.cards && stats[0].player.tokens === stats[1].player.tokens,
  );
  /** My own timeline first, then everyone else's by rank. */
  const timelines = $derived(
    [...stats].sort((a, b) => Number(b.player.id === conn.playerId) - Number(a.player.id === conn.playerId)),
  );
  /** One column per card up to the goal (or the longest timeline), so all timelines line up. */
  const columns = $derived(
    Math.max(game.settings.timelineGoal, ...game.players.map((p) => game.timelines[p.id]?.length ?? 0)),
  );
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
    {#if winner}
      <p class="text-white/60">
        mit {winner.player.cards} Karten{winner.player.tokens ? ` und ${winner.player.tokens} ⭐` : ""} nach {game.history.length} Songs
      </p>
    {/if}
  </section>

  <section class="card overflow-x-auto">
    <table class="w-full min-w-[30rem] text-left">
      <thead class="text-xs tracking-widest text-white/45 uppercase">
        <tr>
          <th class="pb-3 font-semibold">Spieler</th>
          <th class="pb-3 text-right font-semibold">Richtig eingeordnet</th>
          <th class="pb-3 text-right font-semibold">Erkannt</th>
          <th class="pb-3 text-right font-semibold">Joker</th>
          <th class="pb-3 text-right font-semibold">Karten</th>
        </tr>
      </thead>
      <tbody class="tabular-nums">
        {#each stats as s, i (s.player.id)}
          <tr class="border-t border-white/10">
            <td class="py-3 font-semibold">
              <span class="mr-1">{medals[i] ?? `${i + 1}.`}</span>
              {s.player.name}{#if s.player.id === conn.playerId}<span class="font-normal text-white/40">&nbsp;(du)</span>{/if}
            </td>
            <td class="py-3 text-right">{s.correct} / {game.history.length}</td>
            <td class="py-3 text-right">{s.guesses}</td>
            <td class="py-3 text-right">{s.jokers}</td>
            <td class="py-3 text-right font-mono text-lg font-bold">🃏 {s.player.cards}</td>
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

  <!-- Two columns of lists on tablets; on wide screens each timeline runs across the full width. -->
  <div class="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-1">
    {#each timelines as s (s.player.id)}
      <section class="card">
        <p class="label">{s.player.id === conn.playerId ? "Dein Zeitstrahl" : `Zeitstrahl von ${s.player.name}`}</p>
        <Timeline cards={game.timelines[s.player.id] ?? []} compact {columns} />
      </section>
    {/each}
  </div>
</div>
