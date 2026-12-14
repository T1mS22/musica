<script lang="ts">
  import { player } from "../lib/audio";
  import { MAX_NAME_LENGTH, navigate, saveName, session } from "../lib/session.svelte";
  import Logo from "./Logo.svelte";

  let { code }: { code: string } = $props();
  let name = $state(session.name);

  function join(e: SubmitEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    saveName(name);
    session.name = name.trim();
    player.unlock();
    session.joinedCode = code;
  }
</script>

<main class="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-8 px-5 py-10">
  <button class="self-center" onclick={() => navigate("/")} aria-label="Zur Startseite"><Logo /></button>
  <form class="card flex flex-col gap-5" onsubmit={join}>
    <div>
      <p class="label">Raum beitreten</p>
      <p class="font-mono text-3xl font-bold tracking-[0.3em]">{code}</p>
    </div>
    <label class="block">
      <span class="label block">Dein Name</span>
      <!-- svelte-ignore a11y_autofocus -->
      <input class="input text-lg" bind:value={name} maxlength={MAX_NAME_LENGTH} placeholder="Dein Spitzname" autofocus />
    </label>
    <button class="btn-primary py-4 text-lg" type="submit" disabled={!name.trim()}>Los geht's</button>
  </form>
</main>
