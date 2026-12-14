/**
 * Builds src/worker/years.json: the original release year of every song in the curated categories.
 *
 * Deezer often dates a song by the compilation or remaster it sits on ("Billie Jean" → 2009), which
 * would ruin the timeline mode. MusicBrainz knows the first release of each recording, looked up by
 * the ISRC that Deezer returns, 20 ISRCs per search. MusicBrainz allows about one request per
 * second, so this runs offline (a few minutes) instead of during a game.
 *
 * A second pass searches each song by artist and title, because a playlist often holds a remaster,
 * live version or re-recording whose ISRC dates from years later. That pass takes about an hour.
 *
 * Usage: node scripts/build-years.ts
 * Progress is cached in node_modules/.cache, so an interrupted run can be resumed.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { PRESET_GROUPS } from "../src/shared/catalog.ts";
import { displayTitle, normalizeKey } from "../src/shared/text.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(root, "src/worker/years.json");
const CACHE = join(root, "node_modules/.cache/years-isrc.json");
const SONG_CACHE = join(root, "node_modules/.cache/years-song-releases.json");
const MB_GAP_MS = 1100;
/** ISRCs per search; a song usually has a few recordings, and a page holds 100. */
const BATCH = 20;
const USER_AGENT = "songquiz/1.0 (timeline mode year lookup)";

interface DeezerTrack {
  id: number;
  title: string;
  title_short?: string;
  isrc?: string;
  artist: { name: string };
}

/**
 * Well-known songs MusicBrainz still dates wrong: only remasters, re-recordings or mislabeled
 * compilations share their artist and title, or an early demo counts as the first release.
 */
