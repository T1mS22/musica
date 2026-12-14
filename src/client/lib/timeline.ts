import type { PublicPlayer } from "../../shared/protocol";

/** Most cards first; bonus points break ties. */
export function timelineRanking(players: PublicPlayer[]): PublicPlayer[] {
  return [...players].sort((a, b) => b.cards - a.cards || b.tokens - a.tokens);
}
