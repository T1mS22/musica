<script lang="ts">
  import { JOKER_COST, type CoopReveal, type CoopState, type PublicState, type RevealInfo } from "../../shared/protocol";
  import type { RoomConnection } from "../lib/connection.svelte";
  import { coopColumns } from "../lib/timeline";
  import { yearColor } from "../lib/year-color";
  import Lives from "./Lives.svelte";
  import NextBar from "./NextBar.svelte";
  import Timeline from "./Timeline.svelte";

  let {
    game,
    coop,
    reveal,
    placement,
    conn,
  }: {
    game: PublicState;
    coop: CoopState;
    reveal: RevealInfo;
    placement: CoopReveal;
    conn: RoomConnection;
  } = $props();

  const isHost = $derived(game.hostId === conn.playerId);
  const active = $derived(
    placement.activeId === conn.playerId ? "Du" : (game.players.find((p) => p.id === placement.activeId)?.name ?? "Niemand"),
  );
  const guessers = $derived(game.players.filter((p) => reveal.results[p.id]?.guess));
  let ending = $state(false);
</script>

<div class="flex flex-1 flex-col gap-5">
  <div class="flex flex-wrap items-center justify-between gap-3">
    <span class="rounded-xl bg-white/5 px-3 py-1.5 text-sm font-semibold text-white/70">Runde {reveal.index + 1}</span>
    <span class="flex gap-2 text-sm font-semibold">
      <span class="rounded-xl bg-white/5 px-3 py-1.5" title="Karten im Zeitstrahl">🃏 {coop.cards.length}</span>
      <Lives lives={coop.lives} max={game.settings.lives} />
      <span class="rounded-xl bg-amber-400/15 px-3 py-1.5 text-amber-200" title="Bonuspunkte">⭐ {coop.tokens}</span>
    </span>
  </div>

  <section class="card animate-pop flex flex-col items-center gap-5 text-center sm:flex-row sm:text-left">
    {#if reveal.track.cover}
      <img src={reveal.track.cover} alt="Albumcover" class="h-36 w-36 shrink-0 rounded-2xl object-cover shadow-2xl shadow-black/50" />
    {/if}
    <div class="min-w-0 flex-1">
      <p class="mb-1 text-xl font-bold {placement.correct ? 'text-emerald-300' : placement.joker ? 'text-amber-200' : 'text-rose-300'}">
        {#if placement.correct}
          {active}: richtig eingeordnet! +1 Karte
        {:else if placement.joker}
          {active}: daneben, aber der Joker rettet die Karte 🃏
        {:else if placement.slot !== null}
          {active}: daneben{coop.lives === null ? "" : " – ein Leben weniger 💔"}
        {:else}
          Nicht eingeordnet{coop.lives === null ? "" : " – ein Leben weniger 💔"}
        {/if}
      </p>
      {#if placement.star || placement.joker}
        <p class="mb-2 text-sm font-medium text-amber-200">
          {#if placement.star}+1 ⭐ für Titel und Interpret{/if}
          {#if placement.star && placement.joker} · {/if}
          {#if placement.joker}Joker eingesetzt (−{JOKER_COST} ⭐){/if}
        </p>
      {/if}
      <h2 class="text-3xl leading-tight font-extrabold break-words sm:text-4xl">{reveal.track.title}</h2>
      <p class="mt-1 text-xl text-white/80">{reveal.track.artist}</p>
    </div>
    <span class="text-6xl font-black tabular-nums sm:text-7xl" style="color: {yearColor(reveal.year ?? 0)}">{reveal.year}</span>
  </section>

  <section class="card">
    <p class="label">Euer Zeitstrahl</p>
    <Timeline
      cards={coop.cards}
      highlightId={reveal.track.id}
      highlight={placement.correct ? "kept" : "joker"}
      columns={coopColumns(coop.cards.length)}
    />
  </section>

  {#if guessers.length > 0}
    <section class="card">
      <p class="label">Titel und Interpret</p>
      <ul class="flex flex-col gap-2">
        {#each guessers as p (p.id)}
          {@const r = reveal.results[p.id]}
          <li class="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-2xl bg-white/5 px-4 py-2.5">
            <span class="w-28 shrink-0 truncate font-medium text-white/70">{p.name}</span>
            {#each [{ text: r.guess!.title, ok: r.guess!.titleCorrect }, { text: r.guess!.artist, ok: r.guess!.artistCorrect }] as part, i (i)}
              {#if part.text}
                <span class={part.ok ? "text-emerald-300" : "text-white/40"}>„{part.text}“ {part.ok ? "✓" : "✗"}</span>
              {/if}
            {/each}
          </li>
        {/each}
      </ul>
    </section>
  {/if}

  <NextBar {reveal} {conn} {isHost} />
  {#if isHost && !reveal.last}
    <button
      class="self-center text-sm text-white/45 underline-offset-4 hover:text-white hover:underline"
      onclick={() => (ending ? conn.send({ type: "endGame" }) : (ending = true))}
    >
      {ending ? "Wirklich beenden? Nochmal klicken" : "Spiel beenden"}
    </button>
  {/if}
</div>
