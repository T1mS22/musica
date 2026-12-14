import { describe, expect, it } from "vitest";
import { normalizeKey } from "../shared/text";
import type { DeezerTrack } from "./deezer";
import { buildOptions, buildPool, filterByDifficulty, pickKinds, pickOffset, pickTracksMixed, type QuizTrack } from "./questions";

/** Deterministic random numbers for repeatable tests. */
function rng(seed = 42) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let nextId = 1;
function track(artist: string, title: string, rank: number, preview = "https://x/p.mp3"): DeezerTrack {
  const id = nextId++;
  return {
    id,
    title,
    title_short: title,
    rank,
    preview,
    link: `https://deezer.com/track/${id}`,
    artist: { id: artist.length * 1000 + artist.charCodeAt(0), name: artist },
    album: { id, title: `${title} Album` },
  };
}

function samplePool(): QuizTrack[] {
  const raw: DeezerTrack[] = [];
  for (let a = 0; a < 12; a++) {
    for (let s = 0; s < 4; s++) raw.push(track(`Artist ${a}`, `Song ${a}-${s}`, 1_000_000 - a * 50_000 - s * 10_000));
  }
  return buildPool(raw);
}

describe("buildPool", () => {
  it("drops tracks without preview and duplicate versions", () => {
    const pool = buildPool([
      track("A", "Hit", 100),
      track("A", "Hit (Remastered)", 200),
      track("A", "No Preview", 300, ""),
      track("B", "Other", 50),
    ]);
    expect(pool.map((t) => t.title).sort()).toEqual(["Hit (Remastered)", "Other"]);
  });
});

describe("filterByDifficulty", () => {
  it("uses popular tracks for easy and less popular ones for hard", () => {
    const pool = samplePool();
    const easy = filterByDifficulty(pool, "easy", 5);
    const hard = filterByDifficulty(pool, "hard", 5);
    const avg = (ts: QuizTrack[]) => ts.reduce((s, t) => s + t.rank, 0) / ts.length;
    expect(avg(easy)).toBeGreaterThan(avg(hard));
  });

  it("falls back to the whole pool when the band is too small", () => {
    const pool = samplePool();
    expect(filterByDifficulty(pool, "easy", 40)).toHaveLength(pool.length);
  });
});

describe("pickTracksMixed", () => {
  it("picks distinct tracks with at most two per artist", () => {
    const picked = pickTracksMixed([samplePool()], 20, rng()).map((p) => p.track);
    expect(new Set(picked.map((t) => t.id)).size).toBe(20);
    const perArtist = new Map<string, number>();
    for (const t of picked) perArtist.set(t.artistKey, (perArtist.get(t.artistKey) ?? 0) + 1);
    expect(Math.max(...perArtist.values())).toBeLessThanOrEqual(2);
  });

  it("takes about the same number of songs from every source", () => {
    const pool = samplePool();
    const groups = [pool.slice(0, 16), pool.slice(16, 32), pool.slice(32)];
    for (let seed = 1; seed < 20; seed++) {
      const picked = pickTracksMixed(groups, 10, rng(seed));
      const counts = [0, 1, 2].map((g) => picked.filter((p) => p.group === g).length);
      expect(picked).toHaveLength(10);
      expect(Math.max(...counts) - Math.min(...counts)).toBeLessThanOrEqual(1);
    }
  });

  it("never picks the same song twice when sources overlap", () => {
    const pool = samplePool();
    const picked = pickTracksMixed([pool, pool], 30, rng());
    expect(new Set(picked.map((p) => p.track.id)).size).toBe(picked.length);
  });

  it("keeps filling from the other sources when one runs out", () => {
    const pool = samplePool();
    const picked = pickTracksMixed([pool.slice(0, 2), pool.slice(2)], 10, rng());
    expect(picked).toHaveLength(10);
    expect(picked.filter((p) => p.group === 0)).toHaveLength(2);
  });
});

describe("pickKinds", () => {
  it("returns only the chosen kind for fixed modes", () => {
    expect(new Set(pickKinds(10, "artist", rng()))).toEqual(new Set(["artist"]));
    expect(new Set(pickKinds(10, "title", rng()))).toEqual(new Set(["title"]));
  });

  it("never repeats the same kind more than three times in mixed mode", () => {
    for (let seed = 1; seed < 50; seed++) {
      const kinds = pickKinds(20, "mixed", rng(seed)).join(",");
      expect(kinds).not.toMatch(/(artist,){3}artist|(title,){3}title/);
    }
  });
});

describe("pickOffset", () => {
  it("starts at 0 on easy and stays inside the preview otherwise", () => {
    expect(pickOffset("easy", 10, rng())).toBe(0);
    expect(pickOffset("hard", 30, rng())).toBe(0);
    for (let seed = 1; seed < 30; seed++) {
      const offset = pickOffset("medium", 20, rng(seed));
      expect(offset).toBeGreaterThanOrEqual(0);
      expect(offset).toBeLessThanOrEqual(10);
    }
  });
});

describe("buildOptions", () => {
  const pool = samplePool();
  const target = pool[5];

  it.each(["easy", "medium", "hard"] as const)("builds 4 distinct options with one correct (%s)", (difficulty) => {
    for (const kind of ["artist", "title"] as const) {
      const { options, correctIndex } = buildOptions({ kind, track: target, pool, difficulty, similar: [], rng: rng() });
      expect(options).toHaveLength(4);
      expect(new Set(options.map(normalizeKey)).size).toBe(4);
      expect(options[correctIndex]).toBe(kind === "artist" ? target.artist : target.title);
    }
  });

  it("prefers similar artists on hard", () => {
    const similar = ["Similar One", "Similar Two", "Similar Three"];
    const { options } = buildOptions({ kind: "artist", track: target, pool, difficulty: "hard", similar, rng: rng() });
    expect(options.filter((o) => similar.includes(o))).toHaveLength(3);
  });

  it("never offers excluded names such as credited contributors", () => {
    const similar = ["Similar One", "Similar Two", "Similar Three", "Similar Four"];
    const { options } = buildOptions({
      kind: "artist",
      track: target,
      pool,
      difficulty: "hard",
      similar,
      exclude: ["Similar One", "similar two"],
      rng: rng(),
    });
    expect(options).not.toContain("Similar One");
    expect(options).not.toContain("Similar Two");
  });

  it("does not offer a featured artist as a wrong answer", () => {
    const feat = buildPool([track("Main", "Duet (with Guest)", 900), track("Guest", "Solo", 800), track("X", "Y", 700), track("Z", "W", 600), track("Q", "R", 500)]);
    const duet = feat.find((t) => t.artist === "Main")!;
    expect(duet.title).toBe("Duet");
    const { options } = buildOptions({ kind: "artist", track: duet, pool: feat, difficulty: "medium", similar: [], rng: rng() });
    expect(options).not.toContain("Guest");
  });
});
