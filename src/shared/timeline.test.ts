import { describe, expect, it } from "vitest";
import { correctSlot, insertCard, isCorrectSlot } from "./timeline";

const cards = [{ year: 1975 }, { year: 1985 }, { year: 1985 }, { year: 2001 }];

describe("isCorrectSlot", () => {
  it("accepts the gap between an older and a newer song", () => {
    expect(isCorrectSlot(cards, 1, 1980)).toBe(true);
    expect(isCorrectSlot(cards, 0, 1960)).toBe(true);
    expect(isCorrectSlot(cards, 4, 2020)).toBe(true);
  });

  it("rejects gaps on the wrong side", () => {
    expect(isCorrectSlot(cards, 0, 1980)).toBe(false);
    expect(isCorrectSlot(cards, 4, 1999)).toBe(false);
    expect(isCorrectSlot(cards, 3, 2005)).toBe(false);
  });

  it("lets a song of the same year go before or after it", () => {
    expect(isCorrectSlot(cards, 0, 1975)).toBe(true);
    expect(isCorrectSlot(cards, 1, 1975)).toBe(true);
    expect(isCorrectSlot(cards, 1, 1985)).toBe(true);
    expect(isCorrectSlot(cards, 2, 1985)).toBe(true);
    expect(isCorrectSlot(cards, 3, 1985)).toBe(true);
    expect(isCorrectSlot(cards, 4, 1985)).toBe(false);
  });

  it("accepts any song in an empty timeline and rejects invalid slots", () => {
    expect(isCorrectSlot([], 0, 1990)).toBe(true);
    expect(isCorrectSlot(cards, -1, 1990)).toBe(false);
    expect(isCorrectSlot(cards, 5, 1990)).toBe(false);
    expect(isCorrectSlot(cards, 1.5, 1990)).toBe(false);
  });
});

describe("insertCard", () => {
  it("inserts at the chosen slot when it is right", () => {
    expect(insertCard(cards, { year: 1985 }, 1).map((c) => c.year)).toEqual([1975, 1985, 1985, 1985, 2001]);
    expect(correctSlot(cards, 1990)).toBe(3);
  });

  it("moves a wrongly placed card to where it belongs", () => {
    expect(insertCard(cards, { year: 1990 }, 0).map((c) => c.year)).toEqual([1975, 1985, 1985, 1990, 2001]);
    expect(insertCard(cards, { year: 1950 }, 4).map((c) => c.year)).toEqual([1950, 1975, 1985, 1985, 2001]);
  });
});
