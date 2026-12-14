/**
 * Pure quiz logic: picking tracks by difficulty, choosing question kinds and building
 * plausible wrong answers. No I/O here, so it can be unit tested.
 */
import type { Difficulty, QuestionKind, QuestionMode } from "../shared/protocol";
import { PREVIEW_SECONDS } from "../shared/protocol";
import { displayTitle, normalizeKey, searchableText } from "../shared/text";
import type { DeezerTrack } from "./deezer";

export type Rng = () => number;

export interface QuizTrack {
  id: number;
  title: string;
  /** Original Deezer title including "(feat. X)", used to avoid featured artists as wrong answers. */
  fullTitle: string;
  titleKey: string;
  artistId: number;
  artist: string;
  artistKey: string;
  album: string;
  cover: string;
  link: string;
  rank: number;
  preview: string;
  isrc: string;
}

export interface Question {
  kind: QuestionKind;
  /** Empty when answers are typed. */
  options: string[];
  /** -1 when answers are typed. */
  correctIndex: number;
  /** Typed answers that count as correct: the title, or the artist plus everyone credited on the track. */
  accepted: string[];
  offsetSec: number;
}

export const OPTION_COUNT = 4;
export const MAX_TRACKS_PER_ARTIST = 2;

export function toQuizTrack(t: DeezerTrack): QuizTrack | null {
  if (!t?.preview || !t.artist?.name || !t.title) return null;
  const title = displayTitle(t.title_short || t.title);
  return {
    id: t.id,
    title,
    fullTitle: t.title,
    titleKey: normalizeKey(title),
    artistId: t.artist.id,
    artist: t.artist.name,
    artistKey: normalizeKey(t.artist.name),
    album: t.album?.title ?? "",
    cover: t.album?.cover_big ?? t.album?.cover_medium ?? "",
    link: t.link,
    rank: t.rank ?? 0,
    preview: t.preview,
    isrc: t.isrc ?? "",
  };
}

/** Converts Deezer tracks and drops duplicates (same id, or same artist + title such as remasters). */
export function buildPool(tracks: DeezerTrack[]): QuizTrack[] {
  const byKey = new Map<string, QuizTrack>();
  const seenIds = new Set<number>();
  for (const raw of tracks) {
    const track = toQuizTrack(raw);
    if (!track || seenIds.has(track.id) || !track.titleKey || !track.artistKey) continue;
    seenIds.add(track.id);
    const key = `${track.artistKey}|${track.titleKey}`;
    const existing = byKey.get(key);
    if (!existing || existing.rank < track.rank) byKey.set(key, track);
  }
  return [...byKey.values()];
}

/** Narrows the pool to a popularity band; falls back to the whole pool if the band is too small. */
export function filterByDifficulty(pool: QuizTrack[], difficulty: Difficulty, needed: number): QuizTrack[] {
  const sorted = [...pool].sort((a, b) => b.rank - a.rank);
  const n = sorted.length;
  const [from, to] =
    difficulty === "easy" ? [0, 0.4] : difficulty === "medium" ? [0.2, 0.8] : [0.5, 1];
  const band = sorted.slice(Math.floor(n * from), Math.ceil(n * to));
  return band.length >= Math.ceil(needed * 1.5) ? band : sorted;
}

/**
 * Picks `count` tracks from several groups (one per selected source), taking turns so every group
 * gets about the same share. A song never appears twice, and each artist at most
 * MAX_TRACKS_PER_ARTIST times unless there is no other way to fill the game.
 * Returns the picked tracks in random order, each with the index of its group.
 */
