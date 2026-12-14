/**
 * Minimal client for the public Deezer API (no key needed).
 * Responses are cached in memory per isolate; Deezer allows about 50 requests per 5 seconds.
 */
import { isDeezerShortLink, parsePlaylistId } from "../shared/text";

const API = "https://api.deezer.com";
const DEFAULT_TTL_MS = 10 * 60 * 1000;
const QUOTA_ERROR_CODE = 4;

export interface DeezerArtist {
  id: number;
  name: string;
  picture_medium?: string;
}

export interface DeezerTrack {
  id: number;
  title: string;
  title_short: string;
  rank: number;
  preview: string;
  /** Identifies the recording; used to look up the original release year. */
  isrc?: string;
  link: string;
  artist: DeezerArtist;
  album: { id: number; title: string; cover_medium?: string; cover_big?: string };
}

export interface DeezerTrackDetails extends DeezerTrack {
  contributors?: DeezerArtist[];
}

export interface DeezerPlaylist {
  id: number;
  title: string;
  nb_tracks: number;
  picture_medium: string;
  user?: { name: string };
  creator?: { name: string };
}

interface DeezerList<T> {
  data: T[];
  total?: number;
  next?: string;
}

export class DeezerError extends Error {}

const cache = new Map<string, { expires: number; value: unknown }>();

export async function deezerGet<T>(path: string, ttlMs = DEFAULT_TTL_MS): Promise<T> {
  const url = path.startsWith("http") ? path : `${API}${path}`;
  const hit = cache.get(url);
  if (hit && hit.expires > Date.now()) return hit.value as T;

  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, { headers: { Accept: "application/json" } });
    if (!res.ok) throw new DeezerError(`Deezer antwortet mit HTTP ${res.status}`);
    const body = (await res.json()) as T & { error?: { code?: number; message?: string } };
    if (body.error) {
      if (body.error.code === QUOTA_ERROR_CODE && attempt < 3) {
        await sleep(1000 * (attempt + 1));
        continue;
      }
      throw new DeezerError(body.error.message ?? "Unbekannter Deezer-Fehler");
    }
    if (cache.size > 500) cache.clear();
    cache.set(url, { expires: Date.now() + ttlMs, value: body });
    return body;
  }
}

export interface Genre {
  id: number;
  name: string;
}

/** Hidden genres: audio books and kids content don't make good quiz material. */
const HIDDEN_GENRES = new Set([457, 95]);

export async function getGenres(): Promise<Genre[]> {
  const list = await deezerGet<DeezerList<Genre>>("/editorial", 24 * 60 * 60 * 1000);
  return list.data
    .filter((g) => !HIDDEN_GENRES.has(g.id))
    .map((g) => ({ id: g.id, name: g.id === 0 ? "Aktuelle Charts" : g.name }));
}

export async function getChartTracks(genreId: number): Promise<DeezerTrack[]> {
  const list = await deezerGet<DeezerList<DeezerTrack>>(`/chart/${genreId}/tracks?limit=100`);
  return list.data;
}

export async function getArtistTop(artistId: number, limit = 15): Promise<DeezerTrack[]> {
  const list = await deezerGet<DeezerList<DeezerTrack>>(`/artist/${artistId}/top?limit=${limit}`);
  return list.data;
}

export async function getTrack(trackId: number): Promise<DeezerTrackDetails> {
  return deezerGet<DeezerTrackDetails>(`/track/${trackId}`);
}

export async function getRelatedArtists(artistId: number): Promise<DeezerArtist[]> {
  const list = await deezerGet<DeezerList<DeezerArtist>>(`/artist/${artistId}/related?limit=20`);
  return list.data;
}

export async function getPlaylist(playlistId: number): Promise<DeezerPlaylist> {
  return deezerGet<DeezerPlaylist>(`/playlist/${playlistId}`);
}

export async function getPlaylistTracks(playlistId: number, max = 500): Promise<DeezerTrack[]> {
  const tracks: DeezerTrack[] = [];
  let next: string | undefined = `/playlist/${playlistId}/tracks?limit=100&index=0`;
  while (next && tracks.length < max) {
    const page: DeezerList<DeezerTrack> = await deezerGet<DeezerList<DeezerTrack>>(next);
    tracks.push(...page.data);
    next = page.next;
  }
  return tracks;
}

export async function searchPlaylists(query: string): Promise<DeezerPlaylist[]> {
  const list = await deezerGet<DeezerList<DeezerPlaylist>>(`/search/playlist?q=${encodeURIComponent(query)}&limit=20`);
  return list.data;
}

/** Resolves a playlist link, short link or id to the playlist's metadata. */
export async function resolvePlaylist(input: string): Promise<DeezerPlaylist> {
  let id = parsePlaylistId(input);
  if (id === null && isDeezerShortLink(input)) {
    const res = await fetch(input.trim(), { redirect: "follow" });
    id = parsePlaylistId(res.url) ?? parsePlaylistId((await res.text()).slice(0, 50_000));
  }
  if (id === null) throw new DeezerError("Das sieht nicht nach einem Deezer-Playlist-Link aus.");
  const playlist = await getPlaylist(id);
  if (!playlist.nb_tracks) throw new DeezerError("Die Playlist ist leer oder nicht öffentlich.");
  return playlist;
}

/** Runs fn over items with at most `limit` requests in flight. Failed items are skipped. */
export async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = [];
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const item = items[next++];
      try {
        results.push(await fn(item));
      } catch {
        // A single failing artist or page should not break the whole game.
      }
    }
  });
  await Promise.all(workers);
  return results;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
