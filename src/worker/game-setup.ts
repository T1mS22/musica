/**
 * Loads tracks from Deezer for the selected sources and prepares all questions of a game.
 */
import { findPreset } from "../shared/catalog";
import type { Settings, Source } from "../shared/protocol";
import type { TimelineCard } from "../shared/timeline";
import { displayTitle, isChristmasSong } from "../shared/text";
import { getArtistTop, getChartTracks, getPlaylistTracks, getRelatedArtists, getTrack, mapLimit, type DeezerTrack } from "./deezer";
import {
  buildOptions,
  buildPool,
  filterByDifficulty,
  pickKinds,
  pickOffset,
  pickTracksMixed,
  shuffle,
  type Question,
  type QuizTrack,
  type Rng,
} from "./questions";
import { knownYear, lookupYears, songKey } from "./years";

/** For genres the chart alone is all hits; top songs of chart artists add less known tracks. */
const GENRE_EXTRA_ARTISTS = 15;
const MIN_GENRE_EXTRA_ARTISTS = 5;
const MIN_POOL_SIZE = 8;
/** Below this many songs a source's own pool gives too few plausible wrong answers. */
const MIN_OPTION_POOL = 12;

export interface PreparedRound {
  track: QuizTrack;
  question: Question;
  /** Name of the selected source the song came from. */
  source: string;
  /** The original release year; in the quiz only if it is known. */
  year: number | null;
  /** Timeline mode: typed answers that count for the bonus point. */
  guess?: { artists: string[]; titles: string[] };
}

/** Timeline mode: at most this many rounds per card needed to win, in case nobody gets there. */
const TIMELINE_ROUNDS_PER_GOAL_CARD = 3;
const MAX_TIMELINE_ROUNDS = 36;
const MIN_TIMELINE_ROUNDS = 5;
/** Start cards for players who join during the game. */
const SPARE_START_CARDS = 4;
/** How long and for how many songs the setup may look up years that are not in the table. */
const LIVE_YEAR_BUDGET_MS = 20_000;
const MAX_LIVE_LOOKUPS = 200;

export class SetupError extends Error {}

interface LoadedSource {
  source: Source;
  tracks: QuizTrack[];
}

/** Loads every selected source; sources that fail or are empty are skipped as long as enough songs remain. */
export async function loadSources(settings: Settings): Promise<LoadedSource[]> {
  if (settings.sources.length === 0) throw new SetupError("Wähle mindestens eine Musikquelle aus.");
  const genreCount = settings.sources.filter((s) => s.kind === "genre").length;
  const extraArtists = Math.max(MIN_GENRE_EXTRA_ARTISTS, Math.floor(GENRE_EXTRA_ARTISTS / Math.max(genreCount, 1)));

  const errors: string[] = [];
  const loaded = await mapLimit(settings.sources, 2, async (source): Promise<LoadedSource> => {
    try {
      let tracks = buildPool(await loadRawTracks(source, extraArtists));
      if (filtersChristmas(source)) tracks = tracks.filter((t) => !isChristmasSong(t.fullTitle, t.album));
      return { source, tracks };
    } catch (err) {
      errors.push(`${source.name || "Quelle"}: ${err instanceof Error ? err.message : "Fehler"}`);
      return { source, tracks: [] };
    }
  });

  const usable = loaded.filter((l) => l.tracks.length > 0);
  const total = new Set(usable.flatMap((l) => l.tracks.map((t) => t.id))).size;
  if (total < MIN_POOL_SIZE) {
    const reason = errors.length > 0 ? ` (${errors.join("; ")})` : "";
    throw new SetupError(
      `Die Auswahl hat nur ${total} abspielbare Songs, mindestens ${MIN_POOL_SIZE} werden gebraucht.${reason}`,
    );
  }
  return usable;
}

async function loadRawTracks(source: Source, extraArtists: number): Promise<DeezerTrack[]> {
  if (source.kind === "playlist") return getPlaylistTracks(source.playlistId);
  if (source.kind === "preset") {
    const preset = findPreset(source.presetId);
    if (!preset) throw new SetupError("Unbekannte Kategorie");
    return (await mapLimit(preset.playlists, 3, (id) => getPlaylistTracks(id))).flat();
  }
  const chart = await getChartTracks(source.genreId);
  const artistIds = [...new Set(chart.map((t) => t.artist.id))].slice(0, extraArtists);
  const tops = await mapLimit(artistIds, 4, (id) => getArtistTop(id, 15));
  return [...chart, ...tops.flat()];
}

