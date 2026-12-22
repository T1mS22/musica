<script lang="ts">
  import type { PublicState, RoundInfo } from "../../shared/protocol";
  import { basePoints, streakMultiplier } from "../../shared/scoring";
  import { MAX_TEXT_ANSWER_LENGTH } from "../../shared/text";
  import { player, type ClipStart } from "../lib/audio";
  import type { RoomConnection } from "../lib/connection.svelte";
  import { OPTION_STYLES, QUESTION_LABELS } from "../lib/labels";
  import Equalizer from "./Equalizer.svelte";

  let {
    game,
    round,
    conn,
    clipStart,
  }: { game: PublicState; round: RoundInfo; conn: RoomConnection; clipStart: ClipStart | null } = $props();

  const key = $derived(`${round.index}:${round.startAt}`);
  /** The round in which a click got the sound going after it did not start. */
  let soundFixedKey = $state<string | null>(null);
  let picked = $state<{ key: string; choice: number | null; text: string | null } | null>(null);
  const answered = $derived(picked?.key === key);
  const myChoice = $derived(answered ? picked!.choice : null);
  const myText = $derived(answered ? picked!.text : null);
  const typedMode = $derived(round.answerMode === "text");
  let typed = $state("");
  let textInput = $state<HTMLInputElement | null>(null);
  const me = $derived(game.players.find((p) => p.id === conn.playerId));

  let now = $state(Date.now());
  $effect(() => {
    let frame = requestAnimationFrame(function tick() {
      now = Date.now();
      frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  });

  const countdown = $derived(Math.ceil((conn.toLocalTime(round.startAt) - now) / 1000));
  const started = $derived(clipStart !== null);
  const elapsed = $derived(clipStart ? Math.max(0, now - clipStart.startedAt) : 0);
  const remaining = $derived(Math.max(0, 1 - elapsed / round.clipMs));
  const potential = $derived(Math.round(basePoints(elapsed, round.clipMs) * streakMultiplier(me?.streak ?? 0)));
  const timeUp = $derived(started && elapsed >= round.clipMs);

  function answer(choice: number) {
    if (!clipStart || answered || timeUp) return;
    picked = { key, choice, text: null };
    conn.send({ type: "answer", round: round.index, choice, elapsedMs: Date.now() - clipStart.startedAt });
  }

  function submitText(e: SubmitEvent) {
    e.preventDefault();
    const text = typed.replace(/\s+/g, " ").trim();
    if (!clipStart || answered || timeUp || !text) return;
    picked = { key, choice: null, text };
    conn.send({ type: "answer", round: round.index, text, elapsedMs: Date.now() - clipStart.startedAt });
  }

  // A fresh, focused input for every round.
  $effect(() => {
    void key;
    typed = "";
  });
  $effect(() => {
    if (typedMode && started && !answered) textInput?.focus();
  });

  function onKey(e: KeyboardEvent) {
    if (typedMode) return;
    const n = Number(e.key);
    if (n >= 1 && n <= round.options.length) answer(n - 1);
  }
</script>

<svelte:window onkeydown={onKey} />

<div class="flex flex-1 flex-col gap-5">
  <div class="flex items-center justify-between gap-4">
    <span class="rounded-xl bg-white/5 px-3 py-1.5 text-sm font-semibold text-white/70">
      Runde {round.index + 1} / {round.total}
    </span>
    {#if (me?.streak ?? 0) >= 1}
      <span class="animate-pop rounded-xl bg-amber-400/15 px-3 py-1.5 text-sm font-semibold text-amber-200">
        🔥 {me?.streak} richtig in Folge · +{Math.round((streakMultiplier(me?.streak ?? 0) - 1) * 100)} %
      </span>
    {/if}
  </div>

  <!-- Fixed heights (shared with Reveal.svelte), so the answers below stay in place from the
       countdown through the question to the reveal. -->
  <section class="card flex flex-col items-center justify-center gap-4 text-center {game.tv ? 'py-4' : 'min-h-[17rem] py-6 sm:py-6'}">
    <div class="flex flex-col items-center justify-center gap-3 {game.tv ? 'h-20' : 'h-36'}">
      {#if !started}
        {#if countdown > 0}
          {#key countdown}
            <span class="animate-pop font-black tabular-nums gradient-text {game.tv ? 'text-4xl' : 'text-7xl'}">{countdown}</span>
          {/key}
          <p class="text-white/60">Gleich geht's los …</p>
        {:else}
          <span class="h-10 w-10 animate-spin rounded-full border-4 border-white/20 border-t-pink-400"></span>
          <p class="text-white/60">Song lädt …</p>
        {/if}
      {:else}
        {#if !game.tv}<Equalizer playing={!timeUp} />{/if}
        <h2 class="text-3xl font-extrabold sm:text-4xl">{QUESTION_LABELS[round.kind]}</h2>
      {/if}
    </div>

    <div class="h-3 w-full max-w-xl overflow-hidden rounded-full bg-white/10">
      <div
        class="h-full rounded-full bg-gradient-to-r from-pink-500 via-fuchsia-400 to-indigo-400"
        style="width: {started ? remaining * 100 : 100}%"
      ></div>
    </div>
    <div class="flex h-9 items-center justify-center text-sm text-white/50 tabular-nums">
      {#if started && clipStart && !clipStart.audible && soundFixedKey !== key && !timeUp}
        <button
          class="btn-secondary px-4 py-1.5 text-sm"
          onclick={async () => {
            if (await player.retry()) soundFixedKey = key;
          }}
        >
          {clipStart.problem === "load" ? "⚠️ Song lädt nicht – nochmal versuchen" : "🔇 Ton blockiert – hier klicken"}
        </button>
      {:else if answered}
        Antwort gespeichert – warte auf die anderen …
      {:else if timeUp}
        Zeit abgelaufen
      {:else if started}
        <span>Noch bis zu <span class="font-semibold text-white">{potential}</span> Punkte</span>
      {/if}
    </div>
  </section>

  {#if typedMode}
    <form class="mx-auto flex w-full max-w-xl flex-col gap-3 sm:flex-row" onsubmit={submitText}>
      <input
        bind:this={textInput}
        bind:value={typed}
        class="input py-4 text-lg"
        maxlength={MAX_TEXT_ANSWER_LENGTH}
        placeholder={round.kind === "artist" ? "Interpret eintippen …" : "Songtitel eintippen …"}
        aria-label={round.kind === "artist" ? "Interpret" : "Songtitel"}
        autocomplete="off"
        autocapitalize="off"
        spellcheck="false"
        disabled={!started || answered || timeUp}
      />
      <button class="btn-primary shrink-0 py-4" type="submit" disabled={!started || answered || timeUp || !typed.trim()}>
        Antworten
      </button>
    </form>
    {#if myText}
      <p class="-mt-2 text-center text-white/60">Deine Antwort: <span class="font-semibold text-white">„{myText}“</span></p>
    {/if}
  {/if}

  {#if !typedMode}
    <div class="grid gap-3 sm:grid-cols-2">
      {#each round.options as option, i (i)}
        {@const style = OPTION_STYLES[i]}
        <button
          class="group flex min-h-20 items-center gap-4 rounded-3xl border-2 bg-white/[0.04] p-4 text-left text-lg font-semibold shadow-lg transition
            {style.ring} {style.glow}
            {myChoice === i ? 'scale-[1.02] bg-white/15' : ''}
            {myChoice !== null && myChoice !== i ? 'opacity-35' : ''}
            {!started || timeUp ? 'opacity-50' : 'hover:-translate-y-0.5 hover:bg-white/10'}"
          disabled={!started || myChoice !== null || timeUp}
          onclick={() => answer(i)}
        >
          <span class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-base font-black {style.badge}">
            {i + 1}
          </span>
          <span class="min-w-0 break-words">{option}</span>
        </button>
      {/each}
    </div>
  {/if}

  <div class="flex flex-wrap justify-center gap-2">
    {#each game.players.filter((p) => p.connected) as p (p.id)}
      <span
        class="rounded-full px-3 py-1 text-sm transition {p.answered
          ? 'bg-emerald-400/15 text-emerald-200'
          : 'bg-white/5 text-white/50'}"
      >
        {p.answered ? "✓" : "…"}
        {p.name}
      </span>
    {/each}
  </div>
</div>
