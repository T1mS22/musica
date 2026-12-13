/** Player identity, room codes and a tiny path router. */
import { MAX_NAME_LENGTH } from "../../shared/protocol";

const NAME_KEY = "songquiz:name";
const PLAYER_KEY = "songquiz:pid";
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ";

export { MAX_NAME_LENGTH };

/**
 * Per tab, not per browser: two tabs are two players (handy for testing),
 * while a reload keeps the same player and score.
 */
export function getPlayerId(): string {
  let id = sessionStorage.getItem(PLAYER_KEY);
  if (!id) {
    id = crypto.randomUUID();
    sessionStorage.setItem(PLAYER_KEY, id);
  }
  return id;
}

export function getSavedName(): string {
  return localStorage.getItem(NAME_KEY) ?? "";
}

export function saveName(name: string) {
  localStorage.setItem(NAME_KEY, name.trim());
}

export function newRoomCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(4));
  return [...bytes].map((b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join("");
}

export function normalizeCode(input: string): string {
  return input.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 8);
}

export function roomCodeFromPath(path: string): string | null {
  const match = path.match(/^\/r\/([A-Za-z]{4,8})\/?$/);
  return match ? match[1].toUpperCase() : null;
}

export const route = $state({ path: location.pathname });

export function navigate(path: string) {
  if (path !== location.pathname) history.pushState({}, "", path);
  route.path = path;
}

addEventListener("popstate", () => {
  route.path = location.pathname;
});

/** Set when the player joined a room with a click in this page, which also unlocks audio playback. */
export const session = $state({ joinedCode: null as string | null, name: getSavedName() });
