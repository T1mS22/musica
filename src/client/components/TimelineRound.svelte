<script lang="ts">
  import { JOKER_COST, type PublicState, type RoundInfo } from "../../shared/protocol";
  import { MAX_TEXT_ANSWER_LENGTH } from "../../shared/text";
  import { player, type ClipStart } from "../lib/audio";
  import { coopColumns } from "../lib/timeline";
  import type { RoomConnection } from "../lib/connection.svelte";
  import Equalizer from "./Equalizer.svelte";
  import Lives from "./Lives.svelte";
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
  /** Co-op mode: everyone sees the same timeline, but only the active player places the song. */
  const coop = $derived(game.coop);
  const places = $derived(!coop || coop.activeId === conn.playerId);
  const activeName = $derived(game.players.find((p) => p.id === coop?.activeId)?.name ?? "");
  const cards = $derived(coop ? coop.cards : (game.timelines[conn.playerId] ?? []));
  const tokens = $derived(coop ? coop.tokens : (me?.tokens ?? 0));

  /** The gap the new song goes into: before cards[slot]; null while not placed yet. */
  let mySlot = $state<number | null>(null);
  const slot = $derived(places ? mySlot : (coop?.placing ?? null));
  let artistGuess = $state("");
  let titleGuess = $state("");
  let artistInput = $state<HTMLInputElement | null>(null);
  let useJoker = $state(false);
  let submittedKey = $state<string | null>(null);
  const locked = $derived(submittedKey === key);
  /** Whether the song can be moved here and now. */
  const movable = $derived(places && !locked);

  function setSlot(value: number) {
    if (value === mySlot) return;
    mySlot = value;
    if (coop) conn.send({ type: "place", round: round.index, slot: value });
  }

  $effect(() => {
    void key;
    mySlot = null;
    artistGuess = "";
    titleGuess = "";
    useJoker = false;
  });

  // The turn moves on if the active player leaves; the next one then has to place the song.
  const activeId = $derived(coop?.activeId);
  $effect(() => {
    if (activeId === conn.playerId) {
      mySlot = null;
      submittedKey = null;
    }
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
    if (!clipStart || locked || (places && slot === null)) return;
    submittedKey = key;
    conn.send({
      type: "answer",
      round: round.index,
      slot: places ? (slot ?? undefined) : undefined,
      joker: places && useJoker && tokens >= JOKER_COST,
      artist: artistGuess.trim() || undefined,
      title: titleGuess.trim() || undefined,
      elapsedMs: Date.now() - clipStart.startedAt,
    });
  }

  // When time runs out, a song that is already placed counts as answered.
  $effect(() => {
    if (timeUp && !locked && (slot !== null || !places)) submit();
  });
  // Co-op mode: the round closes soon after the song is placed, so send what the others typed so far.
  const closesIn = $derived(coop?.closesAt ? Math.max(0, conn.toLocalTime(coop.closesAt) - now) : null);
  $effect(() => {
    if (closesIn !== null && closesIn < 800 && !locked && !places) submit();
  });

  // ---- placing: the cards never move; a click or a drag picks the gap closest to the pointer ----

  let list = $state<HTMLOListElement | null>(null);
  let dragging = $state(false);
  /** The gap a click would pick right now (mouse only). */
  let hoverSlot = $state<number | null>(null);

  function slotAt(x: number, y: number): number {
    const rects = [...(list?.querySelectorAll<HTMLElement>("[data-card]") ?? [])].map((el) => el.getBoundingClientRect());
    if (!list || rects.length === 0) return 0;
    if (getComputedStyle(list).gridTemplateColumns.split(" ").length === 1) {
      return rects.filter((r) => r.top + r.height / 2 < y).length;
    }
    // Several rows: take the row closest to the pointer, then the cards left of the pointer in it.
    const distance = (r: DOMRect) => Math.max(r.top - y, y - r.bottom, 0);
    const rowTop = rects.reduce((best, r) => (distance(r) < distance(best) ? r : best)).top;
    return rects.filter((r) => r.top < rowTop - 1 || (Math.abs(r.top - rowTop) <= 1 && r.left + r.width / 2 < x)).length;
  }

  function startDrag(e: PointerEvent) {
    if (!movable || e.button > 0) return;
    e.preventDefault();
    dragging = true;
    hoverSlot = null;
    const move = (ev: PointerEvent) => {
      // Picking the song up is not placing it yet: wait until the pointer reaches the timeline.
      const box = list?.getBoundingClientRect();
      if (box && ev.clientY >= box.top - 12) setSlot(slotAt(ev.clientX, ev.clientY));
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
  }

  function nudge(delta: number) {
    if (!movable) return;
    setSlot(slot === null ? Math.floor(cards.length / 2) : Math.min(Math.max(slot + delta, 0), cards.length));
  }

  function onKey(e: KeyboardEvent) {
    if (e.target instanceof HTMLInputElement || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    nudge(e.key === "ArrowLeft" ? -1 : 1);
  }

  /** Phones: a list with few cards, small tiles in rows of four with many, so all of them stay in view. */
  const many = $derived(cards.length >= 8);

  const placedBetween = $derived.by(() => {
    if (slot === null) return "";
    if (cards.length === 0) return "als erste Karte";
    const before = cards[slot - 1]?.year;
    const after = cards[slot]?.year;
    if (before === undefined && after === undefined) return "";
    if (before === undefined) return `vor ${after}`;
    if (after === undefined) return `nach ${before}`;
    return before === after ? `um ${before}` : `zwischen ${before} und ${after}`;
  });
</script>

<svelte:window onkeydown={onKey} />

<!-- Half of the marker for a gap; the card on the other side of the gap draws the other half. The "?"
     sits on the card after the gap. At the end of a row both cards show the gap. -->
{#snippet marker(side: "before" | "after", badge: boolean, preview: boolean)}
  <span
    aria-hidden="true"
    class="pointer-events-none absolute z-10 rounded-full {preview ? 'bg-pink-400/40' : 'bg-pink-400 shadow-lg shadow-pink-500/60'}
      {many ? 'inset-y-0 w-1.5' : 'inset-x-0 h-1.5 lg:inset-x-auto lg:inset-y-0 lg:h-auto lg:w-1.5'}
      {side === 'before'
      ? many
        ? '-left-[7px] lg:-left-[11px]'
        : '-top-[7px] lg:top-0 lg:-left-[11px]'
      : many
        ? '-right-[7px] lg:-right-[11px]'
        : '-bottom-[7px] lg:-right-[11px] lg:bottom-0'}"
  >
    {#if badge && !preview}
      <span
        class="absolute left-1/2 flex -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-pink-500 font-black text-white ring-[#0b0920]
          lg:top-1/2 lg:h-8 lg:w-8 lg:text-lg lg:ring-4 {many ? 'top-0 h-5 w-5 text-xs ring-2' : 'top-1/2 h-8 w-8 text-lg ring-4'}"
        >?</span
      >
    {/if}
  </span>
{/snippet}

<div class="flex flex-1 flex-col gap-5">
  <div class="flex flex-wrap items-center justify-between gap-3">
    <span class="rounded-xl bg-white/5 px-3 py-1.5 text-sm font-semibold text-white/70">Runde {round.index + 1}</span>
    {#if coop}
      <span class="order-last w-full text-center text-lg font-bold sm:order-none sm:w-auto {places ? 'text-pink-200' : 'text-white/70'}">
        {places ? "Du ordnest ein!" : `${activeName} ordnet ein`}
      </span>
    {/if}
    <span class="flex gap-2 text-sm font-semibold">
      <span class="rounded-xl bg-white/5 px-3 py-1.5" title="Karten im Zeitstrahl">
        🃏 {cards.length}{coop ? "" : ` / ${game.settings.timelineGoal}`}
        {#if coop?.best}<span class="font-normal text-white/50">· Rekord {coop.best}</span>{/if}
      </span>
      {#if coop}<Lives lives={coop.lives} max={game.settings.lives} />{/if}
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
        {#if !game.tv}<Equalizer playing={!timeUp} />{/if}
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
        {#if closesIn !== null}
          Eingeordnet – gleich kommt die Auflösung …
        {:else if locked}
          Gespeichert – warte auf die anderen …
        {:else if timeUp}
          Zeit abgelaufen
        {:else if slot === null}
          {places ? `Ordne den Song in ${coop ? "den" : "deinen"} Zeitstrahl ein` : `${activeName} überlegt noch …`}
        {/if}
      </p>
    </section>

    <section class="card lg:col-span-2 lg:row-start-2">
      <p class="label">
        {coop ? "Euer Zeitstrahl" : "Dein Zeitstrahl"}
        <span class="font-normal normal-case text-white/40"
          >· älteste <span class="lg:hidden">{many ? "oben links" : "oben"}</span><span class="hidden lg:inline">links</span></span
        >
      </p>
      <!-- Always the same height and always in view, so nothing moves while placing. -->
      <div
        class="sticky top-2 z-20 mb-4 flex h-16 items-center gap-2 rounded-2xl border-2 border-dashed px-2 backdrop-blur-md sm:gap-3 sm:px-3
          {movable ? 'border-pink-400 bg-[#2a1033]/90' : 'border-white/25 bg-[#1b1930]/90'}"
      >
        <div
          class="flex min-w-0 flex-1 items-center gap-2 self-stretch select-none sm:gap-3
            {movable ? `touch-none ${dragging ? 'cursor-grabbing' : 'cursor-grab'}` : ''}"
          onpointerdown={startDrag}
          role="group"
          aria-label="Neuer Song"
        >
          <span class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-pink-500 text-2xl font-black text-white">?</span>
          <span class="line-clamp-2 min-w-0 leading-tight font-semibold" aria-live="polite">
            {#if slot !== null}
              {locked && places ? "Eingeordnet " : ""}{placedBetween}
            {:else if places}
              <span class="lg:hidden">Tipp an, wo der Song hingehört</span>
              <span class="hidden lg:inline">Klick an die Stelle, wo der Song hingehört, oder zieh ihn dorthin</span>
            {:else}
              {activeName} ordnet ein …
            {/if}
          </span>
        </div>
        {#if movable}
          <button
            type="button"
            class="btn-secondary h-11 w-11 shrink-0 p-0"
            aria-label="Früher einordnen"
            disabled={slot === 0}
            onclick={() => nudge(-1)}>◀</button
          >
          <button
            type="button"
            class="btn-secondary h-11 w-11 shrink-0 p-0"
            aria-label="Später einordnen"
            disabled={slot === cards.length}
            onclick={() => nudge(1)}>▶</button
          >
        {/if}
      </div>
      <!-- Mouse and touch shortcut; the buttons above and the arrow keys do the same. -->
      <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
      <ol
        bind:this={list}
        class="grid gap-2 select-none lg:grid-cols-[repeat(var(--cols),minmax(0,1fr))] lg:gap-4 {many ? 'grid-cols-4' : 'grid-cols-1'}
          {movable ? 'cursor-pointer' : ''}"
        style="--cols: {coopColumns(cards.length)}"
        onclick={(e) => movable && setSlot(slotAt(e.clientX, e.clientY))}
        onpointermove={(e) => (hoverSlot = movable && !dragging && e.pointerType === "mouse" ? slotAt(e.clientX, e.clientY) : null)}
        onpointerleave={() => (hoverSlot = null)}
      >
        {#each cards as card, i (card.id)}
          <li data-card class="relative min-w-0">
            {#if slot === i}{@render marker("before", true, false)}
            {:else if hoverSlot === i}{@render marker("before", false, true)}{/if}
            <TimelineCardView {card} fill mini={many} />
            {#if slot === i + 1}{@render marker("after", i === cards.length - 1, false)}
            {:else if hoverSlot === i + 1}{@render marker("after", false, true)}{/if}
          </li>
        {/each}
      </ol>
    </section>

    <form class="card flex flex-col gap-3 lg:col-start-2 lg:row-start-1" onsubmit={submit}>
      <div>
        <p class="label mb-1">Bonus: Titel und Interpret</p>
        <p class="text-sm text-white/45">{coop
            ? "Alle dürfen raten. Hat jemand beides richtig und liegt die Karte richtig, gibt es +1 ⭐ fürs Team."
            : "Optional. Stimmt beides und liegt die Karte richtig, gibt es +1 ⭐."}</p>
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
      {#if places}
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
      {/if}
      <button class="btn-primary py-3" type="submit" disabled={!started || locked || (places && slot === null) || timeUp}>
        {places ? (slot === null ? "Erst einordnen" : "Festlegen") : titleGuess.trim() || artistGuess.trim() ? "Raten" : "Weiß ich nicht"}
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
          {p.name}{coop ? "" : ` · 🃏${p.cards}`}
        </span>
      {/each}
    </div>
  </div>
</div>