/**
 * In December the live charts are mostly Christmas songs, so chart-based sources drop them.
 * A playlist the players picked themselves and the "Weihnachten" category stay as they are.
 */
function filtersChristmas(source: Source): boolean {
  if (source.kind === "playlist") return false;
  return source.kind === "genre" || findPreset(source.presetId)?.festive !== true;
}

export async function prepareRounds(settings: Settings, rng: Rng = Math.random): Promise<PreparedRound[]> {
  const sources = await loadSources(settings);
  const allTracks = sources.flatMap((s) => s.tracks);
  const uniqueCount = new Set(allTracks.map((t) => `${t.artistKey}|${t.titleKey}`)).size;
  const rounds = Math.min(settings.rounds, uniqueCount);
  const share = Math.ceil(rounds / sources.length);
  const candidates = sources.map((s) => filterByDifficulty(s.tracks, settings.difficulty, share));
  const picked = pickTracksMixed(candidates, rounds, rng);
  const kinds = pickKinds(picked.length, settings.questionMode, rng);

  return mapLimit(
    picked.map(({ track, group }, i) => ({ track, group, kind: kinds[i], i })),
    4,
    async ({ track, group, kind, i }) => {
      const typed = settings.answerMode !== "choice";
      const [similar, contributors] = await Promise.all([
        settings.difficulty === "hard" && !typed ? loadSimilar(track, kind) : [],
        kind === "artist" ? loadContributors(track) : [],
      ]);
      const accepted = kind === "artist" ? [track.artist, ...contributors] : [track.title, track.fullTitle];
      const offsetSec = pickOffset(settings.difficulty, settings.clipSeconds, rng);
      if (typed) {
        return { order: i, group, track, question: { kind, options: [], correctIndex: -1, accepted, offsetSec } };
      }
      // Wrong answers come from the same source (e.g. the same decade), unless it is too small.
      const own = sources[group].tracks;
      const { options, correctIndex } = buildOptions({
        kind,
        track,
        pool: own.length >= MIN_OPTION_POOL ? own : allTracks,
        difficulty: settings.difficulty,
        similar,
        exclude: contributors,
        rng,
      });
      return { order: i, group, track, question: { kind, options, correctIndex, accepted, offsetSec } };
    },
  ).then((prepared) =>
    prepared.sort((a, b) => a.order - b.order).map(({ track, group, question }) => ({
      track,
      question,
      source: sources[group].source.name,
      year: knownYear(track) || null,
    })),
  );
}

export interface TimelineSetup {
  rounds: PreparedRound[];
  /** One per player, the rest for players who join later. */
  startCards: TimelineCard[];
}

/**
 * Picks songs with a reliable release year: from the year table first, then by live lookups
 * for songs it does not know, within a time budget.
 */
export async function prepareTimeline(
  settings: Settings,
  playerCount: number,
  onProgress: (text: string) => void = () => {},
  rng: Rng = Math.random,
): Promise<TimelineSetup> {
  const sources = await loadSources(settings);
  const maxRounds = Math.min(settings.timelineGoal * TIMELINE_ROUNDS_PER_GOAL_CARD, MAX_TIMELINE_ROUNDS);
  const needed = maxRounds + playerCount + SPARE_START_CARDS;
  const share = Math.ceil(needed / sources.length);
  const hasYear = (t: QuizTrack) => (knownYear(t) ?? 0) > 0;
  const datedCount = () => new Set(sources.flatMap((s) => s.tracks.filter(hasYear).map((t) => songKey(t)))).size;

  // Songs that were never looked up (e.g. from a user's playlist): look up the likely picks first.
  if (datedCount() < needed * 1.5) {
    onProgress("Erscheinungsjahre werden nachgeschlagen …");
    const likely = sources.flatMap((s) => filterByDifficulty(s.tracks, settings.difficulty, share * 2));
    await lookupYears(shuffle(likely, rng).slice(0, MAX_LIVE_LOOKUPS), Date.now() + LIVE_YEAR_BUDGET_MS);
  }

  const candidates = sources.map((s) => filterByDifficulty(s.tracks.filter(hasYear), settings.difficulty, share));
  const dated = pickTracksMixed(candidates, needed, rng).map(({ track, group }) => ({
    track,
    year: knownYear(track)!,
    source: sources[group].source.name,
  }));

  if (dated.length < playerCount + MIN_TIMELINE_ROUNDS) {
    throw new SetupError(
      `Nur ${dated.length} Songs haben ein gesichertes Erscheinungsjahr. Nimm eine Kategorie dazu, z. B. ein Jahrzehnt.`,
    );
  }
  const roundCount = Math.min(maxRounds, dated.length - playerCount);
  const rounds = await prepareTimelineRounds(dated.slice(0, roundCount), settings, rng);
  const startCards = dated.slice(roundCount).map(({ track, year }) => toCard(track, year));
  return { rounds, startCards };
}

