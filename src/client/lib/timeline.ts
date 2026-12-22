const MAX_COLUMNS = 12;

/** Columns of the co-op timeline on wide screens: one row while the cards stay readable, then several. */
export function coopColumns(cards: number): number {
  return Math.min(Math.max(cards, 8), MAX_COLUMNS);
}
