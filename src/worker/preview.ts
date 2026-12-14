import { deezerGet } from "./deezer";

/**
 * Deezer preview links are signed and expire 15 minutes after the API returned them
 * (`…?hdnea=exp=1797282000~acl=…`). A game takes longer than that, and the track lists are cached
 * as well, so each round's link is fetched again shortly before the round starts.
 */
const REFRESH_MARGIN_MS = 5 * 60_000;
const TIMEOUT_MS = 3000;

/** Expiry of a signed preview link in ms, or null if the link carries none. */
export function previewExpiry(url: string): number | null {
  const match = /[?&~=]exp=(\d+)/.exec(url);
  return match ? Number(match[1]) * 1000 : null;
}

export function previewNeedsRefresh(url: string, now = Date.now()): boolean {
  const expiry = previewExpiry(url);
  return expiry === null || expiry - now < REFRESH_MARGIN_MS;
}

/** A preview link that is valid for a while yet; the old one if Deezer does not answer in time. */
export async function freshPreview(trackId: number, url: string): Promise<string> {
  if (!previewNeedsRefresh(url)) return url;
  try {
    const track = await Promise.race([
      deezerGet<{ preview?: string }>(`/track/${trackId}`, 60_000),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error("timeout")), TIMEOUT_MS)),
    ]);
    return track.preview || url;
  } catch {
    return url;
  }
}
