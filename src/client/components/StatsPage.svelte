<script lang="ts">
  import { GROUP_ID, percent, type GameDetail, type GameSummary, type GroupOverview, type PlayerStats, type Tally } from "../../shared/stats";
  import {
    deleteGame,
    forgetGroup,
    groupPath,
    groups,
    loadGame,
    loadOverview,
    mergePlayers,
    rememberGroup,
  } from "../lib/groups.svelte";
  import { cardCount, DIFFICULTY_LABELS, formatSeconds, GAME_MODE_ICONS, GAME_MODE_LABELS, songCount } from "../lib/labels";
  import { navigate } from "../lib/session.svelte";
  import Logo from "./Logo.svelte";

  /** Below this many answers a rate says little, so it does not count as someone's strength. */
  const MIN_ANSWERS = 5;

  const idFromHash = () => (GROUP_ID.test(location.hash.slice(1)) ? location.hash.slice(1) : null);
  let id = $state(idFromHash());
  let overview = $state<GroupOverview | null>(null);
  let error = $state("");
  let openPlayer = $state<number | null>(null);
  let openGame = $state<number | null>(null);
  let details = $state<Record<number, GameDetail>>({});
  let confirmDelete = $state<number | null>(null);
  let mergeInto = $state("");
  let copied = $state(false);

  $effect(() => {
    // With a single known group there is nothing to choose.
    if (!id && groups.saved.length === 1) history.replaceState({}, "", groupPath((id = groups.saved[0].id)));
  });

  $effect(() => {
    const current = id;
    overview = null;
    openPlayer = openGame = null;
    details = {};
    error = "";
    if (current) void refresh(current);
  });

  async function refresh(current: string) {
    try {
      const data = await loadOverview(current);
      if (current !== id) return;
      overview = data;
      await rememberGroup(current, data.name);
    } catch (err) {
      if (current === id) error = message(err);
    }
  }

  const message = (err: unknown) => (err instanceof Error ? err.message : "Das hat nicht geklappt.");

  async function toggleGame(game: number) {
    confirmDelete = null;
    openGame = openGame === game ? null : game;
    if (!id || openGame === null || details[game]) return;
    try {
      details[game] = await loadGame(id, game);
    } catch (err) {
      error = message(err);
    }
  }

  async function remove(game: number) {
    if (!id) return;
    if (confirmDelete !== game) {
      confirmDelete = game;
      return;
    }
    try {
      await deleteGame(id, game);
      openGame = confirmDelete = null;
      await refresh(id);
    } catch (err) {
      error = message(err);
    }
  }

  async function merge(from: PlayerStats) {
    const into = overview?.players.find((p) => String(p.id) === mergeInto);
    if (!id || !into) return;
    if (!confirm(`Alle Spiele von „${from.name}“ zu „${into.name}“ zählen? Das lässt sich nicht rückgängig machen.`)) return;
    error = "";
    try {
      await mergePlayers(id, from.id, into.id);
      openPlayer = null;
      await refresh(id);
    } catch (err) {
      error = message(err);
    }
  }

  async function copyLink() {
    await navigator.clipboard.writeText(location.href);
    copied = true;
    setTimeout(() => (copied = false), 1800);
  }

  const rate = (t: Tally) => (percent(t) === null ? "–" : `${percent(t)} %`);
  const date = (ms: number) => new Date(ms).toLocaleDateString("de-DE", { day: "numeric", month: "short", year: "numeric" });
  const time = (ms: number) => new Date(ms).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
  const livesText = (lives: number) => (lives === 0 ? "∞ Leben" : `${lives} Leben`);

  function strength(p: PlayerStats): string | null {
    const best = [...p.bySource].filter((s) => s.total >= MIN_ANSWERS).sort((a, b) => b.correct / b.total - a.correct / a.total)[0];
    return best && best.correct * 2 >= best.total ? `${best.label} (${percent(best)} %)` : null;
  }

  function result(g: GameSummary): string {
    if (g.mode === "coop") return `🃏 ${cardCount(g.cards)}`;
    const winners = g.players.filter((p) => p.rank === 1);
    const value = g.mode === "quiz" ? `${winners[0]?.score ?? 0} Punkte` : cardCount(winners[0]?.cards ?? 0);
    return `${g.players.length > 1 ? "🏆 " : ""}${winners.map((p) => p.name).join(" & ")} · ${value}`;
  }
</script>

<svelte:window onhashchange={() => (id = idFromHash())} />