export function pickTracksMixed(
  groups: QuizTrack[][],
  count: number,
  rng: Rng,
): { track: QuizTrack; group: number }[] {
  const queues = groups.map((g) => shuffle(g, rng));
  const order = shuffle(
    groups.map((_, i) => i),
    rng,
  );
  const picked: { track: QuizTrack; group: number }[] = [];
  const songKeys = new Set<string>();
  const perArtist = new Map<string, number>();

  const take = (strict: boolean) => {
    let progress = true;
    while (picked.length < count && progress) {
      progress = false;
      for (const group of order) {
        if (picked.length >= count) break;
        const queue = queues[group];
        const index = queue.findIndex((t) => {
          if (songKeys.has(`${t.artistKey}|${t.titleKey}`)) return false;
          return !strict || (perArtist.get(t.artistKey) ?? 0) < MAX_TRACKS_PER_ARTIST;
        });
        if (index < 0) continue;
        const [track] = queue.splice(index, 1);
        songKeys.add(`${track.artistKey}|${track.titleKey}`);
        perArtist.set(track.artistKey, (perArtist.get(track.artistKey) ?? 0) + 1);
        picked.push({ track, group });
        progress = true;
      }
    }
  };
  take(true);
  take(false);
  return shuffle(picked, rng);
}

/** Question kinds per round; "mixed" is random but never more than 3 of the same kind in a row. */
export function pickKinds(count: number, mode: QuestionMode, rng: Rng): QuestionKind[] {
  if (mode !== "mixed") return Array.from({ length: count }, () => mode);
  const kinds: QuestionKind[] = [];
  for (let i = 0; i < count; i++) {
    const lastThree = kinds.slice(-3);
    if (lastThree.length === 3 && lastThree.every((k) => k === lastThree[0])) {
      kinds.push(lastThree[0] === "artist" ? "title" : "artist");
    } else {
      kinds.push(rng() < 0.5 ? "artist" : "title");
    }
  }
  return kinds;
}

export function pickOffset(difficulty: Difficulty, clipSeconds: number, rng: Rng): number {
  const room = Math.max(0, PREVIEW_SECONDS - clipSeconds);
  if (difficulty === "easy" || room === 0) return 0;
  return Math.round(rng() * room * 10) / 10;
}

export interface OptionInput {
  kind: QuestionKind;
  track: QuizTrack;
  pool: QuizTrack[];
  difficulty: Difficulty;
  /** Hard mode extras: related artist names (artist questions) or other songs by the same artist (title questions). */
  similar: string[];
  /** Labels that must not appear as wrong answers, e.g. featured artists of the track. */
  exclude?: string[];
  rng: Rng;
}

/** Builds 4 shuffled options (1 correct, 3 wrong) for a question. */
export function buildOptions({ kind, track, pool, difficulty, similar, exclude = [], rng }: OptionInput): {
  options: string[];
  correctIndex: number;
} {
  const correct = kind === "artist" ? track.artist : track.title;
  const usedKeys = new Set([normalizeKey(correct), ...exclude.map(normalizeKey)]);
  const fullTitle = searchableText(track.fullTitle);

  const isUsable = (label: string) => {
    const key = normalizeKey(label);
    if (!key || usedKeys.has(key)) return false;
    // A featured artist named in the title would be a second "correct" answer.
    if (kind === "artist" && fullTitle.includes(searchableText(label))) return false;
    return true;
  };

  const poolLabels = (sortByRank: boolean) => {
    const others = pool.filter((t) =>
      kind === "artist" ? t.artistKey !== track.artistKey : t.titleKey !== track.titleKey,
    );
    const ordered = sortByRank
      ? others.sort((a, b) => Math.abs(a.rank - track.rank) - Math.abs(b.rank - track.rank)).slice(0, 12)
      : others;
    return shuffle(ordered, rng).map((t) => (kind === "artist" ? t.artist : t.title));
  };

  const candidates: string[] = [];
  if (difficulty === "hard") candidates.push(...shuffle(similar.slice(0, 10), rng));
  candidates.push(...poolLabels(difficulty !== "easy"));
  candidates.push(...poolLabels(false));

  const wrong: string[] = [];
  for (const label of candidates) {
    if (wrong.length >= OPTION_COUNT - 1) break;
    if (!isUsable(label)) continue;
    usedKeys.add(normalizeKey(label));
    wrong.push(label);
  }
  if (wrong.length === 0) throw new Error("Zu wenige verschiedene Songs für Antwortmöglichkeiten.");

  const options = shuffle([correct, ...wrong], rng);
  return { options, correctIndex: options.indexOf(correct) };
}

export function shuffle<T>(items: readonly T[], rng: Rng): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}
