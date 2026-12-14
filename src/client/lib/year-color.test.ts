import { describe, expect, it } from "vitest";
import { yearHue } from "./year-color";

describe("yearHue", () => {
  it("runs from red in 1960 to violet in 2026", () => {
    expect(yearHue(1960)).toBe(0);
    expect(yearHue(2026)).toBe(285);
  });

  it("keeps years outside the range at the ends", () => {
    expect(yearHue(1944)).toBe(0);
    expect(yearHue(2030)).toBe(285);
  });

  it("rises with the year, so a sorted timeline is a rainbow", () => {
    for (let year = 1960; year < 2026; year++) expect(yearHue(year + 1)).toBeGreaterThanOrEqual(yearHue(year));
  });
});
