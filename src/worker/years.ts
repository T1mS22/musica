/**
 * Original release years for the timeline mode.
 *
 * Deezer's dates belong to the album a track sits on, often a later compilation or remaster, so
 * they are not used. Years come from MusicBrainz instead: songs of the curated categories are in
 * years.json (built by scripts/build-years.ts), others are looked up live by ISRC, 20 per search.
 * MusicBrainz allows about one request per second, so live lookups are queued.
 */
import type { QuizTrack } from "./questions";
import table from "./years.json";

const YEARS = table as Record<string, number>;
const MB_GAP_MS = 1100;
/** ISRCs per search; a song usually has a few recordings, and a page holds 100. */
const BATCH = 20;
const USER_AGENT = "songquiz/1.0 (timeline mode year lookup)";

/** ISRC → year (0 = MusicBrainz does not know it). Kept per isolate, like the Deezer cache. */
const liveCache = new Map<string, number>();
let queue: Promise<unknown> = Promise.resolve();
let lastRequestAt = 0;

export function songKey(track: Pick<QuizTrack, "artistKey" | "titleKey">): string {
  return `${track.artistKey}|${track.titleKey}`;
}

/**
 * The year from the table or an earlier lookup: a year, 0 if it is known to be missing,
 * or undefined if it was never looked up.
 */
export function knownYear(track: QuizTrack): number | undefined {
  const fromTable = YEARS[songKey(track)];
  if (fromTable !== undefined) return fromTable;
  return track.isrc ? liveCache.get(track.isrc) : undefined;
}

/**
 * Looks up the years of tracks that were never looked up, 20 ISRCs per MusicBrainz search.
 * Tracks it cannot date stay unknown (0). Never throws.
 */
export async function lookupYears(tracks: QuizTrack[], deadline: number): Promise<void> {
  const isrcs = [...new Set(tracks.filter((t) => t.isrc && knownYear(t) === undefined).map((t) => t.isrc))];
  for (let i = 0; i < isrcs.length && Date.now() < deadline; i += BATCH) {
    const batch = isrcs.slice(i, i + BATCH);
    const years = await queued(() => searchYears(batch));
    if (!years) continue;
    for (const isrc of batch) liveCache.set(isrc, years[isrc] ?? 0);
  }
}

/** One request at a time per isolate, at most about one per second. */
function queued<T>(fn: () => Promise<T>): Promise<T | null> {
  const run = queue.then(async () => {
    const wait = lastRequestAt + MB_GAP_MS - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    try {
      return await fn();
    } finally {
      lastRequestAt = Date.now();
    }
  });
  queue = run.catch(() => null);
  return run.catch(() => null);
}

/** Earliest first-release year per ISRC; null if MusicBrainz could not answer. */
async function searchYears(isrcs: string[]): Promise<Record<string, number> | null> {
  const query = isrcs.map((i) => `isrc:${i}`).join(" OR ");
  const url = `https://musicbrainz.org/ws/2/recording?query=${encodeURIComponent(query)}&fmt=json&limit=100`;
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt > 0) await new Promise((r) => setTimeout(r, MB_GAP_MS));
    const res = await fetch(url, { headers: { "User-Agent": USER_AGENT, Accept: "application/json" } });
    if (res.status === 503 || res.status === 429) continue;
    if (!res.ok) return null;
    const body = (await res.json()) as {
      recordings?: { "first-release-date"?: string; isrcs?: string[] }[];
    };
    const found: Record<string, number> = {};
    for (const rec of body.recordings ?? []) {
      const year = earliestYear([rec["first-release-date"]]);
      if (!year) continue;
      for (const isrc of rec.isrcs ?? []) {
        if (isrcs.includes(isrc) && (!found[isrc] || year < found[isrc])) found[isrc] = year;
      }
    }
    return found;
  }
  return null;
}

export function earliestYear(dates: (string | undefined)[]): number {
  const thisYear = new Date().getFullYear();
  const years = dates.map((d) => Number(d?.slice(0, 4))).filter((y) => y >= 1900 && y <= thisYear);
  return years.length ? Math.min(...years) : 0;
}
