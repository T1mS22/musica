<script lang="ts">
  import { onMount } from "svelte";
  import type { Source } from "../../shared/protocol";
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

  let { source, editable, onchange }: { source: Source; editable: boolean; onchange: (s: Source) => void } = $props();

  let tab = $state<"genre" | "playlist">("genre");
  let genres = $state<Genre[]>([]);
  let query = $state("");
  let results = $state<PlaylistSummary[]>([]);
  let searching = $state(false);
  let link = $state("");
  let linkError = $state("");
  let resolving = $state(false);
  let searchTimer: ReturnType<typeof setTimeout> | undefined;

  onMount(async () => {
    tab = source.kind;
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
      choosePlaylist(p);
      link = "";
    } catch (err) {
      linkError = err instanceof Error ? err.message : "Playlist nicht gefunden";
    } finally {
      resolving = false;
    }
  }

  function choosePlaylist(p: PlaylistSummary) {
    onchange({ kind: "playlist", playlistId: p.id, name: `${p.title} (${p.tracks} Songs)` });
  }
</script>

<div>
  <p class="label">Musik</p>
  <div class="mb-4 flex items-center gap-3 rounded-2xl border border-pink-400/30 bg-pink-500/10 px-4 py-3">
    <span class="text-2xl" aria-hidden="true">{source.kind === "playlist" ? "📃" : "🎧"}</span>
    <span class="font-semibold">{sourceLabel(source)}</span>
  </div>

  {#if editable}
    <div class="mb-4 inline-flex rounded-2xl bg-black/25 p-1">
      <button class="rounded-xl px-4 py-2 text-sm font-medium transition {tab === 'genre' ? 'bg-white/15' : 'text-white/60'}" onclick={() => (tab = "genre")}>
        Genres &amp; Charts
      </button>
      <button class="rounded-xl px-4 py-2 text-sm font-medium transition {tab === 'playlist' ? 'bg-white/15' : 'text-white/60'}" onclick={() => (tab = "playlist")}>
        Playlist
      </button>
    </div>

    {#if tab === "genre"}
      <div class="flex flex-wrap gap-2">
        {#each genres as g (g.id)}
          <button
            class="chip"
            class:chip-active={source.kind === "genre" && source.genreId === g.id}
            onclick={() => onchange({ kind: "genre", genreId: g.id, name: g.name })}
          >
            {g.name}
          </button>
        {/each}
      </div>
    {:else}
      <div class="flex flex-col gap-4">
        <form class="flex gap-2" onsubmit={useLink}>
          <input class="input" bind:value={link} placeholder="Deezer-Playlist-Link einfügen" aria-label="Deezer-Playlist-Link" />
          <button class="btn-secondary shrink-0" type="submit" disabled={!link.trim() || resolving}>
            {resolving ? "…" : "Übernehmen"}
          </button>
        </form>
        {#if linkError}<p class="-mt-2 text-sm text-rose-300">{linkError}</p>{/if}

        <input class="input" bind:value={query} oninput={onSearchInput} placeholder="…oder Playlists suchen, z. B. „90er Hits“" aria-label="Playlists suchen" />
        {#if searching}
          <p class="text-sm text-white/50">Suche …</p>
        {:else if results.length > 0}
          <ul class="grid max-h-80 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
            {#each results as p (p.id)}
              <li>
                <button
                  class="flex w-full items-center gap-3 rounded-2xl border p-2 text-left transition hover:bg-white/10 {source.kind === 'playlist' &&
                  source.playlistId === p.id
                    ? 'border-pink-400/70 bg-pink-500/15'
                    : 'border-white/10 bg-white/5'}"
                  onclick={() => choosePlaylist(p)}
                >
                  <img src={p.picture} alt="" class="h-12 w-12 shrink-0 rounded-xl object-cover" loading="lazy" />
                  <span class="min-w-0">
                    <span class="block truncate font-medium">{p.title}</span>
                    <span class="block truncate text-xs text-white/50">{p.tracks} Songs{p.owner ? ` · ${p.owner}` : ""}</span>
                  </span>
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
