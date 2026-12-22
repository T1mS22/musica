/** Plays the music of a room: one clip per round, following the game phase and the buzzer. */
import { untrack } from "svelte";
import type { BuzzerState } from "../../shared/protocol";
import { player, type ClipStart } from "./audio";
import type { RoomConnection } from "./connection.svelte";

/**
 * Call while a component is set up. In TV mode only the shared screen plays (`isScreen`); the other
 * devices stay silent, but get the same start times.
 */
export function followClip(getConn: () => RoomConnection | null, isScreen: boolean) {
  const clip = $state<{ start: ClipStart | null }>({ start: null });
  let roundKey = "";
  let silentTimer: ReturnType<typeof setTimeout> | undefined;

  $effect(() => {
    const conn = getConn();
    const game = conn?.state;
    if (!conn || !game) return;
    const silent = !isScreen && game.tv !== null;
    if (game.phase === "playing" && game.round) {
      const round = game.round;
      const key = `${round.index}:${round.startAt}`;
      if (key === roundKey) return;
      roundKey = key;
      clip.start = null;
      clearTimeout(silentTimer);
      const startAt = conn.toLocalTime(round.startAt);
      if (silent) {
        player.stop();
        silentTimer = setTimeout(() => {
          if (roundKey === key) clip.start = { startedAt: startAt, audible: true };
        }, startAt - Date.now());
        return;
      }
      player.playClip(round.previewUrl, startAt, round.offsetSec, round.clipMs).then((start) => {
        if (start && roundKey === key) clip.start = start;
      });
    } else if (game.phase === "reveal") {
      if (!silent) player.continuePlaying();
    } else {
      roundKey = "";
      player.stop();
    }
  });

  // The buzzer stops the clip; after a wrong answer it goes on.
  const stopped = $derived(getConn()?.state?.round?.buzzer?.runningSince === null);
  const resumedAt = $derived.by(() => {
    const buzzer = getConn()?.state?.round?.buzzer;
    return buzzer && buzzer.playedMs > 0 ? buzzer.runningSince : null;
  });
  $effect(() => {
    if (stopped) {
      player.hold();
      return;
    }
    const at = resumedAt;
    if (at === null) return;
    // Every message replaces the state; only a new start time may move the music.
    untrack(() => {
      const conn = getConn();
      if (!conn?.state || (!isScreen && conn.state.tv)) return;
      player.resume(conn.state.round?.buzzer?.playedMs ?? 0, conn.toLocalTime(at));
    });
  });

  $effect(() => () => {
    clearTimeout(silentTimer);
    player.stop();
  });

  return clip;
}

/** How much of the clip has played at local time `now`, with the pauses of the buzzer left out. */
export function clipElapsed(buzzer: BuzzerState | null, start: ClipStart | null, conn: RoomConnection, now: number): number {
  if (!start) return 0;
  if (!buzzer) return Math.max(0, now - start.startedAt);
  if (buzzer.runningSince === null) return buzzer.playedMs;
  if (buzzer.playedMs === 0) return Math.max(0, now - start.startedAt);
  return buzzer.playedMs + Math.max(0, now - conn.toLocalTime(buzzer.runningSince));
}
