<script lang="ts">
  import { CLIP_OPTIONS, JOKER_COST, LIVES_OPTIONS, ROUND_OPTIONS, TIMELINE_GOALS, type PublicState, type Settings } from "../../shared/protocol";
  import type { RoomConnection } from "../lib/connection.svelte";
  import { ANSWER_LABELS, DIFFICULTY_LABELS, GAME_MODE_ICONS, GAME_MODE_LABELS, MODE_LABELS } from "../lib/labels";
  import GroupPicker from "./GroupPicker.svelte";
  import PlayerList from "./PlayerList.svelte";
  import SourcePicker from "./SourcePicker.svelte";

  let { game, conn }: { game: PublicState; conn: RoomConnection } = $props();

  const isHost = $derived(game.hostId === conn.playerId);
  const host = $derived(game.players.find((p) => p.id === game.hostId));
  const loading = $derived(game.phase === "loading");
  const editable = $derived(isHost && !loading);
  let copied = $state(false);

  /**
   * The host's own edits, shown before the server echoes them back. Without this, two quick clicks
   * would both start from the old server state and the second would undo the first.
   */
  let draft = $state<Settings | null>(null);
  let draftTimer: ReturnType<typeof setTimeout> | undefined;
  const settings = $derived(draft ?? game.settings);
  /** Both modes with a timeline need songs with a known year and have no question settings. */
  const timeline = $derived(settings.gameMode !== "quiz");

  function update(patch: Partial<Settings>) {
    draft = { ...settings, ...patch };
    conn.send({ type: "updateSettings", settings: draft });
    clearTimeout(draftTimer);
    draftTimer = setTimeout(() => (draft = null), 1500);
  }

  async function copyLink() {
    await navigator.clipboard.writeText(location.href);
    copied = true;
    setTimeout(() => (copied = false), 1800);
  }
</script>

