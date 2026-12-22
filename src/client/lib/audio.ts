/**
 * Plays the 30 s Deezer previews. One audio element is reused for the whole session:
 * browsers only allow playback after a user gesture, and unlocking it once on "join" is enough.
 */

const VOLUME_KEY = "songquiz:volume";
const LOAD_TIMEOUT_MS = 8000;
const SILENCE = silentWavUrl();

/** 0.1 s of silence as an 8-bit mono WAV, used to unlock audio playback on the first click. */
function silentWavUrl(): string {
  const samples = 800;
  const view = new DataView(new ArrayBuffer(44 + samples));
  const writeText = (offset: number, text: string) =>
    [...text].forEach((c, i) => view.setUint8(offset + i, c.charCodeAt(0)));
  writeText(0, "RIFF");
  view.setUint32(4, 36 + samples, true);
  writeText(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, 8000, true); // sample rate
  view.setUint32(28, 8000, true); // byte rate
  view.setUint16(32, 1, true); // block align
  view.setUint16(34, 8, true); // bits per sample
  writeText(36, "data");
  view.setUint32(40, samples, true);
  for (let i = 0; i < samples; i++) view.setUint8(44 + i, 128);
  return URL.createObjectURL(new Blob([view.buffer], { type: "audio/wav" }));
}

export interface ClipStart {
  /** Local time (Date.now) at which the clip actually started. */
  startedAt: number;
  /** False if the clip did not play; the round still runs, just without sound. */
  audible: boolean;
  /** Why it did not play: the browser wants a click first, or the song did not load. */
  problem?: "blocked" | "load";
}

interface CurrentClip {
  url: string;
  offsetSec: number;
  clipMs: number;
  startedAt: number;
}

class ClipPlayer {
  private el: HTMLAudioElement | null = null;
  private scheduleTimer: ReturnType<typeof setTimeout> | null = null;
  private clipTimer: ReturnType<typeof setTimeout> | null = null;
  private generation = 0;
  private current: CurrentClip | null = null;
  /** Stopped for a buzzer answer; a clip that is still loading must not start then. */
  private held = false;
  private _volume = Number(localStorage.getItem(VOLUME_KEY) ?? "0.8");

  private get audio(): HTMLAudioElement {
    if (!this.el) {
      this.el = new Audio();
      this.el.preload = "auto";
      this.el.volume = this._volume;
    }
    return this.el;
  }

  get volume() {
    return this._volume;
  }

  set volume(value: number) {
    this._volume = Math.min(Math.max(value, 0), 1);
    localStorage.setItem(VOLUME_KEY, String(this._volume));
    if (this.el) this.el.volume = this._volume;
  }

  /** Must be called from a click handler. */
  unlock() {
    const audio = this.audio;
    audio.src = SILENCE;
    audio.play().then(
      () => audio.pause(),
      () => {},
    );
  }

  /**
   * Loads `url` and starts it at local time `startAt` from `offsetSec`, pausing after `clipMs`.
   * Resolves when playback started (or failed). Calling it again cancels the previous clip.
   */
  async playClip(url: string, startAt: number, offsetSec: number, clipMs: number): Promise<ClipStart | null> {
    this.stop();
    const generation = this.generation;
    const audio = this.audio;
    audio.src = url;
    audio.load();
    await waitForReady(audio);
    if (generation !== this.generation) return null;

    const delay = startAt - Date.now();
    if (delay > 0) {
      await new Promise<void>((resolve) => {
        this.scheduleTimer = setTimeout(resolve, delay);
      });
    }
    if (generation !== this.generation) return null;
    if (this.held) {
      const startedAt = Date.now();
      this.current = { url, offsetSec, clipMs, startedAt };
      return { startedAt, audible: true };
    }

    let problem: ClipStart["problem"];
    try {
      audio.currentTime = offsetSec;
      await audio.play();
    } catch (err) {
      problem = audio.error || (err instanceof DOMException && err.name === "NotSupportedError") ? "load" : "blocked";
    }
    if (generation !== this.generation) return null;
    const startedAt = Date.now();
    this.current = { url, offsetSec, clipMs, startedAt };
    this.clipTimer = setTimeout(() => audio.pause(), clipMs);
    return { startedAt, audible: !problem, problem };
  }

  /** Buzzer: silence while someone answers. */
  hold() {
    this.held = true;
    if (this.scheduleTimer) clearTimeout(this.scheduleTimer);
    if (this.clipTimer) clearTimeout(this.clipTimer);
    this.scheduleTimer = this.clipTimer = null;
    this.el?.pause();
  }

  /** Buzzer: goes on at local time `at`, from the point where `playedMs` of the clip had played. */
  resume(playedMs: number, at: number) {
    const clip = this.current;
    if (!clip) return;
    this.hold();
    const remaining = clip.clipMs - playedMs;
    this.scheduleTimer = setTimeout(() => {
      this.held = false;
      this.current = { ...clip, startedAt: Date.now() - playedMs };
      if (remaining <= 0) return;
      const audio = this.audio;
      audio.currentTime = clip.offsetSec + playedMs / 1000;
      audio.play().catch(() => {});
      this.clipTimer = setTimeout(() => audio.pause(), remaining);
    }, Math.max(0, at - Date.now()));
  }

  /**
   * Must be called from a click: plays the current clip after it did not start, from the point the
   * round has reached. Loads the song again if it failed to load. Resolves to whether it plays.
   */
  async retry(): Promise<boolean> {
    const clip = this.current;
    if (!clip) return false;
    const generation = this.generation;
    const remaining = clip.clipMs - (Date.now() - clip.startedAt);
    if (remaining <= 0) return false;
    const audio = this.audio;
    if (audio.error || audio.src !== clip.url) {
      audio.src = clip.url;
      audio.load();
    }
    try {
      // play() first, still inside the click, so the browser allows it.
      const playing = audio.play();
      audio.currentTime = clip.offsetSec + (clip.clipMs - remaining) / 1000;
      await playing;
    } catch {
      return false;
    }
    if (generation !== this.generation) return false;
    if (this.clipTimer) clearTimeout(this.clipTimer);
    this.clipTimer = setTimeout(() => audio.pause(), clip.clipMs - (Date.now() - clip.startedAt));
    return true;
  }

  /** After the answer is revealed the song keeps playing until the preview ends. */
  continuePlaying() {
    this.held = false;
    if (this.scheduleTimer) clearTimeout(this.scheduleTimer);
    this.scheduleTimer = null;
    if (this.clipTimer) clearTimeout(this.clipTimer);
    this.clipTimer = null;
    const audio = this.el;
    if (audio && audio.paused && !audio.ended && audio.currentSrc && audio.src !== SILENCE) {
      audio.play().catch(() => {});
    }
  }

  stop() {
    this.generation++;
    this.held = false;
    this.current = null;
    if (this.scheduleTimer) clearTimeout(this.scheduleTimer);
    if (this.clipTimer) clearTimeout(this.clipTimer);
    this.scheduleTimer = null;
    this.clipTimer = null;
    this.el?.pause();
  }
}

function waitForReady(audio: HTMLAudioElement): Promise<void> {
  if (audio.readyState >= HTMLMediaElement.HAVE_ENOUGH_DATA) return Promise.resolve();
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timeout);
      audio.removeEventListener("canplaythrough", done);
      audio.removeEventListener("error", done);
      resolve();
    };
    const timeout = setTimeout(done, LOAD_TIMEOUT_MS);
    audio.addEventListener("canplaythrough", done);
    audio.addEventListener("error", done);
  });
}

export const player = new ClipPlayer();
