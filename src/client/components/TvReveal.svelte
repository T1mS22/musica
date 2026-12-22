<script lang="ts">
  import type { PublicState, RevealInfo } from "../../shared/protocol";
  import { timelineRanking } from "../../shared/timeline";
  import { coopColumns } from "../lib/timeline";
  import { yearColor } from "../lib/year-color";
  import Lives from "./Lives.svelte";
  import Timeline from "./Timeline.svelte";

  let { game, reveal }: { game: PublicState; reveal: RevealInfo } = $props();

  const coop = $derived(game.coop);
  const ranking = $derived(
    reveal.mode === "quiz" ? [...game.players].sort((a, b) => b.score - a.score) : timelineRanking(game.players),
  );
  const active = $derived(game.players.find((p) => p.id === reveal.coop?.activeId)?.name ?? "Niemand");

  function mark(id: string): string {
    const r = reveal.results[id];
    if (r?.correct) return "✅";
    if (r?.joker) return "🃏";
    return r && (r.slot !== null || r.choice !== null || r.text !== null || r.buzzed) ? "❌" : "–";
  }
</script>

<div class="flex flex-1 flex-col gap-6">
  <section class="card animate-pop flex items-center gap-8 py-8">
    {#if reveal.track.cover}
      <img src={reveal.track.cover} alt="Albumcover" class="h-56 w-56 shrink-0 rounded-3xl object-cover shadow-2xl shadow-black/50" />
    {/if}
    <div class="min-w-0 flex-1">
      {#if coop && reveal.coop}
        <p class="mb-2 text-2xl font-bold {reveal.coop.correct ? 'text-emerald-300' : reveal.coop.joker ? 'text-amber-200' : 'text-rose-300'}">
          {active}: {reveal.coop.correct ? "richtig eingeordnet!" : reveal.coop.joker ? "der Joker rettet die Karte 🃏" : "daneben 💔"}
          {#if reveal.coop.star}<span class="text-amber-200">+1 ⭐</span>{/if}
        </p>
      {/if}
      <h1 class="text-5xl leading-tight font-black break-words xl:text-6xl">{reveal.track.title}</h1>
      <p class="mt-2 text-3xl text-white/80">{reveal.track.artist}</p>
    </div>
    {#if reveal.year}
      <span class="text-8xl font-black tabular-nums" style="color: {yearColor(reveal.year)}">{reveal.year}</span>
    {/if}
  </section>

  {#if coop}
    <section class="card">
      <div class="mb-3 flex items-center gap-3 text-xl font-semibold">
        <span>🃏 {coop.cards.length}</span><Lives lives={coop.lives} max={game.settings.lives} /><span class="text-amber-200">⭐ {coop.tokens}</span>
      </div>
      <Timeline cards={coop.cards} highlightId={reveal.track.id} highlight={reveal.coop?.correct ? "kept" : "joker"} columns={coopColumns(coop.cards.length)} />
    </section>
  {:else}
    <ol class="grid gap-3 lg:grid-cols-2">
      {#each ranking as p, rank (p.id)}
        <li class="flex items-center gap-4 rounded-3xl bg-white/5 px-6 py-4 text-2xl {p.connected ? '' : 'opacity-40'}">
          <span class="w-8 font-bold text-white/50 tabular-nums">{rank + 1}.</span>
          <span class="min-w-0 flex-1 truncate font-semibold">{p.name}</span>
          <span>{mark(p.id)}</span>
          {#if reveal.mode === "quiz"}
            <span class="w-24 text-right text-xl text-emerald-300 tabular-nums">{reveal.results[p.id]?.points ? `+${reveal.results[p.id].points}` : ""}</span>
            <span class="w-24 text-right font-mono font-bold tabular-nums">{p.score}</span>
          {:else}
            <span class="text-amber-200 tabular-nums">⭐ {p.tokens}</span>
            <span class="font-mono font-bold tabular-nums">🃏 {p.cards}</span>
          {/if}
        </li>
      {/each}
    </ol>
  {/if}
</div>
