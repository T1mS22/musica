<script lang="ts" module>
  /** Rooms for which the last used group was already suggested, so "none" stays chosen. */
  const suggested = new Set<string>();
</script>

<script lang="ts">
  import type { PublicState } from "../../shared/protocol";
  import { MAX_GROUP_NAME } from "../../shared/stats";
  import type { RoomConnection } from "../lib/connection.svelte";
  import { createGroup, groupPath, groups, lastGroup, setLastGroup } from "../lib/groups.svelte";

  let { game, conn, editable }: { game: PublicState; conn: RoomConnection; editable: boolean } = $props();

  let creating = $state(false);
  let name = $state("");
  let busy = $state(false);
  let error = $state("");
  let copied = $state(false);

  const current = $derived(groups.saved.find((g) => g.tag === game.group?.tag));

  // A new room starts with the group the host used last.
  $effect(() => {
    if (!editable || game.group || suggested.has(game.code)) return;
    suggested.add(game.code);
    const last = lastGroup();
    if (last) conn.send({ type: "setGroup", groupId: last });
  });

  function choose(id: string | null) {
    suggested.add(game.code);
    setLastGroup(id);
    conn.send({ type: "setGroup", groupId: id });
  }

  async function create(e: SubmitEvent) {
    e.preventDefault();
    if (!name.trim() || busy) return;
    busy = true;
    error = "";
    try {
      choose(await createGroup(name.trim()));
      creating = false;
      name = "";
    } catch (err) {
      error = err instanceof Error ? err.message : "Das hat nicht geklappt.";
    } finally {
      busy = false;
    }
  }

  async function copyLink() {
    if (!current) return;
    await navigator.clipboard.writeText(location.origin + groupPath(current.id));
    copied = true;
    setTimeout(() => (copied = false), 1800);
  }
</script>

{#if editable || game.group}
  <section class="card">
    <p class="label">Statistik</p>
    {#if editable}
      <div class="flex flex-wrap gap-2">
        <button class="chip" class:chip-active={!game.group} onclick={() => choose(null)}>Nicht speichern</button>
        {#each groups.saved as g (g.id)}
          <button class="chip max-w-full truncate" class:chip-active={g.tag === game.group?.tag} onclick={() => choose(g.id)}>{g.name}</button>
        {/each}
        {#if !creating}
          <button class="chip" onclick={() => (creating = true)}>＋ Neue Gruppe</button>
        {/if}
      </div>
      {#if creating}
        <form class="mt-3 flex flex-col gap-2" onsubmit={create}>
          <!-- svelte-ignore a11y_autofocus -->
          <input class="input" bind:value={name} maxlength={MAX_GROUP_NAME} placeholder="Name der Gruppe" aria-label="Name der Gruppe" autofocus />
          <div class="flex gap-2">
            <button class="btn-primary flex-1 px-3 py-2" type="submit" disabled={!name.trim() || busy}>Anlegen</button>
            <button class="btn-secondary px-3 py-2" type="button" onclick={() => (creating = false)}>Abbrechen</button>
          </div>
          {#if error}<p class="text-sm text-rose-200">{error}</p>{/if}
        </form>
      {/if}
    {/if}
    {#if game.group}
      <p class="mt-3 text-sm text-white/55 first:mt-0">Spiele werden in „{game.group.name}“ gespeichert.</p>
      {#if current}
        <div class="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-pink-200">
          <a class="underline underline-offset-4" href={groupPath(current.id)} target="_blank">Statistik öffnen</a>
          <button class="underline underline-offset-4" onclick={copyLink}>{copied ? "✓ Kopiert" : "Link für Freunde kopieren"}</button>
        </div>
      {/if}
    {:else if editable && !creating}
      <p class="mt-3 text-sm text-white/45">Mit einer Gruppe gibt es Rekorde und einen Spielverlauf.</p>
    {/if}
  </section>
{/if}
