<script lang="ts">
  import type { BuzzerState, PublicState, RoundInfo } from "../../shared/protocol";
  import { basePoints, streakMultiplier } from "../../shared/scoring";
  import { MAX_TEXT_ANSWER_LENGTH } from "../../shared/text";
  import { player, type ClipStart } from "../lib/audio";
  import { clipElapsed } from "../lib/clip.svelte";
  import type { RoomConnection } from "../lib/connection.svelte";
  import { OPTION_STYLES, QUESTION_LABELS } from "../lib/labels";
  import Equalizer from "./Equalizer.svelte";

  let {
    game,
    round,
    buzzer,
    conn,
    clipStart,
  }: { game: PublicState; round: RoundInfo; buzzer: BuzzerState; conn: RoomConnection; clipStart: ClipStart | null } = $props();

  const nameOf = (id: string | null) => game.players.find((p) => p.id === id)?.name ?? "Jemand";
  const me = $derived(game.players.find((p) => p.id === conn.playerId));
  const answering = $derived(buzzer.playerId === conn.playerId);
  const judging = $derived(buzzer.playerId !== null && buzzer.judgeId === conn.playerId);
  const out = $derived(buzzer.lockedOut.includes(conn.playerId));
  const solution = $derived(conn.solution?.round === round.index ? conn.solution : null);

  /** One attempt per stretch of music; a new one starts when the clip goes on. */
  const stretch = $derived(`${round.index}:${buzzer.runningSince}`);
  let pressed = $state("");
  let sentFor = $state(-1);
  let typed = $state("");
  let textInput = $state<HTMLInputElement | null>(null);
  let soundFixed = $state(-1);

  let now = $state(Date.now());
  $effect(() => {
    let frame = requestAnimationFrame(function tick() {
      now = Date.now();
      frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  });

  const started = $derived(clipStart !== null);
  const countdown = $derived(Math.ceil((conn.toLocalTime(round.startAt) - now) / 1000));
  const elapsed = $derived(clipElapsed(buzzer, clipStart, conn, now));
  const remaining = $derived(Math.max(0, 1 - elapsed / round.clipMs));
  const answerLeft = $derived(buzzer.until ? Math.max(0, Math.ceil((conn.toLocalTime(buzzer.until) - now) / 1000)) : 0);
  const potential = $derived(Math.round(basePoints(elapsed, round.clipMs) * streakMultiplier(me?.streak ?? 0)));
  const canBuzz = $derived(
    started && !out && buzzer.playerId === null && buzzer.runningSince !== null && now >= conn.toLocalTime(buzzer.runningSince) && pressed !== stretch,
  );
  const canAnswer = $derived(answering && sentFor !== round.index);

  $effect(() => {
    void round.index;
    typed = "";
  });
  $effect(() => {
    if (answering) textInput?.focus();
  });

  function buzz() {
    if (!canBuzz) return;
    pressed = stretch;
    conn.send({ type: "buzz", round: round.index, elapsedMs: clipElapsed(buzzer, clipStart, conn, Date.now()) });
    navigator.vibrate?.(60);
  }

  function answer(value: { choice?: number; text?: string }) {
    if (!canAnswer) return;
    sentFor = round.index;
    conn.send({ type: "answer", round: round.index, ...value, elapsedMs: elapsed });
  }

  function onKey(e: KeyboardEvent) {
    if (e.repeat) return;
    if (e.code === "Space" && buzzer.playerId === null) {
      e.preventDefault();
      buzz();
    } else if (answering && round.answerMode === "choice") {
      const n = Number(e.key);
      if (n >= 1 && n <= round.options.length) answer({ choice: n - 1 });
    }
  }
</script>

<svelte:window onkeydown={onKey} />

<div class="flex flex-1 flex-col gap-5">
  <div class="flex items-center justify-between gap-4 text-sm font-semibold">
    <span class="rounded-xl bg-white/5 px-3 py-1.5 text-white/70">Runde {round.index + 1} / {round.total}</span>
    {#if (me?.streak ?? 0) >= 1}
      <span class="rounded-xl bg-amber-400/15 px-3 py-1.5 text-amber-200">🔥 {me?.streak} richtig in Folge</span>
    {/if}
  </div>

  <section class="card flex min-h-44 flex-col items-center justify-center gap-4 py-5 text-center">
    <div class="flex min-h-20 flex-col items-center justify-center gap-2">
      {#if !started}
        <span class="text-5xl font-black tabular-nums gradient-text">{countdown > 0 ? countdown : "…"}</span>
      {:else if buzzer.playerId}
        <h2 class="text-3xl font-extrabold">{answering ? "Du bist dran!" : `${nameOf(buzzer.playerId)} ist dran`}</h2>
        <p class="text-white/60 tabular-nums">
          {#if round.answerMode === "oral"}
            {answering ? "Sag die Antwort laut." : "Hört zu …"}
            {#if !judging}{nameOf(buzzer.judgeId)} entscheidet.{/if}
          {/if}
          Noch {answerLeft} s
        </p>
      {:else}
        {#if !game.tv}<Equalizer playing={remaining > 0} />{/if}
        <h2 class="text-3xl font-extrabold">{QUESTION_LABELS[round.kind]}</h2>
      {/if}
    </div>
    <div class="h-3 w-full max-w-xl overflow-hidden rounded-full bg-white/10">
      <div class="h-full rounded-full bg-gradient-to-r from-pink-500 via-fuchsia-400 to-indigo-400" style="width: {remaining * 100}%"></div>
    </div>
    {#if clipStart && !clipStart.audible && soundFixed !== round.index && !buzzer.playerId}
      <button
        class="btn-secondary px-4 py-1.5 text-sm"
        onclick={async () => {
          if (await player.retry()) soundFixed = round.index;
        }}
      >
        {clipStart.problem === "load" ? "⚠️ Song lädt nicht – nochmal versuchen" : "🔇 Ton blockiert – hier klicken"}
      </button>
    {/if}
  </section>

  {#if judging && round.answerMode === "oral"}
    <section class="card flex flex-col items-center gap-4 text-center">
      <p class="text-white/60">{answering ? "Stimmt deine Antwort?" : `Hat ${nameOf(buzzer.playerId)} recht?`}</p>
      {#if solution}
        <p>
          <span class="block text-2xl font-extrabold">{round.kind === "artist" ? solution.artist : solution.title}</span>
          <span class="text-white/50">{round.kind === "artist" ? solution.title : solution.artist}</span>
        </p>
      {/if}
      <div class="grid w-full max-w-md grid-cols-2 gap-3">
        <button class="rounded-2xl bg-emerald-500 py-5 text-lg font-bold text-black" onclick={() => conn.send({ type: "judge", round: round.index, correct: true })}>✓ Richtig</button>
        <button class="rounded-2xl bg-rose-500 py-5 text-lg font-bold" onclick={() => conn.send({ type: "judge", round: round.index, correct: false })}>✗ Falsch</button>
      </div>
    </section>
  {:else if answering && round.answerMode === "choice"}
    <div class="grid gap-3 sm:grid-cols-2">
      {#each round.options as option, i (i)}
        {@const style = OPTION_STYLES[i]}
        <button
          class="flex min-h-20 items-center gap-4 rounded-3xl border-2 bg-white/[0.04] p-4 text-left text-lg font-semibold transition hover:bg-white/10 disabled:opacity-50 {style.ring}"
          disabled={!canAnswer}
          onclick={() => answer({ choice: i })}
        >
          <span class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-base font-black {style.badge}">{i + 1}</span>
          <span class="min-w-0 break-words">{option}</span>
        </button>
      {/each}
    </div>
  {:else if answering && round.answerMode === "text"}
    <form
      class="mx-auto flex w-full max-w-xl flex-col gap-3 sm:flex-row"
      onsubmit={(e) => {
        e.preventDefault();
        if (typed.trim()) answer({ text: typed.trim() });
      }}
    >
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
        disabled={!canAnswer}
      />
      <button class="btn-primary shrink-0 py-4" type="submit" disabled={!canAnswer || !typed.trim()}>Antworten</button>
    </form>
  {:else}
    <div class="flex flex-1 flex-col items-center justify-center gap-4 py-4">
      <!-- pointerdown instead of click: it fires when the finger touches the button, not when it leaves. -->
      <button
        class="flex h-56 w-56 touch-manipulation items-center justify-center rounded-full border-8 text-3xl font-black tracking-wide uppercase transition select-none sm:h-64 sm:w-64
          {canBuzz
          ? 'border-rose-300/60 bg-gradient-to-b from-rose-500 to-rose-700 shadow-2xl shadow-rose-500/40 active:scale-95'
          : 'border-white/10 bg-white/5 text-white/30'}"
        aria-disabled={!canBuzz}
        onpointerdown={buzz}
        onclick={buzz}
      >
        {out ? "Raus" : pressed === stretch && buzzer.playerId === null ? "…" : "Buzzer"}
      </button>
      <p class="h-5 text-sm text-white/50 tabular-nums">
        {#if out}
          Du bist in dieser Runde raus
        {:else if canBuzz}
          Bis zu {potential} Punkte{game.tv ? "" : " · Leertaste geht auch"}
        {/if}
      </p>
    </div>
  {/if}

  <div class="flex flex-wrap justify-center gap-2">
    {#each game.players.filter((p) => p.connected) as p (p.id)}
      <span
        class="rounded-full px-3 py-1 text-sm {p.id === buzzer.playerId
          ? 'bg-pink-400/25 text-pink-100'
          : buzzer.lockedOut.includes(p.id)
            ? 'bg-white/5 text-white/30 line-through'
            : 'bg-white/5 text-white/60'}">{p.name}</span
      >
    {/each}
  </div>
</div>
