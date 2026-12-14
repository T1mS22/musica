<script lang="ts">
  import { onMount } from "svelte";
  import { PRESET_GROUPS } from "../../shared/catalog";
  import { MAX_SOURCES, sourceKey, type Source } from "../../shared/protocol";
  import { sourceLabel } from "../lib/labels";

  interface Genre {
    id: number;
    name: string;
  }
  interface PlaylistSummary {
    id: number;
    title: string;
    tracks: number;
    picture: string;
    owner: string;
  }

  let { sources, editable, onchange }: { sources: Source[]; editable: boolean; onchange: (sources: Source[]) => void } =
    $props();

  let tab = $state<"preset" | "genre" | "playlist">("preset");
  let genres = $state<Genre[]>([]);
  let query = $state("");
  let results = $state<PlaylistSummary[]>([]);
  let searching = $state(false);
  let link = $state("");
  let linkError = $state("");
  let resolving = $state(false);
  let searchTimer: ReturnType<typeof setTimeout> | undefined;

  const selectedKeys = $derived(new Set(sources.map(sourceKey)));
  const full = $derived(sources.length >= MAX_SOURCES);

  onMount(async () => {
    try {
      genres = await getJson<Genre[]>("/api/genres");
    } catch {
      genres = [{ id: 0, name: "Aktuelle Charts" }];
    }
  });

  async function getJson<T>(url: string): Promise<T> {
    const res = await fetch(url);
    const body = await res.json();
    if (!res.ok) throw new Error(body?.error ?? "Fehler beim Laden");
    return body as T;
  }

  function isSelected(source: Source) {
    return selectedKeys.has(sourceKey(source));
  }

  /** Adds the source, or removes it if it is already selected. */
  function toggle(source: Source) {
    const key = sourceKey(source);
    if (selectedKeys.has(key)) onchange(sources.filter((s) => sourceKey(s) !== key));
    else if (!full) onchange([...sources, source]);
  }

  function remove(source: Source) {
    onchange(sources.filter((s) => sourceKey(s) !== sourceKey(source)));
  }

  function onSearchInput() {
    clearTimeout(searchTimer);
    const q = query.trim();
    if (q.length < 2) {
      results = [];
      return;
    }
    searchTimer = setTimeout(async () => {
      searching = true;
      try {
        results = await getJson<PlaylistSummary[]>(`/api/playlists/search?q=${encodeURIComponent(q)}`);
      } catch {
        results = [];
      } finally {
        searching = false;
      }
    }, 350);
  }

  async function useLink(e: SubmitEvent) {
    e.preventDefault();
    linkError = "";
    resolving = true;
    try {
      const p = await getJson<PlaylistSummary>(`/api/playlists/resolve?input=${encodeURIComponent(link)}`);
      const source = playlistSource(p);
      if (!isSelected(source)) toggle(source);
      link = "";
    } catch (err) {
      linkError = err instanceof Error ? err.message : "Playlist nicht gefunden";
    } finally {
      resolving = false;
    }
  }

  function playlistSource(p: PlaylistSummary): Source {
    return { kind: "playlist", playlistId: p.id, name: `${p.title} (${p.tracks} Songs)` };
  }

  const tabs = [
    { id: "preset", label: "Kategorien" },
    { id: "genre", label: "Genres" },
    { id: "playlist", label: "Playlist" },
  ] as const;
</script>

