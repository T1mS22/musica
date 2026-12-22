<script lang="ts">
  import { JOKER_COST, type PublicState, type RoundInfo, type TimelineCard } from "../../shared/protocol";
  import { MAX_TEXT_ANSWER_LENGTH } from "../../shared/text";
  import { player, type ClipStart } from "../lib/audio";
  import type { RoomConnection } from "../lib/connection.svelte";
  import Equalizer from "./Equalizer.svelte";
  import TimelineCardView from "./TimelineCardView.svelte";

  let {
    game,
    round,
    conn,
    clipStart,
  }: { game: PublicState; round: RoundInfo; conn: RoomConnection; clipStart: ClipStart | null } = $props();

  const key = $derived(`${round.index}:${round.startAt}`);
  /** The round in which a click got the sound going after it did not start. */
  let soundFixedKey = $state<string | null>(null);
  const me = $derived(game.players.find((p) => p.id === conn.playerId));
  const cards = $derived(game.timelines[conn.playerId] ?? []);
  const tokens = $derived(me?.tokens ?? 0);

  /** The gap the new song goes into: before cards[slot]; null while not placed yet. */
  let slot = $state<number | null>(null);
  let artistGuess = $state("");
  let titleGuess = $state("");
  let artistInput = $state<HTMLInputElement | null>(null);
  let useJoker = $state(false);
  let submittedKey = $state<string | null>(null);
  const locked = $derived(submittedKey === key);

  $effect(() => {
    void key;
    slot = null;
    artistGuess = "";
    titleGuess = "";
    useJoker = false;
  });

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
  const timeUp = $derived(started && elapsed >= round.clipMs);

  function submit(e?: SubmitEvent) {
    e?.preventDefault();
    if (!clipStart || locked || slot === null) return;
    submittedKey = key;
    conn.send({
      type: "answer",
      round: round.index,
      slot,
      joker: useJoker && tokens >= JOKER_COST,
      artist: artistGuess.trim() || undefined,
      title: titleGuess.trim() || undefined,
      elapsedMs: Date.now() - clipStart.startedAt,
    });
  }

  // When time runs out, a song that is already placed counts as answered.
  $effect(() => {
    if (timeUp && !locked && slot !== null) submit();
  });

  // ---- dragging: the slot follows the pointer, measured against the centers of the placed cards ----

  let list = $state<HTMLOListElement | null>(null);
  let dragging = $state(false);

  function slotAt(x: number, y: number): number {
    const rects = [...(list?.querySelectorAll<HTMLElement>("[data-card]") ?? [])].map((el) => el.getBoundingClientRect());
    // Wide screens lay the cards out in rows from left to right: a card comes before the pointer if
    // its row is above, or if it is in the pointer's row and left of it.
    if (list && getComputedStyle(list).flexDirection === "row") {
      return rects.filter((r) => r.bottom < y || (r.top <= y && r.left + r.width / 2 < x)).length;
    }
    return rects.filter((r) => r.top + r.height / 2 < y).length;
  }

  function startDrag(e: PointerEvent) {
    if (locked || e.button > 0) return;
    e.preventDefault();
    dragging = true;
    const move = (ev: PointerEvent) => {
      slot = slotAt(ev.clientX, ev.clientY);
      // Scroll along when dragging near the edge of the screen.
      if (ev.clientY < 70) window.scrollBy(0, -14);
      else if (ev.clientY > window.innerHeight - 70) window.scrollBy(0, 14);
    };
    const end = () => {
      dragging = false;
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
    if (slot !== null) move(e);
  }

  function nudge(delta: number) {
    if (slot === null || locked) return;
    slot = Math.min(Math.max(slot + delta, 0), cards.length);
  }

  /** With many cards the tiles shrink to stay in one row on wide screens, so they need smaller type. */
  const tight = $derived(cards.length >= 6);
  /** Width of the first gap on wide screens: tiles (8rem) and gaps (2rem) shrink in proportion. */
  const gapWidth = $derived(`min(2rem, ${(200 / (cards.length * 8 + (cards.length + 1) * 2)).toFixed(3)}%)`);

  type Item = { kind: "gap"; slot: number } | { kind: "card"; card: TimelineCard } | { kind: "new" };
  const items = $derived.by(() => {
    const out: (Item & { key: string })[] = [];
    for (let i = 0; i <= cards.length; i++) {
      out.push(slot === i ? { kind: "new", key: "new" } : { kind: "gap", slot: i, key: `gap-${i}` });
      if (i < cards.length) out.push({ kind: "card", card: cards[i], key: `card-${cards[i].id}` });
    }
    return out;
  });

  const placedBetween = $derived.by(() => {
    if (slot === null) return "";
    const before = cards[slot - 1]?.year;
    const after = cards[slot]?.year;
    if (before === undefined && after === undefined) return "";
    if (before === undefined) return `vor ${after}`;
    if (after === undefined) return `nach ${before}`;
    return before === after ? `um ${before}` : `zwischen ${before} und ${after}`;
  });
</script>

{#snippet newCard(placed: boolean)}
  <div
    class="flex touch-none items-center gap-3 rounded-2xl border-2 border-dashed px-3 py-2 select-none
      lg:h-full lg:min-h-36 lg:w-full lg:flex-col lg:justify-center lg:gap-1 lg:text-center {placed && tight ? 'lg:px-1' : 'lg:px-2'}
      {locked ? 'border-white/30 bg-white/10' : 'cursor-grab border-pink-400 bg-pink-500/15 shadow-lg shadow-pink-500/20'}
      {dragging ? 'cursor-grabbing ring-2 ring-pink-300' : ''}"
    onpointerdown={startDrag}
    role="group"
    aria-label="Neuer Song"
  >
    <span class="w-16 shrink-0 text-center text-3xl font-black text-pink-300 lg:w-auto">?</span>
    <span class="min-w-0 flex-1 lg:w-full lg:flex-none">
      <span class="block font-semibold {placed && tight ? 'lg:text-xs xl:text-sm' : ''}">{locked ? "Eingeordnet" : "Dieser Song"}</span>
      <span class="block text-sm text-white/55 {placed && tight ? 'lg:text-xs' : ''}">
        {placed ? placedBetween || "hier" : "Zieh mich in deinen Zeitstrahl"}
      </span>
    </span>
    {#if placed && !locked}
      <span class="flex flex-col lg:flex-row lg:gap-1">
        <button
          class="rounded-lg px-2 lg:px-1.5 text-white/70 hover:bg-white/10 disabled:opacity-30"
          aria-label="Früher einordnen"
          disabled={slot === 0}
          onpointerdown={(e) => e.stopPropagation()}
          onclick={() => nudge(-1)}><span class="lg:hidden">▲</span><span class="hidden lg:inline">◀</span></button
        >
        <button
          class="rounded-lg px-2 lg:px-1.5 text-white/70 hover:bg-white/10 disabled:opacity-30"
          aria-label="Später einordnen"
          disabled={slot === cards.length}
          onpointerdown={(e) => e.stopPropagation()}
          onclick={() => nudge(1)}><span class="lg:hidden">▼</span><span class="hidden lg:inline">▶</span></button
        >
      </span>
    {:else if !locked}
      <span class="text-xl text-white/40" aria-hidden="true">⠿</span>
    {/if}
  </div>
{/snippet}

<div class="flex flex-1 flex-col gap-5">
  <div class="flex flex-wrap items-center justify-between gap-3">
    <span class="rounded-xl bg-white/5 px-3 py-1.5 text-sm font-semibold text-white/70">Runde {round.index + 1}</span>
    <span class="flex gap-2 text-sm font-semibold">
      <span class="rounded-xl bg-white/5 px-3 py-1.5" title="Karten in deinem Zeitstrahl">
        🃏 {cards.length} / {game.settings.timelineGoal}
      </span>
      <span class="rounded-xl bg-amber-400/15 px-3 py-1.5 text-amber-200" title="Bonuspunkte">⭐ {tokens}</span>
    </span>
  </div>

  <!-- Phones: clip, timeline, then the controls. Wide screens: clip and controls side by side,
       the timeline across the full width below. -->
  <div class="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:gap-5">
    <section class="card flex flex-col items-center gap-3 py-5 text-center lg:col-start-1 lg:row-start-1 lg:justify-center">
      {#if !started}
        {#if countdown > 0}
          {#key countdown}
            <span class="animate-pop text-6xl font-black tabular-nums gradient-text">{countdown}</span>
          {/key}
          <p class="text-white/60">Gleich geht's los …</p>
        {:else}
          <span class="h-10 w-10 animate-spin rounded-full border-4 border-white/20 border-t-pink-400"></span>
          <p class="text-white/60">Song lädt …</p>
        {/if}
      {:else}
        <Equalizer playing={!timeUp} />
        <h2 class="text-2xl font-extrabold">Wann kam der Song raus?</h2>
        {#if clipStart && !clipStart.audible && soundFixedKey !== key}
          <button
            class="btn-secondary text-sm"
            onclick={async () => {
              if (await player.retry()) soundFixedKey = key;
            }}
          >
            {clipStart.problem === "load" ? "⚠️ Song lädt nicht – nochmal versuchen" : "🔇 Ton blockiert – hier klicken"}
          </button>
        {/if}
      {/if}
      <div class="mt-1 h-3 w-full overflow-hidden rounded-full bg-white/10">
        <div
          class="h-full rounded-full bg-gradient-to-r from-pink-500 via-fuchsia-400 to-indigo-400"
          style="width: {started ? remaining * 100 : 100}%"
        ></div>
      </div>
      <p class="h-5 text-sm text-white/50">
        {#if locked}
          Gespeichert – warte auf die anderen …
        {:else if timeUp}
          Zeit abgelaufen
        {:else if slot === null}
          Ordne den Song in deinen Zeitstrahl ein
        {/if}
      </p>
    </section>

    <section class="card lg:col-span-2 lg:row-start-2">
      <p class="label">
        Dein Zeitstrahl
        <span class="font-normal normal-case text-white/40"
          >· älteste <span class="lg:hidden">oben</span><span class="hidden lg:inline">links</span></span
        >
      </p>
      {#if slot === null}
        <!-- On wide screens indented by the width of a gap, so it hangs above the first card. -->
        <div class="mb-3 lg:ml-[var(--gap)] lg:w-32" style="--gap: {gapWidth}">{@render newCard(false)}</div>
      {/if}
      <ol bind:this={list} class="flex flex-col lg:flex-row lg:items-stretch">
        {#each items as item (item.key)}
          <li class="lg:flex lg:min-w-0 {item.kind !== 'gap' ? 'lg:basis-32' : locked ? 'lg:basis-2' : 'lg:basis-8'}">
            {#if item.kind === "card"}
              <div data-card class="py-1 lg:w-full lg:min-w-0 lg:py-0"><TimelineCardView card={item.card} fill={tight} /></div>
            {:else if item.kind === "new"}
              <div class="py-1 lg:w-full lg:min-w-0 lg:py-0">{@render newCard(true)}</div>
            {:else if !locked}
              <button
                class="group flex h-7 w-full items-center gap-2 px-2 text-xs text-white/35 transition hover:text-pink-200 focus-visible:text-pink-200
                  lg:h-auto lg:w-full lg:flex-col lg:gap-1 lg:px-0 lg:py-2
                  {dragging ? 'pointer-events-none' : ''}"
                aria-label="Hier einordnen"
                onclick={() => (slot = item.slot)}
              >
                <span class="h-0.5 flex-1 rounded bg-white/10 group-hover:bg-pink-400/60 lg:h-auto lg:w-0.5"></span>
                <span class="lg:hidden">＋ hier</span><span class="hidden text-base lg:inline">＋</span>
                <span class="h-0.5 flex-1 rounded bg-white/10 group-hover:bg-pink-400/60 lg:h-auto lg:w-0.5"></span>
              </button>
            {:else}
              <div class="h-2 lg:h-auto"></div>
            {/if}
          </li>
        {/each}
      </ol>
    </section>

    <form class="card flex flex-col gap-3 lg:col-start-2 lg:row-start-1" onsubmit={submit}>
      <div>
        <p class="label mb-1">Bonus: Titel und Interpret</p>
        <p class="text-sm text-white/45">Optional. Stimmt beides und liegt die Karte richtig, gibt es +1 ⭐.</p>
      </div>
      <input
        bind:value={titleGuess}
        class="input"
        maxlength={MAX_TEXT_ANSWER_LENGTH}
        placeholder="Titel"
        aria-label="Titel"
        autocomplete="off"
        autocapitalize="off"
        spellcheck="false"
        enterkeyhint="next"
        disabled={locked}
        onkeydown={(e) => {
          // Enter moves on to the artist instead of submitting.
          if (e.key === "Enter") {
            e.preventDefault();
            artistInput?.focus();
          }
        }}
      />
      <input
        bind:this={artistInput}
        bind:value={artistGuess}
        class="input"
        maxlength={MAX_TEXT_ANSWER_LENGTH}
        placeholder="Interpret"
        aria-label="Interpret"
        autocomplete="off"
        autocapitalize="off"
        spellcheck="false"
        enterkeyhint="done"
        disabled={locked}
      />
      <button
        type="button"
        class="chip justify-center py-2 {useJoker ? 'chip-active' : ''}"
        aria-pressed={useJoker}
        disabled={locked || tokens < JOKER_COST}
        title={tokens < JOKER_COST ? `Du brauchst ${JOKER_COST} ⭐` : "Die Karte bleibt auch bei falscher Position"}
        onclick={() => (useJoker = !useJoker)}
      >
        🃏 Joker einsetzen (−{JOKER_COST} ⭐){useJoker ? " ✓" : ""}
      </button>
      <button class="btn-primary py-3" type="submit" disabled={!started || locked || slot === null || timeUp}>
        {slot === null ? "Erst einordnen" : "Festlegen"}
      </button>
    </form>

    <div class="flex flex-wrap content-start justify-center gap-2 lg:col-span-2 lg:row-start-3">
      {#each game.players.filter((p) => p.connected) as p (p.id)}
        <span
          class="rounded-full px-3 py-1 text-sm transition {p.answered
            ? 'bg-emerald-400/15 text-emerald-200'
            : 'bg-white/5 text-white/50'}"
        >
          {p.answered ? "✓" : "…"}
          {p.name} · 🃏{p.cards}
        </span>
      {/each}
    </div>
  </div>
</div>
