/**
 * Curated categories built from Deezer's editorial playlists. Each category merges a few playlists
 * so a game has enough variety. The ids were looked up via the public Deezer search API.
 */

export interface Preset {
  id: string;
  name: string;
  playlists: number[];
  /** Christmas songs are the point here, so the Christmas filter does not apply. */
  festive?: boolean;
}

export interface PresetGroup {
  title: string;
  presets: Preset[];
}

export const PRESET_GROUPS: PresetGroup[] = [
  {
    title: "Hits",
    presets: [
      // Live chart plus the year's top list, so the live chart's seasonal songs don't dominate.
      { id: "top-de", name: "Top Deutschland", playlists: [1111143121, 15987937123] },
      { id: "top-world", name: "Top Global", playlists: [3155776842, 16015585243] },
    ],
  },
  {
    title: "Jahrzehnte",
    presets: [
      { id: "60s", name: "60er", playlists: [620264073] },
      { id: "70s", name: "70er", playlists: [1470022445, 8496467462] },
      { id: "80s", name: "80er", playlists: [867825522, 10457025082, 7347403884] },
      { id: "90s", name: "90er", playlists: [878989033, 10453961322, 3829647662] },
      { id: "00s", name: "2000er", playlists: [248297032, 10396822102, 8482790282] },
      { id: "10s", name: "2010er", playlists: [14917741483, 10396828062, 8490488142] },
      { id: "20s", name: "2020er", playlists: [13650084141, 14591664001] },
    ],
  },
  {
    title: "Deutsch",
    presets: [
      { id: "deutschrap", name: "Deutschrap", playlists: [10578289242] },
      { id: "deutschpop", name: "Deutschpop", playlists: [11242422704] },
      { id: "schlager", name: "Schlager", playlists: [8699026122] },
      { id: "ndw", name: "Neue Deutsche Welle", playlists: [6758361584] },
    ],
  },
  {
    title: "Saison",
    presets: [{ id: "xmas", name: "Weihnachten", playlists: [1055602641, 8454338222], festive: true }],
  },
];

const PRESETS = new Map(PRESET_GROUPS.flatMap((g) => g.presets).map((p) => [p.id, p]));

export function findPreset(id: string): Preset | undefined {
  return PRESETS.get(id);
}
