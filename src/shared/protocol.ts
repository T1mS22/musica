/**
 * Message formats and game state shared by the Svelte client and the room server.
 * The server is the single source of truth: clients only render PublicState and send ClientMessages.
 */
import { findPreset } from "./catalog";
import type { TimelineCard } from "./timeline";

export type { TimelineCard } from "./timeline";

export type QuestionMode = "artist" | "title" | "mixed";
export type QuestionKind = "artist" | "title";
export type Difficulty = "easy" | "medium" | "hard";
/** Pick one of four options, type the answer, or (with a buzzer) say it out loud. */
export type AnswerMode = "choice" | "text" | "oral";
/** The classic quiz, placing songs on your own timeline by release year, or one timeline for everybody. */
export type GameMode = "quiz" | "timeline" | "coop";

export type Source =
  | { kind: "preset"; presetId: string; name: string }
  | { kind: "genre"; genreId: number; name: string }
  | { kind: "playlist"; playlistId: number; name: string };

export interface Settings {
  gameMode: GameMode;
  /** Songs are drawn evenly from all selected sources. */
  sources: Source[];
  rounds: number;
  clipSeconds: number;
  difficulty: Difficulty;
  questionMode: QuestionMode;
  answerMode: AnswerMode;
  /** Quiz: only the first to press the button may answer. */
  buzzer: boolean;
  /** Timeline mode: whoever first has this many cards wins. */
  timelineGoal: number;
  /** Co-op mode: wrong cards until the game ends; 0 = unlimited (does not count as a record). */
  lives: number;
}

export const ROUND_OPTIONS = [5, 10, 15, 20] as const;
export const CLIP_OPTIONS = [10, 15, 20, 30] as const;
export const PREVIEW_SECONDS = 30;
/** How long the answer is shown before the next round starts. */
export const REVEAL_MS = 9000;

export const MAX_SOURCES = 8;

export const TIMELINE_GOALS = [5, 8, 10, 12] as const;
export const LIVES_OPTIONS = [1, 3, 5, 0] as const;
/** Bonus points a joker costs: the song stays in the timeline even if placed wrong. */
export const JOKER_COST = 2;

export const DEFAULT_SETTINGS: Settings = {
  gameMode: "quiz",
  sources: [],
  rounds: 10,
  clipSeconds: 20,
  difficulty: "medium",
  questionMode: "mixed",
  answerMode: "choice",
  buzzer: false,
  timelineGoal: 10,
  lives: 3,
};

export type Phase = "lobby" | "loading" | "playing" | "reveal" | "finished";

export interface PublicPlayer {
  id: string;
  name: string;
  score: number;
  streak: number;
  connected: boolean;
  /** Whether the player has answered the current round. */
  answered: boolean;
  /** Timeline mode: cards in the player's timeline. */
  cards: number;
  /** Timeline mode: bonus points for naming the song, spent on jokers. */
  tokens: number;
}

export interface RoundInfo {
  mode: GameMode;
  /** Zero-based round number. */
  index: number;
  /** Timeline mode: the most rounds there can be; the game usually ends earlier. */
  total: number;
  kind: QuestionKind;
  answerMode: AnswerMode;
  /** Empty when answers are typed. */
  options: string[];
  previewUrl: string;
  /** Server timestamp (ms) at which every client starts the clip. */
  startAt: number;
  clipMs: number;
  /** Where in the 30 s preview the clip starts. */
  offsetSec: number;
  buzzer: BuzzerState | null;
}

/** Quiz with a buzzer: the clip stops while someone answers and goes on if they were wrong. */
export interface BuzzerState {
  /** Who is answering right now. */
  playerId: string | null;
  /** Server timestamp (ms) until which they have to answer. */
  until: number | null;
  /** Spoken answers: who decides whether it was right. */
  judgeId: string | null;
  /** Players who are out for this round: they were wrong, or know the answer as the judge. */
  lockedOut: string[];
  /** How much of the clip had played when it last stopped. */
  playedMs: number;
  /** Server timestamp (ms) at which the clip (re)started; null while it is stopped. */
  runningSince: number | null;
}

