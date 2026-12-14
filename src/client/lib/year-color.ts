/**
 * Every year has a fixed color on a rainbow, from red (1960 and earlier) to violet (2026 and
 * later). The color does not depend on the timeline, so a timeline that spans the decades and is
 * in order shows the whole spectrum.
 */
const FIRST_YEAR = 1960;
const LAST_YEAR = 2026;
/** Hue of the last year; stops at violet instead of going round to red again. */
const LAST_HUE = 285;

export function yearHue(year: number): number {
  const t = Math.min(1, Math.max(0, (year - FIRST_YEAR) / (LAST_YEAR - FIRST_YEAR)));
  return Math.round(t * LAST_HUE);
}

/** Text color for the year on the dark background. */
export function yearColor(year: number): string {
  return `hsl(${yearHue(year)} 90% 68%)`;
}

/** Border and background tint for a card of this year. */
export function yearTint(year: number): string {
  const hue = yearHue(year);
  return `border-color: hsl(${hue} 85% 60% / 0.55); background-color: hsl(${hue} 85% 55% / 0.1);`;
}
