import { describe, expect, it } from "vitest";
import { buzzTime, firstBuzz, pickJudge } from "./buzzer";

describe("buzzTime", () => {
  it("believes the player within a second, never before the clip went on", () => {
    expect(buzzTime(4800, 5000, 0)).toBe(4800);
    expect(buzzTime(9000, 5000, 0)).toBe(5000);
    expect(buzzTime(10, 5000, 0)).toBe(4000);
    expect(buzzTime(4100, 5000, 4500)).toBe(4500);
    expect(buzzTime(NaN, 5000, 0)).toBe(5000);
  });
});

describe("firstBuzz", () => {
  it("takes the earliest press, not the first arrival", () => {
    expect(firstBuzz([{ playerId: "a", elapsedMs: 900 }, { playerId: "b", elapsedMs: 850 }])?.playerId).toBe("b");
    expect(firstBuzz([{ playerId: "a", elapsedMs: 900 }, { playerId: "b", elapsedMs: 900 }])?.playerId).toBe("a");
    expect(firstBuzz([])).toBeNull();
  });
});

describe("pickJudge", () => {
  const room = { buzzerId: "b", previousJudge: null, lockedOut: [], hostId: "h", connected: ["a", "b", "h"] };
  it("is the host unless the host buzzed", () => {
    expect(pickJudge(room)).toBe("h");
    expect(pickJudge({ ...room, buzzerId: "h" })).toBe("a");
  });
  it("prefers players who are out anyway", () => {
    expect(pickJudge({ ...room, lockedOut: ["a"] })).toBe("a");
    expect(pickJudge({ ...room, lockedOut: ["a", "h"] })).toBe("h");
    expect(pickJudge({ ...room, lockedOut: ["a", "h"], previousJudge: "a" })).toBe("a");
  });
  it("skips people who left and falls back to the player", () => {
    expect(pickJudge({ ...room, connected: ["a", "b"] })).toBe("a");
    expect(pickJudge({ ...room, connected: ["b"] })).toBe("b");
  });
});
