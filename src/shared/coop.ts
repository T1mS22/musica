/**
 * Rules of the co-op mode ("Gemeinsam"): the whole room builds one timeline. Players take turns
 * placing the song, bonus points and lives belong to the team, and there is no goal: the number of
 * cards at the end is the score.
 */
import { JOKER_COST } from "./protocol";
import { insertCard, isCorrectSlot, type TimelineCard } from "./timeline";

export interface TeamState {
  cards: TimelineCard[];
  tokens: number;
  /** null = unlimited. */
  lives: number | null;
}

export interface Placement {
  slot: number | null;
  joker: boolean;
  /** Whether anyone named both artist and title. */
  named: boolean;
}

export interface PlacementResult extends TeamState {
  correct: boolean;
  joker: boolean;
  star: boolean;
  lostLife: boolean;
}

/**
 * A song in the right gap stays; with a joker it stays anyway. Otherwise (also when it was not
 * placed at all) the team loses a life. A correct card that someone named earns a bonus point.
 */
export function placeForTeam(team: TeamState, card: TimelineCard, { slot, joker, named }: Placement): PlacementResult {
  const correct = slot !== null && isCorrectSlot(team.cards, slot, card.year);
  const usesJoker = slot !== null && joker && team.tokens >= JOKER_COST;
  const kept = slot !== null && (correct || usesJoker);
  const star = correct && named;
  return {
    cards: kept ? insertCard(team.cards, card, slot) : team.cards,
    tokens: team.tokens - (usesJoker ? JOKER_COST : 0) + (star ? 1 : 0),
    lives: team.lives === null ? null : team.lives - (kept ? 0 : 1),
    correct,
    joker: usesJoker,
    star,
    lostLife: !kept,
  };
}

/** Whose turn is next: the player after `last` in `order` who is connected, starting over at the end. */
export function nextInTurn(order: { id: string; connected: boolean }[], last: string | null): string | null {
  const from = order.findIndex((p) => p.id === last);
  for (let i = 1; i <= order.length; i++) {
    const player = order[(from + i + order.length) % order.length];
    if (player.connected) return player.id;
  }
  return null;
}