<div class="grid flex-1 gap-5 lg:grid-cols-[minmax(0,20rem)_1fr]">
  <aside class="flex flex-col gap-5">
    {#if game.tv}
      <p class="rounded-3xl bg-indigo-400/15 px-5 py-4 text-sm text-indigo-100">
        📺 TV-Modus: Die Musik kommt vom großen Bildschirm, dein Gerät bleibt stumm.
      </p>
    {/if}
    <section class="card">
      <p class="label">Freunde einladen</p>
      <button class="btn-secondary flex w-full items-center justify-center gap-2" onclick={copyLink}>
        {#if copied}
          <span class="text-emerald-300">✓ Link kopiert</span>
        {:else}
          <svg viewBox="0 0 24 24" class="h-4 w-4" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
            <rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15V5a2 2 0 0 1 2-2h10" />
          </svg>
          Einladungslink kopieren
        {/if}
      </button>
    </section>

    <section class="card">
      <p class="label">Mitspieler ({game.players.filter((p) => p.connected).length})</p>
      <PlayerList players={game.players} hostId={game.hostId} meId={conn.playerId} />
    </section>

    <GroupPicker {game} {conn} {editable} />
  </aside>

  <section class="card flex flex-col gap-6">
    <div class="flex items-baseline justify-between gap-4">
      <h2 class="text-2xl font-bold">Spiel einrichten</h2>
      {#if !isHost}
        <span class="text-sm text-white/50">{host?.name ?? "Der Host"} stellt das Spiel ein</span>
      {/if}
    </div>

    <div>
      <p class="label">Spielmodus</p>
      <div class="grid gap-2 sm:grid-cols-3">
        {#each Object.entries(GAME_MODE_LABELS) as [mode, { label, hint }] (mode)}
          <button
            class="flex flex-col rounded-2xl border-2 px-4 py-3 text-left transition {settings.gameMode === mode
              ? 'border-pink-400/80 bg-pink-500/10'
              : 'border-white/10 bg-white/[0.03] enabled:hover:bg-white/[0.07]'}"
            aria-pressed={settings.gameMode === mode}
            disabled={!editable}
            onclick={() => update({ gameMode: mode as Settings["gameMode"] })}
          >
            <span class="block text-lg font-bold">{GAME_MODE_ICONS[mode as Settings["gameMode"]]} {label}</span>
            <span class="mt-0.5 block text-sm text-white/55">{hint}</span>
          </button>
        {/each}
      </div>
    </div>

    <SourcePicker sources={settings.sources} {editable} onchange={(sources) => update({ sources })} />
    {#if timeline}
      <p class="-mt-3 text-sm text-white/45">
        Am besten Jahrzehnte mischen. Es kommen nur Songs ins Spiel, deren Erscheinungsjahr gesichert ist.
      </p>
    {/if}

    <div class="grid gap-6 sm:grid-cols-2">
      {#if settings.gameMode === "coop"}
        <div>
          <p class="label">Leben</p>
          <div class="flex flex-wrap gap-2">
            {#each LIVES_OPTIONS as n (n)}
              <button class="chip" class:chip-active={settings.lives === n} disabled={!editable} onclick={() => update({ lives: n })}>
                {n === 0 ? "∞" : `${n} ❤️`}
              </button>
            {/each}
          </div>
          <p class="mt-2 text-sm text-white/45">
            {settings.lives === 0
              ? "Ohne Ende zum Üben, zählt nicht als Rekord."
              : "Eine falsche Karte kostet ein Leben."}
            Für {JOKER_COST} ⭐ rettet ein Joker die Karte.
          </p>
        </div>
      {:else if timeline}
        <div>
          <p class="label">Ziel</p>
          <div class="flex flex-wrap gap-2">
            {#each TIMELINE_GOALS as n (n)}
              <button
                class="chip"
                class:chip-active={settings.timelineGoal === n}
                disabled={!editable}
                onclick={() => update({ timelineGoal: n })}
              >
                {n} Karten
              </button>
            {/each}
          </div>
          <p class="mt-2 text-sm text-white/45">
            Richtig eingeordnet und Titel und Interpret erkannt: +1 ⭐. Für {JOKER_COST} ⭐ bleibt eine Karte auch falsch eingeordnet liegen.
          </p>
        </div>
      {:else}
      <div>
        <p class="label">Runden</p>
        <div class="flex flex-wrap gap-2">
          {#each ROUND_OPTIONS as n (n)}
            <button class="chip" class:chip-active={settings.rounds === n} disabled={!editable} onclick={() => update({ rounds: n })}>
              {n}
            </button>
          {/each}
        </div>
      </div>
      {/if}
      <div>
        <p class="label">Cliplänge</p>
        <div class="flex flex-wrap gap-2">
          {#each CLIP_OPTIONS as s (s)}
            <button class="chip" class:chip-active={settings.clipSeconds === s} disabled={!editable} onclick={() => update({ clipSeconds: s })}>
              {s} s
            </button>
          {/each}
        </div>
      </div>
      {#if !timeline}
      <div>
        <p class="label">Fragenart</p>
        <div class="flex flex-wrap gap-2">
          {#each Object.entries(MODE_LABELS) as [mode, label] (mode)}
            <button
              class="chip"
              class:chip-active={settings.questionMode === mode}
              disabled={!editable}
              onclick={() => update({ questionMode: mode as Settings["questionMode"] })}
            >
              {label}
            </button>
          {/each}
        </div>
      </div>
      {/if}
      <div>
        <p class="label">Schwierigkeit</p>
        <div class="flex flex-wrap gap-2">
          {#each Object.entries(DIFFICULTY_LABELS) as [level, { label }] (level)}
            <button
              class="chip"
              class:chip-active={settings.difficulty === level}
              disabled={!editable}
              onclick={() => update({ difficulty: level as Settings["difficulty"] })}
            >
              {label}
            </button>
          {/each}
        </div>
        <p class="mt-2 text-sm text-white/45">{DIFFICULTY_LABELS[settings.difficulty].hint}</p>
      </div>
      {#if !timeline}
      <div>
        <p class="label">Antworten</p>
        <div class="flex flex-wrap gap-2">
          {#each Object.entries(ANSWER_LABELS).filter(([mode]) => mode !== "oral" || settings.buzzer) as [mode, { label }] (mode)}
            <button
              class="chip"
              class:chip-active={settings.answerMode === mode}
              disabled={!editable}
              onclick={() => update({ answerMode: mode as Settings["answerMode"] })}
            >
              {label}
            </button>
          {/each}
        </div>
        <p class="mt-2 text-sm text-white/45">{ANSWER_LABELS[settings.answerMode].hint}</p>
      </div>
      <div>
        <p class="label">Buzzer</p>
        <div class="flex flex-wrap gap-2">
          {#each [false, true] as on (on)}
            <button
              class="chip"
              class:chip-active={settings.buzzer === on}
              disabled={!editable}
              onclick={() => update({ buzzer: on, answerMode: !on && settings.answerMode === "oral" ? "choice" : settings.answerMode })}
            >
              {on ? "An" : "Aus"}
            </button>
          {/each}
        </div>
        <p class="mt-2 text-sm text-white/45">
          {settings.buzzer ? "Wer zuerst drückt, antwortet. Falsch: raus für diese Runde, der Song läuft weiter." : "Alle antworten gleichzeitig."}
        </p>
      </div>
      {/if}
    </div>

    <div class="mt-auto flex flex-col gap-3 border-t border-white/10 pt-5">
      {#if game.message}
        <p
          class="rounded-2xl px-4 py-3 text-sm {game.message.kind === 'error'
            ? 'bg-rose-500/15 text-rose-200'
            : 'bg-white/5 text-white/70'}"
        >
          {game.message.text}
        </p>
      {/if}
      {#if isHost}
        <button class="btn-primary py-4 text-lg" disabled={loading || conn.status !== "open" || settings.sources.length === 0} onclick={() => conn.send({ type: "start" })}>
          {#if loading}
            <span class="inline-flex items-center gap-3">
              <span class="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white"></span>
              Songs werden geladen …
            </span>
          {:else}
            Spiel starten
          {/if}
        </button>
      {:else}
        <p class="py-3 text-center text-white/60">
          {loading ? "Songs werden geladen …" : `Warte, bis ${host?.name ?? "der Host"} das Spiel startet …`}
        </p>
      {/if}
    </div>
  </section>
</div>
