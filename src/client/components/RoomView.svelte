<script lang="ts">
  import { onDestroy } from "svelte";
  import { player, type ClipStart } from "../lib/audio";
  import { RoomConnection } from "../lib/connection.svelte";
  import { getPlayerId, navigate, session } from "../lib/session.svelte";
  import CoopFinished from "./CoopFinished.svelte";
  import CoopReveal from "./CoopReveal.svelte";
  import Finished from "./Finished.svelte";
  import JoinGate from "./JoinGate.svelte";
  import Lobby from "./Lobby.svelte";
  import Logo from "./Logo.svelte";
  import Reveal from "./Reveal.svelte";
  import Round from "./Round.svelte";
  import TimelineFinished from "./TimelineFinished.svelte";
  import TimelineReveal from "./TimelineReveal.svelte";
  import TimelineRound from "./TimelineRound.svelte";

  let { code }: { code: string } = $props();

  let conn = $state<RoomConnection | null>(null);
  let clipStart = $state<ClipStart | null>(null);
  let roundKey = "";
  let volume = $state(player.volume);

  $effect(() => {
    if (session.joinedCode !== code || conn) return;
    conn = new RoomConnection(code, getPlayerId(), () => session.name);
  });

  onDestroy(() => {
    conn?.close();
    player.stop();
  });

  // Audio follows the game phase: schedule the clip per round, let it play on during the reveal.
  $effect(() => {
    const game = conn?.state;
    if (!game || !conn) return;
    if (game.phase === "playing" && game.round) {
      const round = game.round;
      const key = `${round.index}:${round.startAt}`;
      if (key === roundKey) return;
      roundKey = key;
      clipStart = null;
      player
        .playClip(round.previewUrl, conn.toLocalTime(round.startAt), round.offsetSec, round.clipMs)
        .then((start) => {
          if (start && roundKey === key) clipStart = start;
        });
    } else if (game.phase === "reveal") {
      player.continuePlaying();
    } else {
      roundKey = "";
      player.stop();
    }
  });

  $effect(() => {
    player.volume = volume;
  });

  function leave() {
    if (conn?.state && conn.state.phase !== "lobby" && !confirm("Spiel wirklich verlassen?")) return;
    navigate("/");
  }
</script>

{#if session.joinedCode !== code}
  <JoinGate {code} />
{:else}
  <!-- Timeline games use the extra width of large screens for the cards. -->
  <div
    class="mx-auto flex min-h-dvh flex-col px-4 pb-10 sm:px-6
      {conn?.state && conn.state.phase !== 'lobby' && conn.state.phase !== 'loading' && conn.state.settings.gameMode !== 'quiz'
      ? 'max-w-7xl'
      : 'max-w-5xl'}"
  >
    <header class="flex items-center justify-between gap-4 py-4">
      <button onclick={leave} aria-label="Raum verlassen"><Logo size="sm" /></button>
      <div class="flex items-center gap-4">
        <label class="hidden items-center gap-2 text-white/60 sm:flex" title="Lautstärke">
          <svg viewBox="0 0 24 24" class="h-5 w-5" fill="currentColor" aria-hidden="true">
            <path d="M3 10v4a1 1 0 0 0 1 1h3l4 4V5L7 9H4a1 1 0 0 0-1 1Zm13.5 2A4.5 4.5 0 0 0 14 8v8a4.5 4.5 0 0 0 2.5-4Z" />
          </svg>
          <input type="range" min="0" max="1" step="0.05" bind:value={volume} class="w-24 accent-pink-500" aria-label="Lautstärke" />
        </label>
        <div class="flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-1.5">
          <span
            class="h-2 w-2 rounded-full {conn?.status === 'open' ? 'bg-emerald-400' : 'animate-pulse bg-amber-400'}"
            title={conn?.status === "open" ? "Verbunden" : "Verbinde …"}
          ></span>
          <span class="font-mono text-sm font-semibold tracking-[0.2em]">{code}</span>
        </div>
      </div>
    </header>

    {#if !conn?.state}
      <div class="flex flex-1 items-center justify-center text-white/50">Verbinde mit Raum {code} …</div>
    {:else if conn.state.phase === "lobby" || conn.state.phase === "loading"}
      <Lobby game={conn.state} {conn} />
    {:else if conn.state.phase === "playing" && conn.state.round}
      {#if conn.state.round.mode !== "quiz"}
        <TimelineRound game={conn.state} round={conn.state.round} {conn} {clipStart} />
      {:else}
        <Round game={conn.state} round={conn.state.round} {conn} {clipStart} />
      {/if}
    {:else if conn.state.phase === "reveal" && conn.state.reveal}
      {#if conn.state.coop && conn.state.reveal.coop}
        <CoopReveal game={conn.state} coop={conn.state.coop} reveal={conn.state.reveal} placement={conn.state.reveal.coop} {conn} />
      {:else if conn.state.reveal.mode === "timeline"}
        <TimelineReveal game={conn.state} reveal={conn.state.reveal} {conn} />
      {:else}
        <Reveal game={conn.state} reveal={conn.state.reveal} {conn} />
      {/if}
    {:else if conn.state.phase === "finished"}
      {#if conn.state.coop}
        <CoopFinished game={conn.state} coop={conn.state.coop} {conn} />
      {:else if conn.state.settings.gameMode === "timeline"}
        <TimelineFinished game={conn.state} {conn} />
      {:else}
        <Finished game={conn.state} {conn} />
      {/if}
    {/if}
  </div>
{/if}
