/** Decisions of the buzzer mode that do not depend on timers or connections. */

/** Buzzes arriving this soon after the first one are compared by when the button was pressed. */
export const BUZZ_WINDOW_MS = 250;
/** How much earlier than its arrival a player may claim to have pressed the button. */
const MAX_HEAD_START_MS = 1000;

export interface Buzz {
  playerId: string;
  elapsedMs: number;
}

/**
 * Milliseconds of the clip a player had heard when pressing the button. The player's own
 * measurement is fairer with a slow connection, but only believed within limits.
 */
export function buzzTime(claimed: number, onServer: number, playedBefore: number): number {
  const time = Number.isFinite(claimed) ? claimed : onServer;
  return Math.round(Math.max(Math.min(time, onServer), onServer - MAX_HEAD_START_MS, playedBefore));
}

/** The earliest buzz; on a tie the one that arrived first. */
export function firstBuzz(buzzes: Buzz[]): Buzz | null {
  return buzzes.reduce<Buzz | null>((best, b) => (!best || b.elapsedMs < best.elapsedMs ? b : best), null);
}

/**
 * Who decides about a spoken answer. The judge sees the solution and is out for the round, so
 * prefer someone who already is: the judge from before, then players who were wrong. Otherwise the
 * host, then anyone else. Alone in the room, the player judges their own answer.
 */
export function pickJudge(room: {
  buzzerId: string;
  previousJudge: string | null;
  lockedOut: string[];
  hostId: string | null;
  connected: string[];
}): string | null {
  const { buzzerId, previousJudge, lockedOut, hostId, connected } = room;
  const free = connected.filter((id) => id !== buzzerId);
  const preferred = [previousJudge, ...(hostId && lockedOut.includes(hostId) ? [hostId] : []), ...lockedOut, hostId];
  return preferred.find((id) => id !== null && free.includes(id)) ?? free[0] ?? connected[0] ?? null;
}