function prepareTimelineRounds(songs: { track: QuizTrack; year: number; source: string }[], settings: Settings, rng: Rng) {
  return mapLimit(songs, 4, async ({ track, year, source }): Promise<PreparedRound> => {
    const contributors = await loadContributors(track);
    const guess = { artists: [track.artist, ...contributors], titles: [track.title, track.fullTitle] };
    const offsetSec = pickOffset(settings.difficulty, settings.clipSeconds, rng);
    const question: Question = { kind: "artist", options: [], correctIndex: -1, accepted: [], offsetSec };
    return { track, question, source, year, guess };
  });
}

/** Songs for a game without a fixed length: handed out in batches, never the same one twice. */
export class TimelineDeck {
  private used = new Set<string>();
  /** No songs left beyond the ones already handed out. */
  empty = false;

  private constructor(
    private settings: Settings,
    private sources: LoadedSource[],
    private rng: Rng,
  ) {}

  static async load(settings: Settings, rng: Rng = Math.random): Promise<TimelineDeck> {
    return new TimelineDeck(settings, await loadSources(settings), rng);
  }

  /** Up to `count` more songs; fewer only if the sources have no others. */
  async take(count: number, onProgress: (text: string) => void = () => {}): Promise<PreparedRound[]> {
    const share = Math.ceil(count / this.sources.length);
    const isNew = (t: QuizTrack) => !this.used.has(songKey(t));
    const dated = () => this.sources.map((s) => s.tracks.filter((t) => (knownYear(t) ?? 0) > 0));
    const countSongs = (groups: QuizTrack[][]) => new Set(groups.flat().filter(isNew).map(songKey)).size;

    if (countSongs(dated()) < count * 1.5) {
      const unknown = this.sources.flatMap((s) => s.tracks.filter((t) => isNew(t) && knownYear(t) === undefined));
      if (unknown.length > 0) {
        onProgress("Erscheinungsjahre werden nachgeschlagen …");
        await lookupYears(shuffle(unknown, this.rng).slice(0, MAX_LIVE_LOOKUPS), Date.now() + LIVE_YEAR_BUDGET_MS);
      }
    }

    // The chosen difficulty first; once those songs are used up, all the others.
    const all = dated();
    const band = all.map((tracks) => filterByDifficulty(tracks, this.settings.difficulty, share));
    const groups = (countSongs(band) >= count ? band : all).map((tracks) => tracks.filter(isNew));
    const picked = pickTracksMixed(groups, count, this.rng).map(({ track, group }) => ({
      track,
      year: knownYear(track)!,
      source: this.sources[group].source.name,
    }));
    for (const { track } of picked) this.used.add(songKey(track));
    if (picked.length < count) this.empty = true;
    return prepareTimelineRounds(picked, this.settings, this.rng);
  }
}

export function toCard(track: QuizTrack, year: number): TimelineCard {
  return { id: track.id, title: track.title, artist: track.artist, year, cover: track.cover };
}

/** Everyone credited on the track (e.g. "Dr. Dre" on "California Love"), so none of them is a "wrong" answer. */
async function loadContributors(track: QuizTrack): Promise<string[]> {
  try {
    return ((await getTrack(track.id)).contributors ?? []).map((c) => c.name);
  } catch {
    return [];
  }
}

async function loadSimilar(track: QuizTrack, kind: Question["kind"]): Promise<string[]> {
  try {
    if (kind === "artist") return (await getRelatedArtists(track.artistId)).map((a) => a.name);
    return (await getArtistTop(track.artistId, 25)).map((t) => displayTitle(t.title_short || t.title));
  } catch {
    return [];
  }
}
