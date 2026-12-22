import type { AnswerMode, Difficulty, GameMode, QuestionKind, QuestionMode, Source } from "../../shared/protocol";

export const GAME_MODE_LABELS: Record<GameMode, { label: string; hint: string }> = {
  quiz: { label: "Quiz", hint: "Interpret oder Titel erraten, wer schneller ist, bekommt mehr Punkte" },
  timeline: {
    label: "Zeitstrahl",
    hint: "Jeden Song nach Erscheinungsjahr in deinen Zeitstrahl einordnen. Wer zuerst genug Karten hat, gewinnt.",
  },
  coop: {
    label: "Gemeinsam",
    hint: "Alle bauen reihum an einem Zeitstrahl. Wie viele Karten schafft ihr, bevor die Leben weg sind?",
  },
};

export const GAME_MODE_ICONS: Record<GameMode, string> = { quiz: "🎤", timeline: "📅", coop: "🤝" };

export const DIFFICULTY_LABELS: Record<Difficulty, { label: string; hint: string }> = {
  easy: { label: "Leicht", hint: "Große Hits, Clip ab Anfang der Vorschau" },
  medium: { label: "Mittel", hint: "Bekannte Songs, zufällige Stelle" },
  hard: { label: "Schwer", hint: "Auch Albumtracks, ähnliche falsche Antworten" },
};

export const MODE_LABELS: Record<QuestionMode, string> = {
  mixed: "Gemischt",
  artist: "Nur Interpret",
  title: "Nur Titel",
};

export const ANSWER_LABELS: Record<AnswerMode, { label: string; hint: string }> = {
  choice: { label: "Auswahl", hint: "Vier Antworten zur Wahl" },
  text: { label: "Freitext", hint: "Selbst eintippen, kleine Tippfehler sind okay" },
  oral: { label: "Mündlich", hint: "Laut sagen, jemand anderes bestätigt die Antwort und ist dafür in der Runde raus" },
};

export const QUESTION_LABELS: Record<QuestionKind, string> = {
  artist: "Wer singt das?",
  title: "Wie heißt der Song?",
};

export function sourceLabel(source: Source): string {
  if (source.kind === "playlist") return source.name || `Playlist ${source.playlistId}`;
  return source.name || "Genre";
}

/** Option colors, inspired by classic quiz shows; index matches keyboard keys 1–4. */
export const OPTION_STYLES = [
  { badge: "bg-pink-500", ring: "border-pink-400/60", glow: "hover:shadow-pink-500/20" },
  { badge: "bg-amber-400 text-black", ring: "border-amber-300/60", glow: "hover:shadow-amber-400/20" },
  { badge: "bg-emerald-400 text-black", ring: "border-emerald-300/60", glow: "hover:shadow-emerald-400/20" },
  { badge: "bg-sky-400 text-black", ring: "border-sky-300/60", glow: "hover:shadow-sky-400/20" },
] as const;

export function formatSeconds(ms: number): string {
  return `${(ms / 1000).toFixed(1).replace(".", ",")} s`;
}

export const cardCount = (n: number) => `${n} ${n === 1 ? "Karte" : "Karten"}`;
export const songCount = (n: number) => `${n} ${n === 1 ? "Song" : "Songs"}`;