<div>
  <div class="flex items-baseline justify-between gap-3">
    <p class="label">Musik</p>
    <div class="mb-2 flex items-baseline gap-3 text-xs">
      {#if sources.length > 1}
        <span class="text-white/45">{sources.length} Quellen, gleichmäßig gemischt</span>
      {/if}
      {#if editable && sources.length > 0}
        <button class="font-medium text-pink-300 transition hover:text-pink-200" onclick={() => onchange([])}>Alle entfernen</button>
      {/if}
    </div>
  </div>

  <!-- Room for two rows while editing, so the chips below don't jump when the selection wraps. -->
  <div
    class="mb-4 flex flex-wrap content-start items-center gap-2 rounded-2xl border border-pink-400/30 bg-pink-500/10 p-2 {editable
      ? 'min-h-[5.75rem]'
      : 'min-h-[3.25rem]'}"
  >
    {#each sources as s (sourceKey(s))}
      <span class="inline-flex items-center gap-1.5 rounded-xl bg-pink-500/25 py-1.5 pr-1.5 pl-3 text-sm font-semibold">
        {#if s.kind === "playlist"}<span aria-hidden="true">📃</span>{/if}
        <span class="max-w-[16rem] truncate">{sourceLabel(s)}</span>
        {#if editable}
          <button
            class="grid h-6 w-6 place-items-center rounded-lg text-white/60 transition hover:bg-white/15 hover:text-white"
            aria-label="{sourceLabel(s)} entfernen"
            onclick={() => remove(s)}
          >
            ✕
          </button>
        {:else}
          <span class="w-1.5"></span>
        {/if}
      </span>
    {:else}
      <span class="px-2 text-sm text-white/55">
        {editable ? "Wähle unten eine oder mehrere Quellen aus." : "Noch keine Musik ausgewählt."}
      </span>
    {/each}
  </div>

  {#if editable}
    <div class="mb-4 inline-flex rounded-2xl bg-black/25 p-1">
      {#each tabs as t (t.id)}
        <button class="rounded-xl px-4 py-2 text-sm font-medium transition {tab === t.id ? 'bg-white/15' : 'text-white/60'}" onclick={() => (tab = t.id)}>
          {t.label}
        </button>
      {/each}
    </div>
    {#if full}
      <p class="-mt-2 mb-3 text-sm text-amber-200/80">Maximal {MAX_SOURCES} Quellen. Entferne eine, um eine andere hinzuzufügen.</p>
    {/if}

    {#if tab === "preset"}
      <div class="flex flex-col gap-4">
        {#each PRESET_GROUPS as group (group.title)}
          <div>
            <p class="mb-2 text-sm font-semibold text-white/60">{group.title}</p>
            <div class="flex flex-wrap gap-2">
              {#each group.presets as p (p.id)}
                {@const source: Source = { kind: "preset", presetId: p.id, name: p.name }}
                {@const active = isSelected(source)}
                <button class="chip" class:chip-active={active} class:opacity-40={full && !active} aria-pressed={active} onclick={() => toggle(source)}>
                  {p.name}
                </button>
              {/each}
            </div>
          </div>
        {/each}
      </div>
    {:else if tab === "genre"}
      <p class="mb-3 text-sm text-white/45">Aktuelle Deezer-Charts des Genres plus weitere Songs ihrer Interpreten.</p>
      <div class="flex flex-wrap gap-2">
        {#each genres as g (g.id)}
          {@const source: Source = { kind: "genre", genreId: g.id, name: g.name }}
          {@const active = isSelected(source)}
          <button class="chip" class:chip-active={active} class:opacity-40={full && !active} aria-pressed={active} onclick={() => toggle(source)}>
            {g.name}
          </button>
        {/each}
      </div>
    {:else}
      <div class="flex flex-col gap-4">
        <form class="flex gap-2" onsubmit={useLink}>
          <input class="input" bind:value={link} placeholder="Deezer-Playlist-Link einfügen" aria-label="Deezer-Playlist-Link" />
          <button class="btn-secondary shrink-0" type="submit" disabled={!link.trim() || resolving || full}>
            {resolving ? "…" : "Hinzufügen"}
          </button>
        </form>
        {#if linkError}<p class="-mt-2 text-sm text-rose-300">{linkError}</p>{/if}

        <input class="input" bind:value={query} oninput={onSearchInput} placeholder="…oder Playlists suchen, z. B. „Disney“" aria-label="Playlists suchen" />
        {#if searching}
          <p class="text-sm text-white/50">Suche …</p>
        {:else if results.length > 0}
          <ul class="grid max-h-80 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
            {#each results as p (p.id)}
              {@const active = isSelected(playlistSource(p))}
              <li>
                <button
                  class="flex w-full items-center gap-3 rounded-2xl border p-2 text-left transition hover:bg-white/10 {active
                    ? 'border-pink-400/70 bg-pink-500/15'
                    : 'border-white/10 bg-white/5'} {full && !active ? 'opacity-40' : ''}"
                  aria-pressed={active}
                  onclick={() => toggle(playlistSource(p))}
                >
                  <img src={p.picture} alt="" class="h-12 w-12 shrink-0 rounded-xl object-cover" loading="lazy" />
                  <span class="min-w-0 flex-1">
                    <span class="block truncate font-medium">{p.title}</span>
                    <span class="block truncate text-xs text-white/50">{p.tracks} Songs{p.owner ? ` · ${p.owner}` : ""}</span>
                  </span>
                  {#if active}<span class="pr-2 text-pink-300" aria-hidden="true">✓</span>{/if}
                </button>
              </li>
            {/each}
          </ul>
        {:else if query.trim().length >= 2}
          <p class="text-sm text-white/50">Keine Playlists gefunden.</p>
        {/if}
      </div>
    {/if}
  {/if}
</div>