export interface PlayerResult {
  choice: number | null;
  /** The typed answer, when answers are typed. */
  text: string | null;
  correct: boolean;
  /** Quiz with a buzzer: pressed the button and got to answer. */
  buzzed: boolean;
  /** Total points of this round, including the streak bonus. */
  points: number;
  /** Part of `points` that came from the streak bonus. */
  bonus: number;
  elapsedMs: number | null;
  /** Timeline mode: the gap the song was placed in, see `isCorrectSlot`. */
  slot: number | null;
  /** Timeline mode: a joker was spent, so the song stays even if placed wrong. */
  joker: boolean;
  /** Timeline mode: the typed artist and title, if any. */
  guess: Guess | null;
  /** Timeline mode: artist and title were both right. */
  guessCorrect: boolean;
  /** Timeline mode: a bonus point, for both right on a correctly placed card. */
  star: boolean;
}

export interface Guess {
  artist: string;
  title: string;
  artistCorrect: boolean;
  titleCorrect: boolean;
}

export interface TrackInfo {
  id: number;
  title: string;
  artist: string;
  album: string;
  cover: string;
  link: string;
}

export interface RevealInfo {
  mode: GameMode;
  index: number;
  total: number;
  kind: QuestionKind;
  answerMode: AnswerMode;
  options: string[];
  /** -1 when answers are typed. */
  correctIndex: number;
  track: TrackInfo;
  /** The song's original release year; in the quiz only if it is known. */
  year: number | null;
  results: Record<string, PlayerResult>;
  /** Co-op mode: what the player whose turn it was did with the song. */
  coop: CoopReveal | null;
  /** Whether the game ends after this round. */
  last: boolean;
  /** Server timestamp (ms) at which the next round starts automatically. */
  nextAt: number;
}

export interface CoopReveal {
  activeId: string | null;
  slot: number | null;
  correct: boolean;
  joker: boolean;
  /** The team earned a bonus point. */
  star: boolean;
  lostLife: boolean;
}

/** Why a co-op game ended: no lives left, every song played, or the host stopped it. */
export type CoopEnd = "lives" | "songs" | "host";

export interface CoopState {
  /** The timeline everybody builds, oldest song first. */
  cards: TimelineCard[];
  tokens: number;
  /** null = unlimited. */
  lives: number | null;
  /** Whose turn it is to place the song. */
  activeId: string | null;
  /** Where that player currently holds the song, shown live to everyone else. */
  placing: number | null;
  /** Set once the song is placed: server timestamp (ms) until which the others can still name it. */
  closesAt: number | null;
  ended: CoopEnd | null;
  /** The group's record with these settings, if there is one. */
  best: number | null;
}

export interface PublicState {
  code: string;
  phase: Phase;
  hostId: string | null;
  players: PublicPlayer[];
  settings: Settings;
  round: RoundInfo | null;
  reveal: RevealInfo | null;
  /** All rounds so far; only sent once the game is over. */
  history: RevealInfo[];
  /** Timeline mode: every player's timeline, oldest song first. */
  timelines: Record<string, TimelineCard[]>;
  /** Co-op mode: the state of the team. */
  coop: CoopState | null;
  /** TV mode: a shared screen plays the music and shows the game, the players' devices stay silent. */
  tv: { connected: boolean } | null;
  /** The group finished games are saved to; its secret id is not part of the state. */
  group: { name: string; tag: string } | null;
  /** Whether the finished game was saved. */
  saved: { status: "saving" | "saved" | "error"; newRecord: boolean; previousBest: number | null } | null;
  /** Loading or error message shown in the lobby. */
  message: { kind: "info" | "error"; text: string } | null;
}

