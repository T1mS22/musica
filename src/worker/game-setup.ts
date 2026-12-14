/**
 * Loads tracks from Deezer for the selected sources and prepares all questions of a game.
 */
import { findPreset } from "../shared/catalog";
import type { Settings, Source } from "../shared/protocol";
import { displayTitle, isChristmasSong } from "../shared/text";
import { getArtistTop, getChartTracks, getPlaylistTracks, getRelatedArtists, getTrack, mapLimit, type DeezerTrack } from "./deezer";
import {
  buildOptions,
  buildPool,
  filterByDifficulty,
  pickKinds,
  pickOffset,
  pickTracksMixed,
  type Question,
  type QuizTrack,
  type Rng,
} from "./questions";

/** For genres the chart alone is all hits; top songs of chart artists add less known tracks. */
const GENRE_EXTRA_ARTISTS = 15;
const MIN_GENRE_EXTRA_ARTISTS = 5;
const MIN_POOL_SIZE = 8;
/** Below this many songs a source's own pool gives too few plausible wrong answers. */
const MIN_OPTION_POOL = 12;

export interface PreparedRound {
  track: QuizTrack;
  question: Question;
}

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
      const typed = settings.answerMode === "text";
      const [similar, contributors] = await Promise.all([
        settings.difficulty === "hard" && !typed ? loadSimilar(track, kind) : [],
        kind === "artist" ? loadContributors(track) : [],
      ]);
      const accepted = kind === "artist" ? [track.artist, ...contributors] : [track.title, track.fullTitle];
      const offsetSec = pickOffset(settings.difficulty, settings.clipSeconds, rng);
      if (typed) {
        return { order: i, track, question: { kind, options: [], correctIndex: -1, accepted, offsetSec } };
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
      return { order: i, track, question: { kind, options, correctIndex, accepted, offsetSec } };
    },
  ).then((prepared) => prepared.sort((a, b) => a.order - b.order).map(({ track, question }) => ({ track, question })));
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