{#snippet bars(title: string, rows: ({ label: string } & Tally)[])}
  <div>
    <p class="label">{title}</p>
    <ul class="flex flex-col gap-1.5">
      {#each rows as row (row.label)}
        <li class="grid grid-cols-[minmax(0,8rem)_1fr_auto] items-center gap-3 text-sm">
          <span class="truncate" title={row.label}>{row.label}</span>
          <span class="h-2 overflow-hidden rounded-full bg-white/10">
            <span class="block h-full rounded-full bg-pink-400" style="width: {percent(row) ?? 0}%"></span>
          </span>
          <span class="w-24 text-right text-white/60 tabular-nums">{rate(row)} <span class="text-white/35">({row.correct}/{row.total})</span></span>
        </li>
      {:else}
        <li class="text-sm text-white/45">Noch keine Antworten</li>
      {/each}
    </ul>
  </div>
{/snippet}

{#snippet record(icon: string, title: string, value: string, note: string)}
  <li class="rounded-2xl bg-white/5 px-4 py-3">
    <p class="text-sm text-white/55">{icon} {title}</p>
    <p class="text-2xl font-black tabular-nums">{value}</p>
    <p class="text-sm break-words text-white/55">{note}</p>
  </li>
{/snippet}

<main class="mx-auto flex min-h-dvh max-w-5xl flex-col gap-5 px-4 pb-10 sm:px-6">
  <header class="flex items-center justify-between gap-4 py-4">
    <button onclick={() => navigate("/")} aria-label="Zur Startseite"><Logo size="sm" /></button>
    {#if overview}
      <button class="btn-secondary px-4 py-2 text-sm" onclick={copyLink}>{copied ? "✓ Kopiert" : "Link für Freunde kopieren"}</button>
    {/if}
  </header>

  {#if error}<p class="rounded-2xl bg-rose-500/15 px-4 py-3 text-sm text-rose-200">{error}</p>{/if}

  {#if groups.saved.length > 1 || (!id && groups.saved.length > 0)}
    <nav class="flex flex-wrap gap-2" aria-label="Gruppen">
      {#each groups.saved as g (g.id)}
        <a class="chip" class:chip-active={g.id === id} href={groupPath(g.id)}>{g.name}</a>
      {/each}
    </nav>
  {/if}

  {#if !id}
    <section class="card text-white/60">
      {groups.saved.length > 0
        ? "Wähle eine Gruppe aus."
        : "Hier ist noch keine Gruppe gespeichert. Leg eine beim Einrichten eines Spiels an, oder öffne den Gruppenlink deiner Freunde."}
    </section>
  {:else if !overview}
    {#if error}
      <button
        class="btn-secondary self-start text-sm"
        onclick={() => {
          forgetGroup(id!);
          navigate("/");
        }}>Gruppe aus diesem Browser entfernen</button
      >
    {:else}
      <p class="py-10 text-center text-white/50">Lädt …</p>
    {/if}
  {:else}
    <div>
      <h1 class="text-4xl font-black break-words">{overview.name}</h1>
      <p class="mt-1 text-sm text-white/50">Wer den Link hat, kann alles hier sehen und Spiele löschen.</p>
    </div>

    {#if overview.games.length === 0}
      <section class="card text-white/60">Noch keine Spiele. Wähle die Gruppe beim Einrichten eines Spiels aus, dann landet es hier.</section>
    {:else}
      {@const { records } = overview}
      {#if records.coop.length + records.score.length > 0 || records.streak || records.fastest}
        <section class="card">
          <h2 class="label">Rekorde</h2>
          <ul class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {#each records.coop as r (r.gameId)}
              {@render record("🤝", `Gemeinsam · ${livesText(r.lives)} · ${DIFFICULTY_LABELS[r.difficulty].label}`, cardCount(r.cards), `${r.players.join(", ")} · ${date(r.endedAt)}`)}
            {/each}
            {#each records.score as r (r.songs)}
              {@render record("🎤", `Quiz mit ${r.songs} Songs`, `${r.value} Punkte`, `${r.name} · ${date(r.endedAt)}`)}
            {/each}
            {#if records.streak}
              {@render record("🔥", "Längste Serie", `${records.streak.value} richtig`, `${records.streak.name} · ${date(records.streak.endedAt)}`)}
            {/if}
            {#if records.fastest}
              {@render record("⚡", "Schnellste Antwort", formatSeconds(records.fastest.value), `${records.fastest.name} · ${date(records.fastest.endedAt)}`)}
            {/if}
          </ul>
        </section>
      {/if}

      <section class="card">
        <h2 class="label">Spieler</h2>
        <ul class="flex flex-col gap-2">
          {#each overview.players as p (p.id)}
            {@const best = strength(p)}
            <li class="rounded-2xl bg-white/5">
              <button
                class="grid w-full grid-cols-2 items-center gap-x-4 gap-y-1 px-4 py-3 text-left sm:grid-cols-[minmax(0,1.5fr)_repeat(4,minmax(0,1fr))]"
                aria-expanded={openPlayer === p.id}
                onclick={() => {
                  openPlayer = openPlayer === p.id ? null : p.id;
                  mergeInto = "";
                }}
              >
                <span class="col-span-2 min-w-0 sm:col-span-1">
                  <span class="block truncate font-semibold">{p.name}</span>
                  {#if best}<span class="block truncate text-xs text-pink-200">stark bei {best}</span>{/if}
                </span>
                {#each [["Spiele", String(p.games)], ["Siege", p.versusGames ? `${p.wins} von ${p.versusGames}` : "–"], ["Quiz richtig", rate(p.quiz)], ["Eingeordnet", rate(p.placed)]] as [label, value] (label)}
                  <span class="text-sm">
                    <span class="block text-xs text-white/45">{label}</span>
                    <span class="font-semibold tabular-nums">{value}</span>
                  </span>
                {/each}
              </button>
              {#if openPlayer === p.id}
                <div class="flex flex-col gap-5 border-t border-white/10 px-4 py-4">
                  <div class="grid gap-6 md:grid-cols-2">
                    {@render bars("Nach Jahrzehnt", p.byDecade)}
                    {@render bars("Nach Kategorie", p.bySource)}
                  </div>
                  {#if p.named > 0}<p class="text-sm text-white/55">In Zeitstrahl-Spielen {p.named}-mal Titel und Interpret erkannt.</p>{/if}
                  {#if overview.players.length > 1}
                    <div class="flex flex-wrap items-center gap-2 text-sm text-white/55">
                      <label for="merge-{p.id}">Ist dieselbe Person wie</label>
                      <select id="merge-{p.id}" class="rounded-xl border border-white/15 bg-ink-900 px-3 py-1.5 text-white" bind:value={mergeInto}>
                        <option value="">…</option>
                        {#each overview.players.filter((o) => o.id !== p.id) as o (o.id)}<option value={String(o.id)}>{o.name}</option>{/each}
                      </select>
                      <button class="chip py-1.5" disabled={!mergeInto} onclick={() => merge(p)}>Zusammenlegen</button>
                    </div>
                  {/if}
                </div>
              {/if}
            </li>
          {/each}
        </ul>
      </section>

      <section class="card">
        <h2 class="label">Spielverlauf</h2>
        <ul class="flex flex-col gap-2">
          {#each overview.games as g (g.id)}
            <li class="rounded-2xl bg-white/5">
              <button class="flex w-full flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 text-left" aria-expanded={openGame === g.id} onclick={() => toggleGame(g.id)}>
                <span class="text-2xl" title={GAME_MODE_LABELS[g.mode].label}>{GAME_MODE_ICONS[g.mode]}</span>
                <span class="min-w-0 flex-1 basis-56">
                  <span class="block font-semibold break-words">{result(g)}</span>
                  <span class="block truncate text-sm text-white/50">
                    {GAME_MODE_LABELS[g.mode].label}{g.buzzer ? " mit Buzzer" : ""} · {songCount(g.songs)} · {g.sources.join(", ")}
                  </span>
                </span>
                <span class="text-sm text-white/50 tabular-nums">{date(g.endedAt)}, {time(g.endedAt)}</span>
              </button>
              {#if openGame === g.id}
                <div class="flex flex-col gap-4 border-t border-white/10 px-4 py-4">
                  <p class="text-sm text-white/60">
                    {g.mode === "coop"
                      ? `${g.players.map((p) => p.name).join(", ")} · ${livesText(g.lives)}`
                      : g.players.map((p) => `${p.rank}. ${p.name} (${g.mode === "quiz" ? p.score : `🃏 ${p.cards}`})`).join(" · ")}
                    · {DIFFICULTY_LABELS[g.difficulty].label}
                  </p>
                  {#if details[g.id]}
                    <ol class="flex flex-col gap-2">
                      {#each details[g.id].rounds as r, i (i)}
                        <li class="flex items-center gap-3">
                          {#if r.cover}<img src={r.cover} alt="" class="h-10 w-10 shrink-0 rounded-lg object-cover" loading="lazy" />{/if}
                          <span class="min-w-0 flex-1">
                            <a class="block truncate font-medium hover:underline" href={r.link} target="_blank" rel="noreferrer">{r.title}</a>
                            <span class="block truncate text-sm text-white/50">{r.artist}{r.year ? ` · ${r.year}` : ""}</span>
                          </span>
                          <span class="flex max-w-[50%] flex-wrap justify-end gap-1">
                            {#each r.answers.filter((a) => a.correct !== null || a.named) as a (a.name)}
                              <span class="rounded-full px-2 py-0.5 text-xs {a.correct ? 'bg-emerald-400/15 text-emerald-200' : a.correct === null ? 'bg-amber-400/15 text-amber-200' : 'bg-white/5 text-white/45'}">
                                {a.correct === null ? "" : a.correct ? "✓ " : "✗ "}{a.name}{a.named ? " ⭐" : ""}
                              </span>
                            {/each}
                          </span>
                        </li>
                      {/each}
                    </ol>
                  {:else}
                    <p class="text-sm text-white/50">Lädt …</p>
                  {/if}
                  <button class="self-start text-sm text-rose-200/80 underline-offset-4 hover:underline" onclick={() => remove(g.id)}>
                    {confirmDelete === g.id ? "Endgültig löschen? Nochmal klicken" : "Spiel löschen"}
                  </button>
                </div>
              {/if}
            </li>
          {/each}
        </ul>
      </section>
    {/if}
  {/if}
</main>
