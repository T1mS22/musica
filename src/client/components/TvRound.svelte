<script lang="ts">
  import type { PublicState, RoundInfo } from "../../shared/protocol";
  import { player, type ClipStart } from "../lib/audio";
  import { clipElapsed } from "../lib/clip.svelte";
  import type { RoomConnection } from "../lib/connection.svelte";
  import { OPTION_STYLES, QUESTION_LABELS } from "../lib/labels";
  import { coopColumns } from "../lib/timeline";
  import { yearColor, yearTint } from "../lib/year-color";
  import Equalizer from "./Equalizer.svelte";
  import Lives from "./Lives.svelte";
  import Timeline from "./Timeline.svelte";

  let { game, round, conn, clipStart }: { game: PublicState; round: RoundInfo; conn: RoomConnection; clipStart: ClipStart | null } = $props();

  const nameOf = (id: string | null) => game.players.find((p) => p.id === id)?.name ?? "Jemand";
  const coop = $derived(game.coop);
  const buzzer = $derived(round.buzzer);
  const players = $derived(game.players.filter((p) => p.connected));
  let soundFixed = $state(-1);

  let now = $state(Date.now());
  $effect(() => {
    let frame = requestAnimationFrame(function tick() {
      now = Date.now();
      frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  });
  const countdown = $derived(Math.ceil((conn.toLocalTime(round.startAt) - now) / 1000));
  const remaining = $derived(Math.max(0, 1 - clipElapsed(buzzer, clipStart, conn, now) / round.clipMs));
  const answerLeft = $derived(buzzer?.until ? Math.max(0, Math.ceil((conn.toLocalTime(buzzer.until) - now) / 1000)) : 0);
  const longest = $derived(Math.max(game.settings.timelineGoal, ...players.map((p) => p.cards)));
</script>

<div class="flex flex-1 flex-col gap-6">
  <div class="flex items-center justify-between gap-4 text-xl font-semibold text-white/70">
    <span>Runde {round.index + 1}{round.mode === "quiz" ? ` / ${round.total}` : ""}</span>
    {#if coop}
      <span class="flex items-center gap-3">
        <span>🃏 {coop.cards.length}{coop.best ? ` · Rekord ${coop.best}` : ""}</span>
        <Lives lives={coop.lives} max={game.settings.lives} />
        <span class="text-amber-200">⭐ {coop.tokens}</span>
      </span>
    {/if}
  </div>

  <section class="card flex flex-col items-center justify-center gap-6 text-center {round.mode === 'quiz' ? 'min-h-64 py-8' : 'min-h-52 py-5'}">
    {#if !clipStart}
      <span class="text-8xl font-black tabular-nums gradient-text">{countdown > 0 ? countdown : "…"}</span>
    {:else if buzzer?.playerId}
      <h1 class="animate-pop text-6xl font-black"><span class="gradient-text">{nameOf(buzzer.playerId)}</span> ist dran!</h1>
      <p class="text-2xl text-white/60 tabular-nums">
        {round.answerMode === "oral" ? `Laut antworten, ${nameOf(buzzer.judgeId)} entscheidet · ` : ""}noch {answerLeft} s
      </p>
    {:else}
      <Equalizer playing={remaining > 0} />
      <h1 class="text-5xl font-black xl:text-6xl">
        {round.mode === "quiz" ? QUESTION_LABELS[round.kind] : coop ? `${nameOf(coop.activeId)} ordnet ein` : "Wann kam der Song raus?"}
      </h1>
      {#if !clipStart.audible && soundFixed !== round.index}
        <button
          class="btn-secondary"
          onclick={async () => {
            if (await player.retry()) soundFixed = round.index;
          }}
        >
          {clipStart.problem === "load" ? "⚠️ Song lädt nicht – nochmal versuchen" : "🔇 Ton blockiert – hier klicken"}
        </button>
      {/if}
    {/if}
    <div class="h-4 w-full max-w-4xl overflow-hidden rounded-full bg-white/10">
      <div class="h-full rounded-full bg-gradient-to-r from-pink-500 via-fuchsia-400 to-indigo-400" style="width: {remaining * 100}%"></div>
    </div>
  </section>

  {#if coop}
    <section class="card">
      <Timeline cards={coop.cards} ghostAt={coop.placing} columns={coopColumns(coop.cards.length + (coop.placing === null ? 0 : 1))} />
    </section>
  {:else if round.mode === "timeline"}
    <!-- Years only: the TV cannot scroll, and everyone has the full cards on their phone. -->
    <ul class="flex flex-col gap-2.5">
      {#each players as p (p.id)}
        <li class="flex items-center gap-5 rounded-2xl bg-white/5 px-5 py-2.5">
          <span class="w-48 shrink-0 truncate text-xl font-semibold {p.answered ? 'text-emerald-200' : 'text-white/70'}">{p.answered ? "✓" : "…"} {p.name}</span>
          <ol class="grid flex-1 gap-2" style="grid-template-columns: repeat({longest}, minmax(0, 1fr))">
            {#each game.timelines[p.id] ?? [] as card (card.id)}
              <li class="rounded-xl border-2 py-1 text-center text-lg font-black tabular-nums" style="{yearTint(card.year)}; color: {yearColor(card.year)}">{card.year}</li>
            {/each}
          </ol>
          <span class="w-14 shrink-0 text-right text-lg text-amber-200 tabular-nums">⭐ {p.tokens}</span>
        </li>
      {/each}
    </ul>
  {:else if round.answerMode === "choice" && (!buzzer || buzzer.playerId)}
    <div class="grid grid-cols-2 gap-4">
      {#each round.options as option, i (i)}
        <div class="flex min-h-24 items-center gap-5 rounded-3xl border-2 bg-white/[0.04] p-5 text-2xl font-semibold {OPTION_STYLES[i].ring}">
          <span class="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl text-xl font-black {OPTION_STYLES[i].badge}">{i + 1}</span>
          <span class="min-w-0 break-words">{option}</span>
        </div>
      {/each}
    </div>
  {/if}

  {#if round.mode !== "timeline"}
    <div class="mt-auto flex flex-wrap justify-center gap-3 text-xl">
      {#each players as p (p.id)}
        {@const out = buzzer?.lockedOut.includes(p.id)}
        <span
          class="rounded-full px-5 py-2 {out
            ? 'bg-white/5 text-white/30 line-through'
            : p.answered || p.id === buzzer?.playerId
              ? 'bg-emerald-400/15 text-emerald-200'
              : 'bg-white/5 text-white/60'}"
        >
          {p.name}{round.mode === "quiz" ? ` · ${p.score}` : ""}
        </span>
      {/each}
    </div>
  {/if}
</div>