export type ClientMessage =
  | { type: "ping"; t: number }
  | { type: "rename"; name: string }
  | { type: "updateSettings"; settings: Settings }
  /** The host picks the group games are saved to; null for none. */
  | { type: "setGroup"; groupId: string | null }
  | { type: "start" }
  | {
      type: "answer";
      round: number;
      choice?: number;
      /** The typed answer in the quiz. */
      text?: string;
      /** Timeline mode: the optional guess for the bonus point. */
      artist?: string;
      title?: string;
      /** Timeline mode: the gap in the player's timeline. */
      slot?: number;
      joker?: boolean;
      elapsedMs: number;
    }
  | { type: "buzz"; round: number; elapsedMs: number }
  /** Spoken answers: the judge's decision. */
  | { type: "judge"; round: number; correct: boolean }
  /** Co-op mode: the active player moved the song, without committing to it yet. */
  | { type: "place"; round: number; slot: number | null }
  /** Co-op mode: the host ends the game. */
  | { type: "endGame" }
  | { type: "next" }
  | { type: "rematch" }
  | { type: "toLobby" };

export type ServerMessage =
  | { type: "pong"; t: number; serverNow: number }
  | { type: "placing"; round: number; slot: number | null }
  /** Only to the judge of a spoken answer. */
  | { type: "solution"; round: number; title: string; artist: string }
  | { type: "state"; state: PublicState };

export const MAX_NAME_LENGTH = 20;

export function sanitizeName(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw.replace(/\s+/g, " ").trim().slice(0, MAX_NAME_LENGTH);
}

/** Clamps untrusted settings from a client to allowed values. */
export function sanitizeSettings(raw: unknown, fallback: Settings): Settings {
  if (!raw || typeof raw !== "object") return fallback;
  const s = raw as Partial<Settings>;
  const pick = <T>(value: unknown, allowed: readonly T[], def: T): T =>
    allowed.includes(value as T) ? (value as T) : def;

  const buzzer = typeof s.buzzer === "boolean" ? s.buzzer : fallback.buzzer;
  const answerMode = pick(s.answerMode, ["choice", "text", "oral"] as const, fallback.answerMode);
  const sources = Array.isArray(s.sources) ? dedupeSources(s.sources.map(sanitizeSource)) : fallback.sources;
  return {
    gameMode: pick(s.gameMode, ["quiz", "timeline", "coop"] as const, fallback.gameMode),
    sources: sources.slice(0, MAX_SOURCES),
    rounds: pick(s.rounds, ROUND_OPTIONS, fallback.rounds),
    clipSeconds: pick(s.clipSeconds, CLIP_OPTIONS, fallback.clipSeconds),
    difficulty: pick(s.difficulty, ["easy", "medium", "hard"] as const, fallback.difficulty),
    questionMode: pick(s.questionMode, ["artist", "title", "mixed"] as const, fallback.questionMode),
    // Spoken answers only work if one player at a time answers.
    answerMode: answerMode === "oral" && !buzzer ? "choice" : answerMode,
    buzzer,
    timelineGoal: pick(s.timelineGoal, TIMELINE_GOALS, fallback.timelineGoal),
    lives: pick(s.lives, LIVES_OPTIONS, fallback.lives),
  };
}

export function sourceKey(source: Source): string {
  if (source.kind === "preset") return `preset:${source.presetId}`;
  if (source.kind === "genre") return `genre:${source.genreId}`;
  return `playlist:${source.playlistId}`;
}

function sanitizeSource(raw: unknown): Source | null {
  if (!raw || typeof raw !== "object") return null;
  const src = raw as Record<string, unknown>;
  const name = typeof src.name === "string" ? src.name.slice(0, 120) : "";
  if (src.kind === "preset" && typeof src.presetId === "string" && findPreset(src.presetId)) {
    return { kind: "preset", presetId: src.presetId, name: findPreset(src.presetId)!.name };
  }
  if (src.kind === "genre" && Number.isInteger(src.genreId) && (src.genreId as number) >= 0) {
    return { kind: "genre", genreId: src.genreId as number, name };
  }
  if (src.kind === "playlist" && Number.isInteger(src.playlistId) && (src.playlistId as number) > 0) {
    return { kind: "playlist", playlistId: src.playlistId as number, name };
  }
  return null;
}

function dedupeSources(list: (Source | null)[]): Source[] {
  const seen = new Set<string>();
  return list.filter((s): s is Source => {
    if (!s || seen.has(sourceKey(s))) return false;
    seen.add(sourceKey(s));
    return true;
  });
}
