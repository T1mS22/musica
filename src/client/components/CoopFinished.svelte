<script lang="ts">
  import type { CoopState, PublicState } from "../../shared/protocol";
  import type { RoomConnection } from "../lib/connection.svelte";
  import { coopColumns } from "../lib/timeline";
  import Timeline from "./Timeline.svelte";

  let { game, coop, conn }: { game: PublicState; coop: CoopState; conn: RoomConnection } = $props();

  const isHost = $derived(game.hostId === conn.playerId);
  const host = $derived(game.players.find((p) => p.id === game.hostId));

  const stats = $derived(
    game.players.map((p) => {
      let turns = 0;
      let correct = 0;
      let guesses = 0;
      for (const round of game.history) {
        if (round.coop?.activeId === p.id) {
          turns++;
          if (round.coop.correct) correct++;
        }
        if (round.results[p.id]?.guessCorrect) guesses++;
      }
      return { player: p, turns, correct, guesses };
    }),
  );
</script>

<div class="flex flex-1 flex-col gap-5">
  <section class="card animate-pop flex flex-col items-center gap-2 py-8 text-center">
    <span class="text-6xl">🤝</span>
    <h2 class="text-4xl font-black sm:text-5xl"><span class="gradient-text">{coop.cards.length} Karten</span> geschafft!</h2>
    <p class="text-white/60">
      {#if coop.ended === "songs"}
        Ihr habt alle Songs der Auswahl gespielt.
      {:else if coop.ended === "host"}
        Spiel beendet nach {game.history.length} Songs.
      {:else}
        Nach {game.history.length} Songs waren alle Leben weg.
      {/if}
    </p>
  </section>

  <div class="flex flex-wrap justify-center gap-3">
    {#if isHost}
      <button class="btn-primary px-8 py-4 text-lg" onclick={() => conn.send({ type: "rematch" })}>Nochmal!</button>
      <button class="btn-secondary py-4" onclick={() => conn.send({ type: "toLobby" })}>Einstellungen ändern</button>
    {:else}
      <p class="text-white/60">{host?.name ?? "Der Host"} entscheidet, wie es weitergeht …</p>
    {/if}
  </div>

  <section class="card">
    <p class="label">Euer Zeitstrahl</p>
    <Timeline cards={coop.cards} columns={coopColumns(coop.cards.length)} />
  </section>

  <section class="card">
    <table class="w-full text-left">
      <thead class="text-xs tracking-widest text-white/45 uppercase">
        <tr>
          <th class="pb-3 font-semibold">Spieler</th>
          <th class="pb-3 text-right font-semibold">Richtig eingeordnet</th>
          <th class="pb-3 text-right font-semibold">Erkannt</th>
        </tr>
      </thead>
      <tbody class="tabular-nums">
        {#each stats as s (s.player.id)}
          <tr class="border-t border-white/10">
            <td class="py-3 font-semibold">
              {s.player.name}{#if s.player.id === conn.playerId}<span class="font-normal text-white/40">&nbsp;(du)</span>{/if}
            </td>
            <td class="py-3 text-right">{s.correct} / {s.turns}</td>
            <td class="py-3 text-right">{s.guesses}</td>
          </tr>
        {/each}
      </tbody>
    </table>
  </section>
</div>
