export const MAX_POINTS = 1000;
export const MIN_POINTS = 100;
/** Fixed extra points from this many correct answers in a row on. It never grows, so a broken streak is easy to make up. */
export const STREAK_BONUS = 50;
export const STREAK_BONUS_FROM = 3;

/**
 * Points for one answer: 1000 for an instant answer, falling linearly to 100 at the end of the clip.
 * From the third correct answer in a row on there are 50 extra points each.
 */
export function computePoints(correct: boolean, elapsedMs: number, clipMs: number, previousStreak: number): number {
  return scoreAnswer(correct, elapsedMs, clipMs, previousStreak).points;
}

/** Same as computePoints, but also says how much of it is the streak bonus (shown after each round). */
export function scoreAnswer(
  correct: boolean,
  elapsedMs: number,
  clipMs: number,
  previousStreak: number,
): { points: number; bonus: number } {
  if (!correct) return { points: 0, bonus: 0 };
  const bonus = streakBonus(previousStreak);
  return { points: Math.round(basePoints(elapsedMs, clipMs)) + bonus, bonus };
}

export function basePoints(elapsedMs: number, clipMs: number): number {
  const progress = clipMs > 0 ? Math.min(Math.max(elapsedMs / clipMs, 0), 1) : 1;
  return MAX_POINTS - (MAX_POINTS - MIN_POINTS) * progress;
}

/** Extra points for the next correct answer after `previousStreak` correct ones in a row. */
export function streakBonus(previousStreak: number): number {
  return previousStreak + 1 >= STREAK_BONUS_FROM ? STREAK_BONUS : 0;
}
