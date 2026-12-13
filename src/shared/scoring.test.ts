import { describe, expect, it } from "vitest";
import { computePoints } from "./scoring";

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
