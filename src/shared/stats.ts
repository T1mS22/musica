/** Saved games and statistics of a group, shared by the Group Durable Object and the client. */
import type { AnswerMode, CoopEnd, Difficulty, GameMode, QuestionKind } from "./protocol";

export const MAX_GROUP_NAME = 30;
/** 128 random bits in base32. Whoever knows the id can see and edit the group, so it is a secret. */
export const GROUP_ID = /^[a-z2-7]{26}$/;

/** One finished game, as the room hands it to the group. */
export interface GameRecord {
  endedAt: number;
  mode: GameMode;
  difficulty: Difficulty;
  answerMode: AnswerMode;
  buzzer: boolean;
  /** Co-op mode: lives at the start, 0 = unlimited. */
  lives: number;
  /** Co-op mode: cards at the end. */
  cards: number;
  end: CoopEnd | null;
  sources: string[];
  players: { name: string; score: number; cards: number; rank: number }[];
  rounds: RoundRecord[];
}

export interface RoundRecord {
  title: string;
  artist: string;
  cover: string;
  link: string;
  year: number | null;
  /** The selected source the song came from, e.g. "80er". */
  source: string;
  kind: QuestionKind;
  answers: AnswerRecord[];
}

export interface AnswerRecord {
  /** Index in `GameRecord.players`. */
  player: number;
  /** Answered or placed right; null if it was not this player's turn. */
  correct: boolean | null;
  elapsedMs: number | null;
  /** Timeline modes: named both artist and title. */
  named: boolean;
}

export interface SaveResult {
  gameId: number;
  /** Co-op mode: best result with the same lives and difficulty before this game. */
  previousBest: number | null;
  newRecord: boolean;
}

export interface Tally {
  correct: number;
  total: number;
}

export interface PlayerStats {
  id: number;
  name: string;
  games: number;
  /** Won games against others; co-op games have no winner. */
  wins: number;
  versusGames: number;
  quiz: Tally;
  placed: Tally;
  named: number;
  byDecade: ({ label: string } & Tally)[];
  bySource: ({ label: string } & Tally)[];
}

export interface GameSummary {
  id: number;
  endedAt: number;
  mode: GameMode;
  difficulty: Difficulty;
  buzzer: boolean;
  lives: number;
  cards: number;
  end: CoopEnd | null;
  sources: string[];
  songs: number;
  players: { name: string; score: number; cards: number; rank: number }[];
}

export interface GameDetail extends GameSummary {
  rounds: {
    title: string;
    artist: string;
    cover: string;
    link: string;
    year: number | null;
    source: string;
    answers: { name: string; correct: boolean | null; elapsedMs: number | null; named: boolean }[];
  }[];
}

export interface Records {
  coop: { gameId: number; lives: number; difficulty: Difficulty; cards: number; endedAt: number; players: string[] }[];
  /** Best quiz score per number of songs. */
  score: { songs: number; name: string; value: number; endedAt: number }[];
  streak: { name: string; value: number; endedAt: number } | null;
  fastest: { name: string; value: number; endedAt: number } | null;
}

export interface GroupOverview {
  name: string;
  records: Records;
  players: PlayerStats[];
  games: GameSummary[];
}

/** Two spellings of a name that differ only in case or spaces are the same person. */
export function nameKey(name: string): string {
  return name.normalize("NFKC").replace(/\s+/g, " ").trim().toLowerCase();
}

export function decadeLabel(year: number): string {
  const decade = Math.floor(year / 10) * 10;
  return decade >= 2000 ? `${decade}er` : `${decade % 100}er`;
}

/** Share of right answers in percent, or null without answers. */
export function percent({ correct, total }: Tally): number | null {
  return total > 0 ? Math.round((correct / total) * 100) : null;
}
