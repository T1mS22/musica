import { DatabaseSync } from "node:sqlite";
import { beforeEach, describe, expect, it } from "vitest";
import type { GameRecord } from "../shared/stats";
import { GroupStore } from "./group-store";

let store: GroupStore;
beforeEach(() => {
  const db = new DatabaseSync(":memory:");
  store = new GroupStore((query, ...params) => db.prepare(query).all(...params) as Record<string, unknown>[]);
  store.create("Freunde");
});

const song = (year: number | null, source: string, answers: GameRecord["rounds"][number]["answers"]) => ({
  title: `Song ${year}`, artist: "A", cover: "", link: "", year, source, kind: "artist" as const, answers,
});
const base: GameRecord = {
  endedAt: 1000, mode: "quiz", difficulty: "medium", answerMode: "choice", buzzer: false, lives: 3, cards: 0, end: null,
  sources: ["80er"], players: [], rounds: [],
};
const quiz = (a = "Tim", b = "Lena"): GameRecord => ({
  ...base,
  players: [
    { name: a, score: 1500, cards: 0, rank: 1 },
    { name: b, score: 700, cards: 0, rank: 2 },
  ],
  rounds: [
    song(1984, "80er", [
      { player: 0, correct: true, elapsedMs: 1200, named: false },
      { player: 1, correct: false, elapsedMs: 900, named: false },
    ]),
    song(1999, "90er", [
      { player: 0, correct: true, elapsedMs: 2500, named: false },
      { player: 1, correct: true, elapsedMs: 3000, named: false },
    ]),
  ],
});
const coop = (cards: number, lives = 3): GameRecord => ({
  ...base, mode: "coop", lives, cards, end: "lives",
  players: [{ name: "Tim", score: 0, cards: 0, rank: 1 }, { name: "Lena", score: 0, cards: 0, rank: 1 }],
  rounds: [song(2004, "2000er", [
    { player: 0, correct: true, elapsedMs: 100, named: false },
    { player: 1, correct: null, elapsedMs: 100, named: true },
  ])],
});

describe("GroupStore", () => {
  it("does not exist before it is created", () => {
    const db = new DatabaseSync(":memory:");
    expect(new GroupStore((q, ...p) => db.prepare(q).all(...p) as Record<string, unknown>[]).name()).toBeNull();
    expect(store.name()).toBe("Freunde");
  });

  it("adds up quiz results per player, decade and source", () => {
    store.save(quiz());
    store.save(quiz(" tim ", "LENA"));
    const { players, games, records } = store.overview();
    expect(players.map((p) => p.name)).toEqual(["Lena", "Tim"]);
    const [lena, tim] = players;
    expect(tim).toMatchObject({ games: 2, wins: 2, versusGames: 2, quiz: { correct: 4, total: 4 }, placed: { correct: 0, total: 0 } });
    expect(lena).toMatchObject({ wins: 0, quiz: { correct: 2, total: 4 } });
    expect(lena.byDecade).toEqual([
      { label: "80er", correct: 0, total: 2 },
      { label: "90er", correct: 2, total: 2 },
    ]);
    expect(games).toHaveLength(2);
    expect(records.score).toEqual([{ songs: 2, name: "Tim", value: 1500, endedAt: 1000 }]);
    expect(records.streak).toMatchObject({ name: "Tim", value: 2 });
    expect(records.fastest).toMatchObject({ name: "Tim", value: 1200 });
  });

  it("counts only the active player's placement in co-op games", () => {
    store.save(coop(5));
    const { players } = store.overview();
    expect(players.find((p) => p.name === "Tim")).toMatchObject({ wins: 0, versusGames: 0, placed: { correct: 1, total: 1 }, named: 0 });
    expect(players.find((p) => p.name === "Lena")).toMatchObject({ placed: { correct: 0, total: 0 }, named: 1, bySource: [] });
  });

  it("keeps co-op records per setting and ignores unlimited lives", () => {
    expect(store.save(coop(7))).toMatchObject({ previousBest: null, newRecord: true });
    expect(store.save(coop(7))).toMatchObject({ previousBest: 7, newRecord: false });
    expect(store.save(coop(9))).toMatchObject({ previousBest: 7, newRecord: true });
    expect(store.save(coop(4, 1))).toMatchObject({ previousBest: null, newRecord: true });
    expect(store.save(coop(99, 0))).toMatchObject({ previousBest: null, newRecord: false });
    expect(store.overview().records.coop.map((r) => [r.lives, r.cards])).toEqual([[3, 9], [1, 4]]);
  });

  it("keeps two players with the same name in one game apart", () => {
    store.save(quiz("Tim", "tim"));
    expect(store.overview().players.map((p) => p.name).sort()).toEqual(["Tim", "tim (2)"]);
  });

  it("merges two names, also for later games, but not people who played each other", () => {
    store.save(quiz("Tim", "Lena"));
    store.save(quiz("Timmy", "Max"));
    const id = (name: string) => store.overview().players.find((p) => p.name === name)!.id;
    expect(() => store.merge(id("Tim"), id("Lena"))).toThrow();
    store.merge(id("Timmy"), id("Tim"));
    store.save(quiz("timmy", "Max"));
    expect(store.overview().players.find((p) => p.name === "Tim")).toMatchObject({ games: 3, wins: 3 });
    expect(store.overview().players).toHaveLength(3);
  });

  it("shows a game in detail and deletes it with its names", () => {
    const { gameId } = store.save(quiz());
    store.save(quiz("Tim", "Max"));
    expect(store.game(gameId)?.rounds[0].answers).toEqual([
      { name: "Lena", correct: false, elapsedMs: 900, named: false },
      { name: "Tim", correct: true, elapsedMs: 1200, named: false },
    ]);
    store.deleteGame(gameId);
    expect(store.game(gameId)).toBeNull();
    expect(store.overview().players.map((p) => p.name)).toEqual(["Max", "Tim"]);
  });
});
