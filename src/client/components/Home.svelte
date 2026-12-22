<script lang="ts">
  import { player } from "../lib/audio";
  import { MAX_NAME_LENGTH, navigate, newRoomCode, normalizeCode, saveName, session } from "../lib/session.svelte";
  import { groups } from "../lib/groups.svelte";
  import Logo from "./Logo.svelte";

  let name = $state(session.name);
  let code = $state("");
  const nameOk = $derived(name.trim().length > 0);
  const codeOk = $derived(normalizeCode(code).length >= 4);

  function enter(roomCode: string) {
    if (!nameOk) return;
    saveName(name);
    session.name = name.trim();
    player.unlock();
    session.joinedCode = roomCode;
    navigate(`/r/${roomCode}`);
  }
</script>

<main class="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-8 px-5 py-10">
  <div class="flex flex-col items-center gap-3 text-center">
    <Logo />
    <p class="text-lg text-white/60">Song läuft, Antwort rein – wer ist schneller?</p>
  </div>

  <div class="card flex flex-col gap-5">
    <label class="block">
      <span class="label block">Dein Name</span>
      <input class="input text-lg" bind:value={name} maxlength={MAX_NAME_LENGTH} placeholder="Dein Spitzname" autocomplete="nickname" />
    </label>

    <button class="btn-primary py-4 text-lg" disabled={!nameOk} onclick={() => enter(newRoomCode())}>
      Neuen Raum erstellen
    </button>

    <div class="flex items-center gap-3 text-xs tracking-widest text-white/35 uppercase">
      <span class="h-px flex-1 bg-white/10"></span>oder<span class="h-px flex-1 bg-white/10"></span>
    </div>

    <form
      class="flex gap-2"
      onsubmit={(e) => {
        e.preventDefault();
        if (codeOk) enter(normalizeCode(code));
      }}
    >
      <input
        class="input font-mono text-lg tracking-[0.3em] uppercase"
        bind:value={code}
        maxlength={8}
        placeholder="CODE"
        aria-label="Raumcode"
      />
      <button class="btn-secondary shrink-0" type="submit" disabled={!nameOk || !codeOk}>Beitreten</button>
    </form>
  </div>

  <div class="flex flex-wrap justify-center gap-x-6 gap-y-2 text-sm text-white/60">
    <button class="underline-offset-4 hover:text-white hover:underline" onclick={() => navigate("/tv")}>📺 TV-Modus</button>
    {#if groups.saved.length > 0}
      <button class="underline-offset-4 hover:text-white hover:underline" onclick={() => navigate("/stats")}>📊 Statistik und Spielverlauf</button>
    {/if}
  </div>

  <p class="text-center text-xs text-white/30">Musik-Vorschauen von Deezer</p>
</main>
