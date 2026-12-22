<script lang="ts">
  import { renderSVG } from "uqr";
  import type { PublicState } from "../../shared/protocol";
  import { DIFFICULTY_LABELS, GAME_MODE_ICONS, GAME_MODE_LABELS, sourceLabel } from "../lib/labels";
  import PlayerList from "./PlayerList.svelte";

  let { game, code }: { game: PublicState; code: string } = $props();

  const url = $derived(`${location.origin}/r/${code}`);
  // Drawn in the browser; the link only contains the room code, never user input.
  const qr = $derived(renderSVG(url, { border: 2 }));
  const host = $derived(game.players.find((p) => p.id === game.hostId));
</script>

<div class="grid flex-1 items-center gap-10 lg:grid-cols-2">
  <section class="flex flex-col items-center gap-6 text-center">
    <h1 class="text-4xl font-black lg:text-5xl">Scannen und mitspielen</h1>
    <div class="w-72 overflow-hidden rounded-3xl bg-white p-3 lg:w-96" role="img" aria-label="QR-Code für {url}">{@html qr}</div>
    <p class="text-xl text-white/60">
      oder <span class="font-semibold text-white">{location.host}</span> mit Code
      <span class="font-mono text-3xl font-bold tracking-[0.2em] text-white">{code}</span>
    </p>
  </section>

  <section class="card flex flex-col gap-6 text-lg">
    <div>
      <p class="label">Mitspieler ({game.players.length})</p>
      {#if game.players.length > 0}
        <PlayerList players={game.players} hostId={game.hostId} meId="" />
      {:else}
        <p class="text-white/50">Noch niemand da. Wer zuerst beitritt, stellt das Spiel ein.</p>
      {/if}
    </div>
    {#if host}
      <div>
        <p class="label">Spiel</p>
        <p class="text-2xl font-bold">{GAME_MODE_ICONS[game.settings.gameMode]} {GAME_MODE_LABELS[game.settings.gameMode].label}</p>
        <p class="mt-1 text-white/60">
          {game.settings.sources.length > 0 ? game.settings.sources.map(sourceLabel).join(", ") : "Noch keine Musik ausgewählt"}
          · {DIFFICULTY_LABELS[game.settings.difficulty].label}
        </p>
      </div>
      <p class={game.message?.kind === "error" ? "text-rose-200" : "text-white/60"}>
        {game.message?.text ?? `${host.name} startet das Spiel am Handy.`}
      </p>
    {/if}
  </section>
</div>