const OVERRIDES: Record<string, number> = {
  "3 doors down|kryptonite": 2000,
  "bobby boris pickett|monster mash": 1962,
  "bonnie tyler|it s a heartache": 1977,
  "david bowie|let s dance": 1983,
  "elton john|hold me closer": 2022,
  "elvis presley|cant help falling in love": 1961,
  "no angels|daylight in your eyes": 2000,
  "ray charles|hit the road jack": 1961,
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function playlistTracks(id: number): Promise<DeezerTrack[]> {
  const tracks: DeezerTrack[] = [];
  let next: string | undefined = `https://api.deezer.com/playlist/${id}/tracks?limit=100&index=0`;
  while (next) {
    const page = (await (await fetch(next)).json()) as { data?: DeezerTrack[]; next?: string };
    tracks.push(...(page.data ?? []));
    next = page.next;
  }
  return tracks;
}

/**
 * Earliest first-release year per ISRC, looked up in one search for a batch of ISRCs.
 * ISRCs MusicBrainz does not know get 0.
 */
async function mbYears(isrcs: string[]): Promise<Record<string, number>> {
  const query = isrcs.map((i) => `isrc:${i}`).join(" OR ");
  const found: Record<string, number> = Object.fromEntries(isrcs.map((i) => [i, 0]));
  for (let offset = 0, total = 1; offset < total; offset += 100) {
    const url = `https://musicbrainz.org/ws/2/recording?query=${encodeURIComponent(query)}&fmt=json&limit=100&offset=${offset}`;
    const body = await fetchWithRetry(url);
    total = body.count ?? 0;
    for (const rec of body.recordings ?? []) {
      const year = Number(rec["first-release-date"]?.slice(0, 4));
      if (!(year >= 1900 && year <= new Date().getFullYear())) continue;
      for (const isrc of rec.isrcs ?? []) {
        if (isrc in found && (found[isrc] === 0 || year < found[isrc])) found[isrc] = year;
      }
    }
  }
  return found;
}

/**
 * Years of the official releases (sorted, at most 5) of recordings by this artist with exactly this
 * title. Bootlegs and undated releases are left out: they caused most wrong early years.
 */
async function songReleaseYears(artistKey: string, titleKey: string): Promise<number[]> {
  const query = `recording:"${titleKey}" AND artist:"${artistKey}"`;
  const body = await fetchWithRetry(
    `https://musicbrainz.org/ws/2/recording?query=${encodeURIComponent(query)}&fmt=json&limit=100`,
  );
  const years: number[] = [];
  for (const rec of body.recordings ?? []) {
    if (normalizeKey(displayTitle(rec.title ?? "")) !== titleKey) continue;
    const credits = (rec["artist-credit"] ?? []).map((c) => normalizeKey(c.name ?? c.artist?.name ?? ""));
    if (!credits.includes(artistKey) && normalizeKey(credits.join(" ")) !== artistKey) continue;
    for (const release of rec.releases ?? []) {
      const year = Number(release.date?.slice(0, 4));
      if (release.status === "Official" && year >= 1900 && year <= new Date().getFullYear()) years.push(year);
    }
  }
  return years.sort((a, b) => a - b).slice(0, 5);
}

interface SearchResult {
  count?: number;
  recordings?: {
    title?: string;
    "first-release-date"?: string;
    isrcs?: string[];
    "artist-credit"?: { name?: string; artist?: { name?: string } }[];
    releases?: { date?: string; status?: string }[];
  }[];
}

async function fetchWithRetry(url: string): Promise<SearchResult> {
  for (let attempt = 0; attempt < 10; attempt++) {
    await sleep(MB_GAP_MS);
    const res = await fetch(url, { headers: { "User-Agent": USER_AGENT, Accept: "application/json" } });
    if (res.status === 503 || res.status === 429) continue;
    if (!res.ok) throw new Error(`MusicBrainz HTTP ${res.status}`);
    return (await res.json()) as SearchResult;
  }
  throw new Error("MusicBrainz is busy");
}

const cache: Record<string, number> = (() => {
  try {
    return JSON.parse(readFileSync(CACHE, "utf8"));
  } catch {
    return {};
  }
})();
const saveCache = () => {
  mkdirSync(dirname(CACHE), { recursive: true });
  writeFileSync(CACHE, JSON.stringify(cache));
};

const playlistIds = [...new Set(PRESET_GROUPS.flatMap((g) => g.presets.flatMap((p) => p.playlists)))];
const tracks: DeezerTrack[] = [];
for (const id of playlistIds) tracks.push(...(await playlistTracks(id)));
const isrcs = [...new Set(tracks.map((t) => t.isrc).filter((i): i is string => !!i))];
const todo = isrcs.filter((i) => !(i in cache));
console.log(`${tracks.length} tracks, ${isrcs.length} ISRCs, ${todo.length} still to look up`);

for (let i = 0; i < todo.length; i += BATCH) {
  const batch = todo.slice(i, i + BATCH);
  try {
    Object.assign(cache, await mbYears(batch));
  } catch (err) {
    console.warn(batch[0], (err as Error).message);
  }
  saveCache();
  console.log(`${Math.min(i + BATCH, todo.length)}/${todo.length}`);
}
saveCache();

// Second pass: a playlist may hold a remaster, live version or re-recording whose ISRC dates from
// years later ("California Love" → 1998). Other recordings with the same artist and title show
// when the song first came out.
const songCache: Record<string, number[]> = (() => {
  try {
    return JSON.parse(readFileSync(SONG_CACHE, "utf8"));
  } catch {
    return {};
  }
})();
const songs = new Map<string, { artistKey: string; titleKey: string }>();
for (const t of tracks) {
  const artistKey = normalizeKey(t.artist.name);
  const titleKey = normalizeKey(displayTitle(t.title_short || t.title));
  if (artistKey && titleKey) songs.set(`${artistKey}|${titleKey}`, { artistKey, titleKey });
}
const songTodo = [...songs].filter(([key]) => !(key in songCache));
console.log(`${songs.size} songs, ${songTodo.length} still to look up by title`);
for (const [n, [key, song]] of songTodo.entries()) {
  try {
    songCache[key] = await songReleaseYears(song.artistKey, song.titleKey);
  } catch (err) {
    console.warn(key, (err as Error).message);
  }
  if (n % 50 === 0 || n === songTodo.length - 1) {
    writeFileSync(SONG_CACHE, JSON.stringify(songCache));
    console.log(`${n + 1}/${songTodo.length}`);
  }
}

// Keyed by artist and title, so other versions of the same song (e.g. in a user's playlist) match too.
// 0 marks songs MusicBrainz does not know, so the game does not look them up again.
const years: Record<string, number> = {};
const earliest = (...ys: (number | undefined)[]) => {
  const valid = ys.filter((y): y is number => !!y && y > 0);
  return valid.length ? Math.min(...valid) : 0;
};
for (const t of tracks) {
  const key = `${normalizeKey(t.artist.name)}|${normalizeKey(displayTitle(t.title_short || t.title))}`;
  const isrcYear = t.isrc ? cache[t.isrc] : undefined;
  const releases = songCache[key];
  if (isrcYear === undefined && releases === undefined) continue;
  // The ISRC year is reliable unless the playlist holds a later version, so it only moves earlier
  // when two official releases agree: a single one is often a mislabeled compilation ("Cold Heart"
  // → 2017). Without an ISRC year, the earliest official release is the best guess.
  const titleYear = isrcYear ? releases?.[1] : releases?.[0];
  years[key] = earliest(years[key], isrcYear, titleYear);
}
for (const [key, year] of Object.entries(OVERRIDES)) if (key in years) years[key] = year;
const sorted = Object.fromEntries(Object.entries(years).sort(([a], [b]) => a.localeCompare(b)));
writeFileSync(OUT, JSON.stringify(sorted, null, 0).replace(/,"/g, ',\n"') + "\n");
const known = Object.values(years).filter((y) => y > 0).length;
console.log(`Wrote ${Object.keys(years).length} songs (${known} with a year) to ${OUT}`);
