<script lang="ts">
  import { REVEAL_MS, type PublicState, type RevealInfo } from "../../shared/protocol";
  import type { RoomConnection } from "../lib/connection.svelte";
  import { formatSeconds, OPTION_STYLES } from "../lib/labels";

  let { game, reveal, conn }: { game: PublicState; reveal: RevealInfo; conn: RoomConnection } = $props();

  const isHost = $derived(game.hostId === conn.playerId);
  const mine = $derived(reveal.results[conn.playerId]);
  const iAnswered = $derived(mine?.choice != null || !!mine?.text);
  const isLast = $derived(reveal.last);
  const ranking = $derived([...game.players].sort((a, b) => b.score - a.score));

  let now = $state(Date.now());
  $effect(() => {
    const id = setInterval(() => (now = Date.now()), 100);
    return () => clearInterval(id);
  });
  const nextIn = $derived(Math.max(0, conn.toLocalTime(reveal.nextAt) - now));

  function pickersOf(index: number) {
    return game.players.filter((p) => reveal.results[p.id]?.choice === index);
  }
</script>

<div class="flex flex-1 flex-col gap-5">
  <!-- Same header row and card height as Round.svelte, so the answers do not move. -->
  <div class="flex items-center justify-between gap-4">
    <span class="rounded-xl bg-white/5 px-3 py-1.5 text-sm font-semibold text-white/70">
      Runde {reveal.index + 1} / {reveal.total}
    </span>
  </div>

  <section class="card animate-pop flex min-h-[17rem] items-center gap-4 py-6 text-left sm:gap-6 sm:py-6">
    {#if reveal.track.cover}
      <img
        src={reveal.track.cover}
        alt="Albumcover"
        class="h-24 w-24 shrink-0 rounded-2xl object-cover shadow-2xl shadow-black/50 sm:h-44 sm:w-44"
      />
    {/if}
    <div class="min-w-0 flex-1">
      <p
        class="mb-2 text-xl font-bold {mine?.correct ? 'text-emerald-300' : iAnswered ? 'text-rose-300' : 'text-white/60'}"
      >
        {#if mine?.correct}
          Richtig! +{mine.points}
          {#if mine.bonus > 0}
            <span class="block text-sm font-medium text-white/55">
              {mine.points - mine.bonus} für die Zeit + <span class="text-amber-300">{mine.bonus} Serien-Bonus 🔥</span>
            </span>
          {/if}
        {:else if !iAnswered}
          Keine Antwort
        {:else}
          Leider falsch
        {/if}
      </p>
      <h2 class="text-2xl leading-tight font-extrabold break-words sm:text-4xl">{reveal.track.title}</h2>
      <p class="mt-1 text-lg text-white/80 sm:text-xl">{reveal.track.artist}</p>
      {#if reveal.track.album}<p class="mt-1 text-sm text-white/45">Album: {reveal.track.album}</p>{/if}
    </div>
  </section>

  {#if reveal.answerMode === "text"}
    <section class="card">
      <p class="label">Eure Antworten</p>
      <ul class="flex flex-col gap-2">
        {#each game.players.filter((p) => p.connected || reveal.results[p.id]?.text) as p (p.id)}
          {@const r = reveal.results[p.id]}
          <li
            class="flex items-center gap-3 rounded-2xl border-2 px-4 py-3 {r?.correct
              ? 'border-emerald-400/70 bg-emerald-400/10'
              : r?.text
                ? 'border-rose-400/50 bg-rose-500/10'
                : 'border-white/10'}"
          >
            <span class="w-6 text-center text-lg" aria-hidden="true">{r?.correct ? "✓" : r?.text ? "✗" : "–"}</span>
            <span class="w-28 shrink-0 truncate font-medium text-white/70">{p.name}</span>
            <span class="min-w-0 flex-1 text-lg font-semibold break-words {r?.text ? '' : 'text-white/35'}">
              {r?.text ? `„${r.text}“` : "keine Antwort"}
            </span>
          </li>
        {/each}
      </ul>
    </section>
  {/if}

  {#if reveal.answerMode !== "text"}
    <div class="grid gap-3 sm:grid-cols-2">
      {#each reveal.options as option, i (i)}
        {@const correct = i === reveal.correctIndex}
        {@const wrongPick = !correct && mine?.choice === i}
        <div
          class="flex min-h-20 items-center gap-4 rounded-3xl border-2 p-4 text-lg font-semibold
            {correct ? 'border-emerald-400 bg-emerald-400/15' : wrongPick ? 'border-rose-400/70 bg-rose-500/10' : 'border-white/10 opacity-50'}"
        >
          <span class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-base font-black {OPTION_STYLES[i].badge}">
            {correct ? "✓" : i + 1}
          </span>
          <span class="min-w-0 flex-1 break-words">{option}</span>
          <span class="flex flex-wrap justify-end gap-1">
            {#each pickersOf(i) as p (p.id)}
              <span class="rounded-full bg-black/30 px-2 py-0.5 text-xs font-medium">{p.name}</span>
            {/each}
          </span>
        </div>
      {/each}
    </div>
  {/if}

  <section class="card">
    <p class="label">Zwischenstand</p>
    <ol class="flex flex-col gap-2">
      {#each ranking as p, rank (p.id)}
        {@const r = reveal.results[p.id]}
        <li class="flex items-center gap-3 rounded-2xl bg-white/5 px-4 py-2.5 {p.connected ? '' : 'opacity-40'}">
          <span class="w-6 font-bold text-white/50 tabular-nums">{rank + 1}.</span>
          <span class="min-w-0 flex-1 truncate font-medium">
            {p.name}{#if p.id === conn.playerId}<span class="text-white/40"> (du)</span>{/if}
          </span>
          {#if r?.correct && r.elapsedMs !== null}
            <span class="text-sm text-white/45 tabular-nums">{formatSeconds(r.elapsedMs)}</span>
          {/if}
          {#if r?.bonus}
            <span class="text-xs font-semibold text-amber-300 tabular-nums" title="Serien-Bonus für richtige Antworten in Folge">
              inkl. 🔥{r.bonus}
            </span>
          {/if}
          <span class="w-16 text-right text-sm font-semibold tabular-nums {r?.points ? 'text-emerald-300' : 'text-white/30'}">
            +{r?.points ?? 0}
          </span>
          <span class="w-16 text-right font-mono font-bold tabular-nums">{p.score}</span>
        </li>
      {/each}
    </ol>
  </section>

  <div class="flex flex-col items-center gap-3">
    <div class="h-1.5 w-full max-w-sm overflow-hidden rounded-full bg-white/10">
      <div class="h-full rounded-full bg-white/40" style="width: {(nextIn / REVEAL_MS) * 100}%"></div>
    </div>
    {#if isHost}
      <button class="btn-primary" onclick={() => conn.send({ type: "next" })}>
        {isLast ? "Zum Endstand" : "Nächster Song"} →
      </button>
    {:else}
      <p class="text-sm text-white/50">Gleich geht's weiter …</p>
    {/if}
  </div>
</div>
