import { describe, expect, it } from "vitest";
import { computePoints, scoreAnswer } from "./scoring";

describe("computePoints", () => {
  it("gives 1000 for an instant correct answer", () => {
    expect(computePoints(true, 0, 20_000, 0)).toBe(1000);
  });

  it("falls linearly to 100 at the end of the clip", () => {
    expect(computePoints(true, 10_000, 20_000, 0)).toBe(550);
    expect(computePoints(true, 20_000, 20_000, 0)).toBe(100);
    expect(computePoints(true, 99_000, 20_000, 0)).toBe(100);
  });

  it("gives nothing for a wrong answer", () => {
    expect(computePoints(false, 0, 20_000, 5)).toBe(0);
  });

  it("adds 10 % per previous correct answer in a row, at most 50 %", () => {
    expect(computePoints(true, 0, 20_000, 1)).toBe(1100);
    expect(computePoints(true, 0, 20_000, 5)).toBe(1500);
    expect(computePoints(true, 0, 20_000, 12)).toBe(1500);
  });
});

describe("scoreAnswer", () => {
  it("reports the streak bonus separately", () => {
    // 5 s of a 10 s clip = 550 base points; a 5er-Serie adds 50 %.
    expect(scoreAnswer(true, 5000, 10_000, 5)).toEqual({ points: 825, bonus: 275 });
    expect(scoreAnswer(true, 2000, 10_000, 0)).toEqual({ points: 820, bonus: 0 });
    expect(scoreAnswer(false, 1000, 10_000, 5)).toEqual({ points: 0, bonus: 0 });
  });
});
