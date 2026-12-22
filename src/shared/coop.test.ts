import { describe, expect, it } from "vitest";
import { nextInTurn, placeForTeam } from "./coop";

const card = (year: number) => ({ id: year, title: `Song ${year}`, artist: "A", year, cover: "" });
const team = { cards: [card(1980), card(2000)], tokens: 2, lives: 3 };

describe("placeForTeam", () => {
  it("keeps a correctly placed card and all lives", () => {
    const r = placeForTeam(team, card(1990), { slot: 1, joker: false, named: false });
    expect(r.cards.map((c) => c.year)).toEqual([1980, 1990, 2000]);
    expect(r).toMatchObject({ correct: true, lives: 3, tokens: 2, lostLife: false, star: false });
  });
  it("gives a bonus point only if the card is right and someone named it", () => {
    expect(placeForTeam(team, card(1990), { slot: 1, joker: false, named: true })).toMatchObject({ star: true, tokens: 3 });
    expect(placeForTeam(team, card(1990), { slot: 0, joker: false, named: true })).toMatchObject({ star: false, tokens: 2 });
  });
  it("costs a life when wrong or not placed", () => {
    expect(placeForTeam(team, card(1990), { slot: 0, joker: false, named: false })).toMatchObject({ lives: 2, lostLife: true });
    const none = placeForTeam(team, card(1990), { slot: null, joker: true, named: false });
    expect(none).toMatchObject({ lives: 2, joker: false, tokens: 2 });
    expect(none.cards).toHaveLength(2);
  });
  it("lets a joker save the card at its right place", () => {
    const r = placeForTeam(team, card(1990), { slot: 0, joker: true, named: true });
    expect(r.cards.map((c) => c.year)).toEqual([1980, 1990, 2000]);
    expect(r).toMatchObject({ correct: false, joker: true, lives: 3, tokens: 0, star: false });
  });
  it("ignores a joker the team cannot pay", () => {
    expect(placeForTeam({ ...team, tokens: 1 }, card(1990), { slot: 0, joker: true, named: false })).toMatchObject({
      joker: false,
      lives: 2,
      tokens: 1,
    });
  });
  it("never runs out of unlimited lives", () => {
    expect(placeForTeam({ ...team, lives: null }, card(1990), { slot: 0, joker: false, named: false }).lives).toBeNull();
  });
});

describe("nextInTurn", () => {
  const order = [
    { id: "a", connected: true },
    { id: "b", connected: false },
    { id: "c", connected: true },
  ];
  it("goes around and skips players who are offline", () => {
    expect(nextInTurn(order, null)).toBe("a");
    expect(nextInTurn(order, "a")).toBe("c");
    expect(nextInTurn(order, "c")).toBe("a");
  });
  it("starts over if the last player is gone, and handles an empty room", () => {
    expect(nextInTurn(order, "x")).toBe("a");
    expect(nextInTurn([{ id: "a", connected: true }], "a")).toBe("a");
    expect(nextInTurn([], "a")).toBeNull();
  });
});
