<script lang="ts">
  import { JOKER_COST, type PublicState, type RoundInfo, type TimelineCard } from "../../shared/protocol";
  import { MAX_TEXT_ANSWER_LENGTH } from "../../shared/text";
  import { player, type ClipStart } from "../lib/audio";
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
    if (!movable || e.button > 0) return;
    e.preventDefault();
    dragging = true;
    const move = (ev: PointerEvent) => {
      setSlot(slotAt(ev.clientX, ev.clientY));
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
    if (slot === null || !movable) return;
    setSlot(Math.min(Math.max(slot + delta, 0), cards.length));
  }

  /** With many cards the tiles shrink to stay in one row on wide screens, so they need smaller type. */
  const tight = $derived(cards.length >= 6);
  /** Width of the first gap on wide screens: tiles (8rem) and gaps (2rem) shrink in proportion. */
  const gapWidth = $derived(`min(2rem, ${(200 / (cards.length * 8 + (cards.length + 1) * 2)).toFixed(3)}%)`);

  /** Too many cards for one readable row: wide screens then use several rows of equal columns. */
  const wrapped = $derived(cards.length > 11);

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
      {!movable ? 'border-white/30 bg-white/10' : 'cursor-grab border-pink-400 bg-pink-500/15 shadow-lg shadow-pink-500/20'}
      {dragging ? 'cursor-grabbing ring-2 ring-pink-300' : ''}"
    onpointerdown={startDrag}
    role="group"
    aria-label="Neuer Song"
  >
    <span class="w-16 shrink-0 text-center text-3xl font-black text-pink-300 lg:w-auto">?</span>
    <span class="min-w-0 flex-1 lg:w-full lg:flex-none">
      <span class="block font-semibold {placed && tight ? 'lg:text-xs xl:text-sm' : ''}">{locked && places ? "Eingeordnet" : "Dieser Song"}</span>
      <span class="block text-sm text-white/55 {placed && tight ? 'lg:text-xs' : ''}">
        {placed
          ? placedBetween || "hier"
          : places
            ? `Zieh mich in ${coop ? "den" : "deinen"} Zeitstrahl`
            : `${activeName} ordnet ein …`}
      </span>
    </span>
    {#if placed && movable}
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
    {:else if movable}
      <span class="text-xl text-white/40" aria-hidden="true">⠿</span>
    {/if}
  </div>
{/snippet}

{#snippet gap(at: number)}
  {#if movable}
    <button
      class="group flex h-7 w-full items-center gap-2 px-2 text-xs text-white/35 transition hover:text-pink-200 focus-visible:text-pink-200
        {wrapped ? 'lg:h-full' : 'lg:h-auto'} lg:w-full lg:flex-col lg:gap-1 lg:px-0 lg:py-2
        {dragging ? 'pointer-events-none' : ''}"
      aria-label="Hier einordnen"
      onclick={() => setSlot(at)}
    >
      <span class="h-0.5 flex-1 rounded bg-white/10 group-hover:bg-pink-400/60 lg:h-auto lg:w-0.5"></span>
      <span class="lg:hidden">＋ hier</span><span class="hidden text-base lg:inline">＋</span>
      <span class="h-0.5 flex-1 rounded bg-white/10 group-hover:bg-pink-400/60 lg:h-auto lg:w-0.5"></span>
    </button>
  {:else}
    <div class="h-2 lg:h-auto"></div>
  {/if}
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
          >· älteste <span class="lg:hidden">oben</span><span class="hidden lg:inline">links</span></span
        >
      </p>
      {#if slot === null}
        <!-- On wide screens indented by the width of a gap, so it hangs above the first card. -->
        <div class="mb-3 lg:ml-[var(--gap)] lg:w-32" style="--gap: {gapWidth}">{@render newCard(false)}</div>
      {/if}
      {#if wrapped}
        <!-- Every card carries the gap before it, so the columns stay aligned across the rows. -->
        <ol bind:this={list} class="flex flex-col lg:grid lg:grid-flow-row lg:grid-cols-10 lg:gap-y-3">
          {#each cards as card, i (card.id)}
            {#if slot === i}
              <li class="py-1 lg:min-w-0 lg:py-0 lg:pl-6">{@render newCard(true)}</li>
            {/if}
            <li class="lg:flex lg:min-w-0">
              <div class="lg:w-6 lg:shrink-0">{#if slot !== i}{@render gap(i)}{/if}</div>
              <div data-card class="py-1 lg:w-full lg:min-w-0 lg:py-0"><TimelineCardView {card} fill /></div>
            </li>
          {/each}
          <li class="lg:flex">
            {#if slot === cards.length}
              <div class="py-1 lg:w-full lg:min-w-0 lg:py-0 lg:pl-6">{@render newCard(true)}</div>
            {:else}
              <div class="lg:w-6">{@render gap(cards.length)}</div>
            {/if}
          </li>
        </ol>
      {:else}
        <ol bind:this={list} class="flex flex-col lg:flex-row lg:items-stretch">
          {#each items as item (item.key)}
            <li class="lg:flex lg:min-w-0 {item.kind !== 'gap' ? 'lg:basis-32' : movable ? 'lg:basis-8' : 'lg:basis-2'}">
              {#if item.kind === "card"}
                <div data-card class="py-1 lg:w-full lg:min-w-0 lg:py-0"><TimelineCardView card={item.card} fill={tight} /></div>
              {:else if item.kind === "new"}
                <div class="py-1 lg:w-full lg:min-w-0 lg:py-0">{@render newCard(true)}</div>
              {:else}
                {@render gap(item.slot)}
              {/if}
            </li>
          {/each}
        </ol>
      {/if}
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
