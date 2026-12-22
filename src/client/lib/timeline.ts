import type { PublicPlayer } from "../../shared/protocol";

/** Most cards first; bonus points break ties. */
export function timelineRanking(players: PublicPlayer[]): PublicPlayer[] {
  return [...players].sort((a, b) => b.cards - a.cards || b.tokens - a.tokens);
}

const MAX_COLUMNS = 12;

/** Columns of the co-op timeline on wide screens: one row while the cards stay readable, then several. */
export function coopColumns(cards: number): number {
  return Math.min(Math.max(cards, 8), MAX_COLUMNS);
}
