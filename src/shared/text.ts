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

/**
 * Words that mark a Christmas song in its title or album. Matched as whole words on accent-free
 * lowercase text, so "Santa Monica" or "Holly" alone do not count.
 */
const CHRISTMAS_PATTERNS = [
  /\bchristmas/,
  /\bx-?mas\b/,
  /\bweihnacht/,
  /\bnavidad\b/,
  /\bnoel\b/,
  /\bjingle\b/,
  /\bsleigh\b/,
  /\bmistletoe\b/,
  /\breindeer\b/,
  /\brudolph\b/,
  // "Santa" alone, but not places like Santa Monica or Santa Fe.
  /\bsanta\b(?! (monica|fe|cruz|barbara|maria|ana|clara|lucia|rosa|marta|teresa|catalina)\b)/,
  /\bsnowman\b/,
  /\bwinter wonderland\b/,
  /\blet it snow\b/,
  /\bholly jolly\b/,
  /\bsilent night\b/,
  /\bstille nacht\b/,
  /\btannenbaum\b/,
  /\bchristkind/,
  /\bnikolaus\b/,
  /\bschneefl(o|oe)ckchen\b/,
  /\bkling,? gl(o|oe)ckchen\b/,
  /\bdrummer boy\b/,
  /\bfeliz navidad\b/,
  /\bunderneath the tree\b/,
  /\bhappy holidays\b/,
  /\bmerriest\b/,
  /\bkalikimaka\b/,
  /\bsilver bells\b/,
  /\bdeck the halls\b/,
  /\bjoy to the world\b/,
  /\bo holy night\b/,
  /\bdo you hear what i hear\b/,
  /\bangels we have heard\b/,
  /\bman with the bag\b/,
  /\bpretty paper\b/,
  /\bwrapped in red\b/,
];

export function isChristmasSong(title: string, album = ""): boolean {
  const text = `${title} ${album}`
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");
  return CHRISTMAS_PATTERNS.some((re) => re.test(text));
}

export const MAX_TEXT_ANSWER_LENGTH = 100;

/**
 * Checks a typed answer against the accepted labels (e.g. the artist and everyone featured on
 * the track). Ignores case, accents, punctuation, spaces, "(Remastered)", "feat. …", a leading
 * "The" and "&"/"und"/"and", and allows a few typos depending on the length.
 */
export function isTextAnswerCorrect(input: string, accepted: string[]): boolean {
  const typed = answerForms(input);
  if (typed.every((t) => t.length === 0)) return false;
  return accepted.some((label) =>
    answerForms(label).some((target) =>
      target.length > 0 && typed.some((t) => t.length > 0 && editDistance(t, target) <= typoTolerance(Math.max(t.length, target.length))),
    ),
  );
}

/** Compact comparison forms of a label: with and without bracketed parts, with and without "the". */
function answerForms(value: string): string[] {
  const unify = (s: string) => ` ${s} `.replace(/ (und|and|n) /g, " ").trim();
  const strict = unify(normalizeKey(value));
  const loose = unify(normalizeKey(value.replace(/[()[\]]/g, " ")));
  const forms = new Set<string>();
  for (const form of [strict, loose]) {
    forms.add(form.replace(/ /g, ""));
    forms.add(form.replace(/^the /, "").replace(/ /g, ""));
  }
  return [...forms];
}

/** Short answers must be exact ("Muse" is not "Mus", "Hello" is not "Yellow"); longer ones may have typos. */
function typoTolerance(length: number): number {
  if (length <= 4) return 0;
  if (length <= 7) return 1;
  if (length <= 12) return 2;
  if (length <= 20) return 3;
  return 4;
}

/** Levenshtein distance where swapping two neighbouring letters counts as one typo. */
function editDistance(a: string, b: string): number {
  const rows = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) rows[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      rows[i][j] = Math.min(rows[i - 1][j] + 1, rows[i][j - 1] + 1, rows[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        rows[i][j] = Math.min(rows[i][j], rows[i - 2][j - 2] + 1);
      }
    }
  }
  return rows[a.length][b.length];
}
