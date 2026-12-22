<script lang="ts">
  import { onDestroy } from "svelte";
  import { player } from "../lib/audio";
  import { followClip } from "../lib/clip.svelte";
  import { RoomConnection } from "../lib/connection.svelte";
  import { navigate, newRoomCode, normalizeCode } from "../lib/session.svelte";
  import CoopFinished from "./CoopFinished.svelte";
  import Finished from "./Finished.svelte";
  import Logo from "./Logo.svelte";
  import TimelineFinished from "./TimelineFinished.svelte";
  import TvLobby from "./TvLobby.svelte";
  import TvReveal from "./TvReveal.svelte";
  import TvRound from "./TvRound.svelte";

  let code = $state(normalizeCode(location.pathname.split("/")[2] ?? ""));
  let conn = $state<RoomConnection | null>(null);
  let volume = $state(player.volume);
  const clip = followClip(() => conn, true);
  const game = $derived(conn?.state ?? null);

  $effect(() => {
    player.volume = volume;
  });
  onDestroy(() => conn?.close());

  /** Runs in a click, which also allows the page to play sound. */
  function start(room: string) {
    player.unlock();
    code = room;
    history.replaceState({}, "", `/tv/${room}`);
    conn = new RoomConnection(room, "", () => "");
    document.documentElement.requestFullscreen?.().catch(() => {});
  }
</script>

{#if !conn}
  <main class="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-8 px-5 py-10">
    <button class="self-center" onclick={() => navigate("/")} aria-label="Zur Startseite"><Logo /></button>
    <div class="card flex flex-col gap-5">
      <div>
        <p class="label">📺 TV-Modus</p>
        <p class="text-white/70">
          Dieser Bildschirm spielt die Musik und zeigt das Spiel. Alle spielen mit dem eigenen Handy, auch der Host.
        </p>
      </div>
      <button class="btn-primary py-4 text-lg" onclick={() => start(normalizeCode(code).length >= 4 ? normalizeCode(code) : newRoomCode())}>
        {normalizeCode(code).length >= 4 ? `Raum ${normalizeCode(code)} anzeigen` : "Bildschirm starten"}
      </button>
      <label class="block">
        <span class="label block">Schon ein Raum offen?</span>
        <input class="input font-mono text-lg tracking-[0.3em] uppercase" bind:value={code} maxlength={8} placeholder="CODE" />
      </label>
    </div>
  </main>
{:else}
  <main class="mx-auto flex min-h-dvh max-w-[100rem] flex-col px-6 pb-8 lg:px-10">
    <header class="flex items-center justify-between gap-6 py-5">
      <Logo size="sm" />
      <div class="flex items-center gap-5">
        <input type="range" min="0" max="1" step="0.05" bind:value={volume} class="w-28 accent-pink-500" aria-label="Lautstärke" />
        <span class="flex items-center gap-2 font-mono text-xl font-bold tracking-[0.2em]">
          <span class="h-2.5 w-2.5 rounded-full {conn.status === 'open' ? 'bg-emerald-400' : 'animate-pulse bg-amber-400'}"></span>{code}
        </span>
      </div>
    </header>
    {#if !game}
      <p class="flex flex-1 items-center justify-center text-white/50">Verbinde …</p>
    {:else if game.phase === "playing" && game.round}
      <TvRound {game} round={game.round} {conn} clipStart={clip.start} />
    {:else if game.phase === "reveal" && game.reveal}
      <TvReveal {game} reveal={game.reveal} />
    {:else if game.phase === "finished"}
      {#if game.coop}
        <CoopFinished {game} coop={game.coop} {conn} />
      {:else if game.settings.gameMode === "timeline"}
        <TimelineFinished {game} {conn} />
      {:else}
        <Finished {game} {conn} />
      {/if}
    {:else}
      <TvLobby {game} {code} />
    {/if}
  </main>
{/if}
