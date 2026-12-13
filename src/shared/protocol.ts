/**
 * Message formats and game state shared by the Svelte client and the room server.
 * The server is the single source of truth: clients only render PublicState and send ClientMessages.
 */

export type QuestionMode = "artist" | "title" | "mixed";
export type QuestionKind = "artist" | "title";
export type Difficulty = "easy" | "medium" | "hard";

export type Source =
  | { kind: "genre"; genreId: number; name: string }
  | { kind: "playlist"; playlistId: number; name: string };

export interface Settings {
  source: Source;
  rounds: number;
  clipSeconds: number;
  difficulty: Difficulty;
  questionMode: QuestionMode;
}

export const ROUND_OPTIONS = [5, 10, 15, 20] as const;
export const CLIP_OPTIONS = [10, 15, 20, 30] as const;
export const PREVIEW_SECONDS = 30;
/** How long the answer is shown before the next round starts. */
export const REVEAL_MS = 9000;

export const DEFAULT_SETTINGS: Settings = {
  source: { kind: "genre", genreId: 0, name: "Aktuelle Charts" },
  rounds: 10,
  clipSeconds: 20,
  difficulty: "medium",
  questionMode: "mixed",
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
}

export interface RoundInfo {
  /** Zero-based round number. */
  index: number;
  total: number;
  kind: QuestionKind;
  options: string[];
  previewUrl: string;
  /** Server timestamp (ms) at which every client starts the clip. */
  startAt: number;
  clipMs: number;
  /** Where in the 30 s preview the clip starts. */
  offsetSec: number;
}

export interface PlayerResult {
  choice: number | null;
  correct: boolean;
  points: number;
  elapsedMs: number | null;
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
  index: number;
  total: number;
  kind: QuestionKind;
  options: string[];
  correctIndex: number;
  track: TrackInfo;
  results: Record<string, PlayerResult>;
  /** Server timestamp (ms) at which the next round starts automatically. */
  nextAt: number;
}

export interface PublicState {
  code: string;
  phase: Phase;
  hostId: string | null;
  players: PublicPlayer[];
  settings: Settings;
  round: RoundInfo | null;
  reveal: RevealInfo | null;
  history: RevealInfo[];
  /** Loading or error message shown in the lobby. */
  message: { kind: "info" | "error"; text: string } | null;
}

export type ClientMessage =
  | { type: "ping"; t: number }
  | { type: "rename"; name: string }
  | { type: "updateSettings"; settings: Settings }
  | { type: "start" }
  | { type: "answer"; round: number; choice: number; elapsedMs: number }
  | { type: "next" }
  | { type: "rematch" }
  | { type: "toLobby" };

export type ServerMessage =
  | { type: "pong"; t: number; serverNow: number }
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

  let source = fallback.source;
  const src = s.source as Partial<Source> | undefined;
  if (src?.kind === "genre" && Number.isInteger(src.genreId) && src.genreId! >= 0) {
    source = { kind: "genre", genreId: src.genreId!, name: String(src.name ?? "").slice(0, 80) };
  } else if (src?.kind === "playlist" && Number.isInteger(src.playlistId) && src.playlistId! > 0) {
    source = { kind: "playlist", playlistId: src.playlistId!, name: String(src.name ?? "").slice(0, 120) };
  }

  return {
    source,
    rounds: pick(s.rounds, ROUND_OPTIONS, fallback.rounds),
    clipSeconds: pick(s.clipSeconds, CLIP_OPTIONS, fallback.clipSeconds),
    difficulty: pick(s.difficulty, ["easy", "medium", "hard"] as const, fallback.difficulty),
    questionMode: pick(s.questionMode, ["artist", "title", "mixed"] as const, fallback.questionMode),
  };
}
