const FEATURE_PATTERN = /\s*[([](?:feat\.?|ft\.?|featuring|with|mit)\s[^)\]]*[)\]]/gi;

/** Display title without "(feat. X)" / "(with X)", which would give away artists. */
export function displayTitle(title: string): string {
  return title.replace(FEATURE_PATTERN, "").trim() || title.trim();
}

/**
 * Key for comparing titles or artist names: lower case, without bracketed parts,
 * version suffixes ("- Remastered 2011") and punctuation.
 */
export function normalizeKey(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[([].*?[)\]]/g, " ")
    .replace(/\s[-–—]\s.*$/, " ")
    .replace(/\b(feat\.?|ft\.?|featuring)\b.*$/, " ")
    .replace(/&/g, " and ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/** Lower case words only (brackets kept), for checking whether a name appears in a full track title. */
export function searchableText(value: string): string {
  const words = value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
  return ` ${words} `;
}

/** Extracts a Deezer playlist id from a link like deezer.com/de/playlist/123 or a bare id. */
export function parsePlaylistId(input: string): number | null {
  const trimmed = input.trim();
  if (/^\d{3,15}$/.test(trimmed)) return Number(trimmed);
  const match = trimmed.match(/deezer\.com\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?playlist\/(\d{3,15})/i);
  return match ? Number(match[1]) : null;
}

/** Whether the input is a Deezer short link that must be resolved by following its redirect. */
export function isDeezerShortLink(input: string): boolean {
  return /^https?:\/\/(?:link\.deezer\.com|deezer\.page\.link|dzr\.page\.link)\//i.test(input.trim());
}
