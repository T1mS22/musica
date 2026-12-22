import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_SETTINGS, type Settings } from "../shared/protocol";

const SONGS = 23;
vi.mock("./deezer", () => ({
  getPlaylistTracks: async () =>
    Array.from({ length: SONGS }, (_, i) => ({
      id: i + 1,
      title: `Song ${i}`,
      title_short: `Song ${i}`,
      isrc: "",
      rank: i,
      link: "",
      preview: "x",
      artist: { id: i, name: `Artist ${i}` },
      album: { title: "" },
    })),
  getTrack: async () => ({ contributors: [] }),
  mapLimit: async (items: unknown[], _n: number, fn: (item: unknown) => Promise<unknown>) => Promise.all(items.map(fn)),
}));
vi.mock("./years", () => ({
  songKey: (t: { artistKey: string; titleKey: string }) => `${t.artistKey}|${t.titleKey}`,
  knownYear: () => 1990,
  lookupYears: async () => {},
}));

const { TimelineDeck } = await import("./game-setup");
const settings: Settings = {
  ...DEFAULT_SETTINGS,
  gameMode: "coop",
  difficulty: "hard",
  sources: [{ kind: "playlist", playlistId: 1, name: "P" }],
};

describe("TimelineDeck", () => {
  beforeEach(() => vi.clearAllMocks());

  it("hands out every song exactly once and then reports that it is empty", async () => {
    const deck = await TimelineDeck.load(settings);
    const ids: number[] = [];
    for (let i = 0; i < 2; i++) {
      const batch = await deck.take(10);
      expect(batch).toHaveLength(10);
      expect(deck.empty).toBe(false);
      ids.push(...batch.map((r) => r.track.id));
    }
    const rest = await deck.take(10);
    expect(rest).toHaveLength(3);
    expect(deck.empty).toBe(true);
    ids.push(...rest.map((r) => r.track.id));
    expect(new Set(ids).size).toBe(SONGS);
  });
});
