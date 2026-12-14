export const MAX_POINTS = 1000;
export const MIN_POINTS = 100;
export const STREAK_BONUS_PER_STEP = 0.1;
export const MAX_STREAK_STEPS = 5;

/**
 * Points for one answer: 1000 for an instant answer, falling linearly to 100 at the end of the clip.
 * Each earlier correct answer in a row adds 10 % (at most +50 %).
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
  const base = Math.round(basePoints(elapsedMs, clipMs));
  const points = Math.round(basePoints(elapsedMs, clipMs) * streakMultiplier(previousStreak));
  return { points, bonus: points - base };
}

export function basePoints(elapsedMs: number, clipMs: number): number {
  const progress = clipMs > 0 ? Math.min(Math.max(elapsedMs / clipMs, 0), 1) : 1;
  return MAX_POINTS - (MAX_POINTS - MIN_POINTS) * progress;
}

export function streakMultiplier(previousStreak: number): number {
  return 1 + Math.min(Math.max(previousStreak, 0), MAX_STREAK_STEPS) * STREAK_BONUS_PER_STEP;
}
