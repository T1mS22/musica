/**
 * Loads tracks from Deezer for the chosen source and prepares all questions of a game.
 */
import type { Settings } from "../shared/protocol";
import { displayTitle } from "../shared/text";
import { getArtistTop, getChartTracks, getPlaylistTracks, getRelatedArtists, getTrack, mapLimit, type DeezerTrack } from "./deezer";
import {
  buildOptions,
  buildPool,
  filterByDifficulty,
  pickKinds,
  pickOffset,
  pickTracks,
  type Question,
  type QuizTrack,
  type Rng,
} from "./questions";

/** For genres the chart alone is all hits; top songs of chart artists add less known tracks. */
const GENRE_EXTRA_ARTISTS = 15;
const MIN_POOL_SIZE = 8;

export interface PreparedRound {
  track: QuizTrack;
  question: Question;
}

export class SetupError extends Error {}

export async function loadPool(settings: Settings): Promise<QuizTrack[]> {
  let raw: DeezerTrack[];
  if (settings.source.kind === "playlist") {
    raw = await getPlaylistTracks(settings.source.playlistId);
  } else {
    const chart = await getChartTracks(settings.source.genreId);
    const artistIds = [...new Set(chart.map((t) => t.artist.id))].slice(0, GENRE_EXTRA_ARTISTS);
    const tops = await mapLimit(artistIds, 4, (id) => getArtistTop(id, 15));
    raw = [...chart, ...tops.flat()];
  }
  const pool = buildPool(raw);
  if (pool.length < MIN_POOL_SIZE) {
    throw new SetupError(
      `Die Quelle hat nur ${pool.length} abspielbare Songs, mindestens ${MIN_POOL_SIZE} werden gebraucht.`,
    );
  }
  return pool;
}

export async function prepareRounds(settings: Settings, rng: Rng = Math.random): Promise<PreparedRound[]> {
  const pool = await loadPool(settings);
  const rounds = Math.min(settings.rounds, pool.length);
  const candidates = filterByDifficulty(pool, settings.difficulty, rounds);
  const tracks = pickTracks(candidates, rounds, rng);
  const kinds = pickKinds(tracks.length, settings.questionMode, rng);

  return mapLimit(
    tracks.map((track, i) => ({ track, kind: kinds[i], i })),
    4,
    async ({ track, kind, i }) => {
      const [similar, exclude] = await Promise.all([
        settings.difficulty === "hard" ? loadSimilar(track, kind) : [],
        kind === "artist" ? loadContributors(track) : [],
      ]);
      const { options, correctIndex } = buildOptions({
        kind,
        track,
        pool,
        difficulty: settings.difficulty,
        similar,
        exclude,
        rng,
      });
      return {
        order: i,
        track,
        question: { kind, options, correctIndex, offsetSec: pickOffset(settings.difficulty, settings.clipSeconds, rng) },
      };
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
