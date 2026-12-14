<script lang="ts">
  import { JOKER_COST, REVEAL_MS, type PublicState, type RevealInfo } from "../../shared/protocol";
  import type { RoomConnection } from "../lib/connection.svelte";
  import { timelineRanking } from "../lib/timeline";
  import { yearColor } from "../lib/year-color";
  import Timeline from "./Timeline.svelte";

  let { game, reveal, conn }: { game: PublicState; reveal: RevealInfo; conn: RoomConnection } = $props();

  const isHost = $derived(game.hostId === conn.playerId);
  const mine = $derived(reveal.results[conn.playerId]);
  const myCards = $derived(game.timelines[conn.playerId] ?? []);
  const kept = $derived(myCards.some((c) => c.id === reveal.track.id));
  const ranking = $derived(timelineRanking(game.players));
  const goal = $derived(game.settings.timelineGoal);

  let now = $state(Date.now());
  $effect(() => {
    const id = setInterval(() => (now = Date.now()), 100);
    return () => clearInterval(id);
  });
  const nextIn = $derived(Math.max(0, conn.toLocalTime(reveal.nextAt) - now));
</script>

{#snippet guessPart(text: string, correct: boolean)}
  {#if text}
    <span class={correct ? "text-emerald-300" : "text-white/40"}>„{text}“ {correct ? "✓" : "✗"}</span>
  {:else}
    <span class="text-white/30">–</span>
  {/if}
{/snippet}

<div class="flex flex-1 flex-col gap-5">
  <section class="card animate-pop flex flex-col items-center gap-5 text-center sm:flex-row sm:text-left">
    {#if reveal.track.cover}
      <img src={reveal.track.cover} alt="Albumcover" class="h-36 w-36 shrink-0 rounded-2xl object-cover shadow-2xl shadow-black/50" />
    {/if}
    <div class="min-w-0 flex-1">
      <p class="mb-1 text-xl font-bold {mine?.correct ? 'text-emerald-300' : kept ? 'text-amber-200' : mine?.slot != null ? 'text-rose-300' : 'text-white/60'}">
        {#if mine?.correct}
          Richtig eingeordnet! +1 Karte
        {:else if kept}
          Daneben, aber der Joker rettet die Karte 🃏
        {:else if mine?.slot != null}
          Daneben – die Karte ist weg
        {:else}
          Nicht eingeordnet
        {/if}
      </p>
      {#if mine?.star || mine?.joker}
        <p class="mb-2 text-sm font-medium text-amber-200">
          {#if mine.star}+1 ⭐ für Titel und Interpret{/if}
          {#if mine.star && mine.joker} · {/if}
          {#if mine.joker}Joker eingesetzt (−{JOKER_COST} ⭐){/if}
        </p>
      {/if}
      {#if mine?.guessCorrect && !mine.star}
        <p class="mb-2 text-sm text-white/55">Titel und Interpret stimmen – der ⭐ gibt's aber nur bei richtiger Einordnung.</p>
      {/if}
      <h2 class="text-3xl leading-tight font-extrabold break-words sm:text-4xl">{reveal.track.title}</h2>
      <p class="mt-1 text-xl text-white/80">{reveal.track.artist}</p>
    </div>
    <span class="text-6xl font-black tabular-nums sm:text-7xl" style="color: {yearColor(reveal.year ?? 0)}">{reveal.year}</span>
  </section>

  <div class="flex flex-col gap-5">
    <section class="card">
      <p class="label">Dein Zeitstrahl · 🃏 {myCards.length} / {goal}</p>
      <Timeline
        cards={myCards}
        highlightId={reveal.track.id}
        highlight={mine?.correct ? "kept" : "joker"}
        columns={Math.max(goal, myCards.length)}
      />
    </section>

    <section class="card">
      <p class="label">Stand</p>
      <ol class="flex flex-col gap-2">
        {#each ranking as p, rank (p.id)}
          {@const r = reveal.results[p.id]}
          <li class="rounded-2xl bg-white/5 px-4 py-2.5 {p.connected ? '' : 'opacity-40'}">
            <div class="flex items-center gap-3">
              <span class="w-6 font-bold text-white/50 tabular-nums">{rank + 1}.</span>
              <span class="min-w-0 flex-1 truncate font-medium">
                {p.name}{#if p.id === conn.playerId}<span class="text-white/40">&nbsp;(du)</span>{/if}
              </span>
              <span class="text-lg" title={r?.correct ? "Richtig eingeordnet" : r?.slot != null ? "Daneben" : "Nicht eingeordnet"}>
                {r?.correct ? "✅" : r?.joker ? "🃏" : r?.slot != null ? "❌" : "–"}
              </span>
              <span class="w-12 text-right text-sm font-semibold text-amber-200 tabular-nums">⭐ {p.tokens}</span>
              <span class="w-14 text-right font-mono font-bold tabular-nums">🃏 {p.cards}</span>
            </div>
            {#if r?.guess}
              <p class="mt-1 flex flex-wrap gap-x-3 pl-9 text-sm">
                {@render guessPart(r.guess.title, r.guess.titleCorrect)}
                {@render guessPart(r.guess.artist, r.guess.artistCorrect)}
                {#if r.star}<span class="font-semibold text-amber-200">+1 ⭐</span>{/if}
              </p>
            {/if}
            <div class="mt-2 ml-9 h-1.5 overflow-hidden rounded-full bg-white/10">
              <div class="h-full rounded-full bg-gradient-to-r from-pink-500 to-indigo-400" style="width: {Math.min(1, p.cards / goal) * 100}%"></div>
            </div>
          </li>
        {/each}
      </ol>
    </section>
  </div>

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
</div>
