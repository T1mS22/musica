/**
 * Rules of the timeline mode ("Zeitstrahl"): every player builds their own timeline of songs,
 * ordered by release year, and places each new song into a gap of it.
 */

export interface TimelineCard {
  id: number;
  title: string;
  artist: string;
  year: number;
  cover: string;
}

/**
 * Whether a song from `year` fits into the gap before `cards[slot]`. Songs of the same year may
 * go before or after each other.
 */
export function isCorrectSlot(cards: readonly { year: number }[], slot: number, year: number): boolean {
  if (!Number.isInteger(slot) || slot < 0 || slot > cards.length) return false;
  const before = cards[slot - 1];
  const after = cards[slot];
  return (!before || before.year <= year) && (!after || year <= after.year);
}

/** The first gap where a song from `year` fits. */
export function correctSlot(cards: readonly { year: number }[], year: number): number {
  const index = cards.findIndex((c) => c.year > year);
  return index === -1 ? cards.length : index;
}

/** The timeline with `card` inserted at `slot`, or at its correct place if that slot is wrong. */
export function insertCard<T extends { year: number }>(cards: readonly T[], card: T, slot: number): T[] {
  const at = isCorrectSlot(cards, slot, card.year) ? slot : correctSlot(cards, card.year);
  return [...cards.slice(0, at), card, ...cards.slice(at)];
}

/** Most cards first; bonus points break ties. */
export function timelineRanking<T extends { cards: number; tokens: number }>(players: readonly T[]): T[] {
  return [...players].sort((a, b) => b.cards - a.cards || b.tokens - a.tokens);
}
