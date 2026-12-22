/**
 * One Durable Object per game room. Holds the players and the game state in memory,
 * runs the round timers and is the only place that knows the correct answers.
 */
import { Server, type Connection, type ConnectionContext, type WSMessage } from "partyserver";
import { BUZZ_WINDOW_MS, buzzTime, firstBuzz, pickJudge, type Buzz } from "./buzzer";
import { nextInTurn, placeForTeam } from "../shared/coop";
import {
  DEFAULT_SETTINGS,
  JOKER_COST,
  REVEAL_MS,
  sanitizeName,
  sanitizeSettings,
  type ClientMessage,
  type CoopEnd,
  type CoopReveal,
  type CoopState,
  type Guess,
  type Phase,
  type PlayerResult,
  type PublicState,
  type RevealInfo,
  type RoundInfo,
  type ServerMessage,
  type Settings,
} from "../shared/protocol";
import { groupTag } from "../shared/group-tag";
import { GROUP_ID, type GameRecord } from "../shared/stats";
import { scoreAnswer } from "../shared/scoring";
import { isTextAnswerCorrect, MAX_TEXT_ANSWER_LENGTH } from "../shared/text";
import { insertCard, isCorrectSlot, type TimelineCard } from "../shared/timeline";
import { prepareRounds, prepareTimeline, SetupError, TimelineDeck, toCard, type PreparedRound } from "./game-setup";
import { freshPreview } from "./preview";

/** Time between announcing a round and the clip starting, so every client can preload the audio. */
const LEAD_MS = 3000;
/** Extra time after the clip ends for late audio starts and network delay. */
const GRACE_MS = 2000;
/** Short pause once everyone has answered, so the last click is visible. */
const ALL_ANSWERED_DELAY_MS = 700;
/** Buzzer: time to answer; typing takes longer, and a spoken answer also has to be judged. */
const BUZZ_ANSWER_MS = { choice: 8000, text: 15_000, oral: 20_000 };
/** Buzzer: pause between a wrong answer and the song going on. */
const BUZZ_RESUME_MS = 1200;
/** Buzzer: after the clip there is still time to press the button. */
const BUZZ_AFTER_CLIP_MS = 5000;
/** Co-op mode: once the song is placed, the others have this long to finish typing its name. */
const COOP_CLOSING_MS = 6000;
/** Co-op mode: songs loaded at the start, and when and how many are loaded during the game. */
const COOP_FIRST_SONGS = 10;
const COOP_REFILL_BELOW = 6;
const COOP_REFILL_SONGS = 10;
/** Co-op mode: fewer songs than this are not worth a game. */
const COOP_MIN_SONGS = 6;

interface Player {
  id: string;
  name: string;
  score: number;
  streak: number;
  /** Timeline mode: the player's timeline, oldest song first. */
  cards: TimelineCard[];
  /** Timeline mode: bonus points for naming songs, spent on jokers. */
  tokens: number;
  connections: Set<string>;
  joinedAt: number;
}

interface Answer {
  choice: number | null;
  /** The typed answer in the quiz. */
  text: string | null;
  /** Timeline mode: the optional guess for the bonus point. */
  guess: { artist: string; title: string } | null;
  slot: number | null;
  joker: boolean;
  elapsedMs: number;
  /** Spoken answers: what the judge said. */
  judged?: boolean;
}

/** What the group's statistics need to know about a round. */
interface LoggedRound extends Omit<GameRecord["rounds"][number], "answers"> {
  answers: { playerId: string; correct: boolean | null; elapsedMs: number | null; named: boolean }[];
}

interface ConnState {
  /** Empty for a shared screen. */
  playerId: string;
}

export class Room extends Server<Env> {
  static options = { hibernate: false };

  private phase: Phase = "lobby";
  private hostId: string | null = null;
  private players = new Map<string, Player>();
  /** TV mode: connections of shared screens. They watch and play the music, but are not players. */
  private screens = new Set<string>();
  /** Stays set during a game if the screen drops out, so the phones do not suddenly make noise. */
  private tv = false;
  private settings: Settings = DEFAULT_SETTINGS;
  private rounds: PreparedRound[] = [];
  /** Timeline mode: start cards left for players who join during the game. */
  private startCards: TimelineCard[] = [];
  /** Co-op mode: the team, and the songs still to come. */
  private coop: CoopState | null = null;
  private deck: TimelineDeck | null = null;
  private refill: Promise<void> | null = null;
  private roundIndex = -1;
  private round: RoundInfo | null = null;
  private answers = new Map<string, Answer>();
  /** Buzzer: presses that arrived within the current comparison window. */
  private buzzes: Buzz[] = [];
  private reveal: RevealInfo | null = null;
  private history: RevealInfo[] = [];
  private log: LoggedRound[] = [];
  /** Where finished games are saved. The id is a secret and must never be broadcast. */
  private group: { id: string; name: string; tag: string } | null = null;
  private saved: PublicState["saved"] = null;
  private message: PublicState["message"] = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  /** Incremented whenever a game starts or is aborted, so stale async work can tell it is outdated. */
  private gameToken = 0;

  onConnect(conn: Connection<ConnState>, ctx: ConnectionContext) {
    const url = new URL(ctx.request.url);
    if (url.searchParams.get("role") === "screen") {
      conn.setState({ playerId: "" });
      this.screens.add(conn.id);
      this.tv = true;
      this.broadcastState();
      return;
    }
    const playerId = (url.searchParams.get("pid") ?? "").slice(0, 64);
    const name = sanitizeName(url.searchParams.get("name"));
    if (!/^[a-zA-Z0-9_-]{8,64}$/.test(playerId) || !name) {
      conn.close(4000, "Ungültiger Spieler");
      return;
    }
    conn.setState({ playerId });

    let player = this.players.get(playerId);
    if (!player) {
      player = {
        id: playerId,
        name,
        score: 0,
        streak: 0,
        cards: [],
        tokens: 0,
        connections: new Set(),
        joinedAt: Date.now(),
      };
      this.players.set(playerId, player);
      if (this.phase === "playing" || this.phase === "reveal") this.dealStartCard(player);
    }
    player.name = name;
    player.connections.add(conn.id);
    if (!this.hostId || !this.isConnected(this.hostId)) this.hostId = playerId;
    this.broadcastState();
    if (this.round?.buzzer?.judgeId === playerId) this.sendSolution();
  }

  onClose(conn: Connection<ConnState>) {
    if (this.screens.delete(conn.id)) {
      if (this.phase === "lobby") this.tv = this.screens.size > 0;
      this.broadcastState();
      return;
    }
    const playerId = conn.state?.playerId;
    const player = playerId ? this.players.get(playerId) : undefined;
    if (!player) return;
    player.connections.delete(conn.id);
    if (player.connections.size > 0) return;

    // In the lobby a player who leaves is gone; during a game they keep their score for a reconnect.
    if (this.phase === "lobby") this.players.delete(player.id);
    if (this.hostId === player.id) this.hostId = this.firstConnectedPlayerId();

    if (!this.hostId) {
      this.resetToLobby();
      this.group = null;
      this.players.clear();
      this.broadcastState();
      return;
    }
    if (this.phase === "playing") {
      // The song goes to the next player if the one whose turn it is leaves before placing it.
      if (this.coop?.activeId === player.id && !this.answers.has(player.id)) {
        this.coop = { ...this.coop, activeId: this.nextActive(player.id), placing: null };
        if (this.coop.activeId) this.answers.delete(this.coop.activeId);
      }
      if (this.round?.buzzer) this.buzzerPlayerLeft(player.id);
      else this.maybeEndRoundEarly();
    }
    this.broadcastState();
  }

  async onMessage(conn: Connection<ConnState>, raw: WSMessage) {
    if (typeof raw !== "string") return;
    let msg: ClientMessage;
    try {
      msg = JSON.parse(raw) as ClientMessage;
    } catch {
      return;
    }
    if (msg.type === "ping") {
      this.send(conn, { type: "pong", t: msg.t, serverNow: Date.now() });
      return;
    }
    const playerId = conn.state?.playerId;
    const player = playerId ? this.players.get(playerId) : undefined;
    if (!player) return;
    const isHost = player.id === this.hostId;

    switch (msg.type) {
      case "rename": {
        const name = sanitizeName(msg.name);
        if (name) player.name = name;
        break;
      }
      case "updateSettings":
        if (!isHost || this.phase !== "lobby") return;
        this.settings = sanitizeSettings(msg.settings, this.settings);
        this.message = null;
        break;
      case "setGroup":
        if (isHost && this.phase === "lobby") await this.setGroup(msg.groupId);
        return;
      case "start":
        if (isHost && (this.phase === "lobby" || this.phase === "finished")) await this.startGame();
        return;
      case "rematch":
        if (isHost && this.phase === "finished") await this.startGame();
        return;
      case "toLobby":
        if (!isHost) return;
        this.resetToLobby();
        break;
      case "answer":
        this.handleAnswer(player, msg);
        return;
      case "buzz":
        this.handleBuzz(player, msg);
        return;
      case "judge":
        this.handleJudge(player, msg);
        return;
      case "place":
        this.handlePlace(player, msg);
        return;
      case "endGame":
        if (isHost && this.coop && (this.phase === "playing" || this.phase === "reveal")) this.finishGame("host");
        return;
      case "next":
        if (isHost && this.phase === "reveal") await this.advance();
        return;
      default:
        return;
    }
    this.broadcastState();
  }

  // ---- game flow -------------------------------------------------------------------------

  private async setGroup(id: string | null) {
    this.message = null;
    if (!id) {
      this.group = null;
    } else {
      const valid = typeof id === "string" && GROUP_ID.test(id);
      const name = valid ? await this.groupStub(id).getName().catch(() => null) : null;
      if (name === null || !valid) this.message = { kind: "error", text: "Diese Gruppe gibt es nicht." };
      else this.group = { id, name, tag: await groupTag(id) };
    }
    this.broadcastState();
  }

  private groupStub(id: string) {
    const groups = this.ctx.exports.Group;
    return groups.get(groups.idFromName(id));
  }

  private async startGame() {
    const token = ++this.gameToken;
    this.clearTimer();
    this.phase = "loading";
    this.message = { kind: "info", text: "Songs werden geladen …" };
    this.round = null;
    this.reveal = null;
    this.history = [];
    this.log = [];
    this.saved = null;
    this.clearTeam();
    for (const p of this.players.values()) this.resetPlayer(p);
    // Players who left during the last game are dropped now.
    for (const [id, p] of this.players) if (p.connections.size === 0) this.players.delete(id);
    this.broadcastState();

    const onProgress = (text: string) => {
      if (token !== this.gameToken) return;
      this.message = { kind: "info", text };
      this.broadcastState();
    };

    try {
      if (this.settings.gameMode === "coop") {
        const deck = await TimelineDeck.load(this.settings);
        const [first, ...rounds] = await deck.take(COOP_FIRST_SONGS + 1, onProgress);
        const best = await this.coopBest();
        if (token !== this.gameToken) return;
        if (rounds.length < COOP_MIN_SONGS) {
          throw new SetupError(
            "Zu wenige Songs mit gesichertem Erscheinungsjahr. Nimm eine Kategorie dazu, z. B. ein Jahrzehnt.",
          );
        }
        this.deck = deck;
        this.rounds = rounds;
        this.coop = {
          cards: [toCard(first.track, first.year ?? 0)],
          tokens: 0,
          lives: this.settings.lives || null,
          activeId: null,
          placing: null,
          closesAt: null,
          ended: null,
          best,
        };
      } else if (this.settings.gameMode === "timeline") {
        const setup = await prepareTimeline(this.settings, this.players.size, onProgress);
        if (token !== this.gameToken) return;
        this.rounds = setup.rounds;
        this.startCards = setup.startCards;
        for (const p of this.players.values()) this.dealStartCard(p);
      } else {
        const rounds = await prepareRounds(this.settings);
        if (token !== this.gameToken) return;
        this.rounds = rounds;
      }
      if (this.rounds.length === 0) throw new SetupError("Es konnten keine Fragen erstellt werden.");
      await this.refreshPreview(0);
      if (token !== this.gameToken) return;
      this.message = null;
      this.startRound(0);
    } catch (err) {
      if (token !== this.gameToken) return;
      this.phase = "lobby";
      const text = err instanceof Error ? err.message : "Unbekannter Fehler";
      this.message = { kind: "error", text: `Spiel konnte nicht starten: ${text}` };
      this.broadcastState();
    }
  }

  private startRound(index: number) {
    const prepared = this.rounds[index];
    this.roundIndex = index;
    this.answers.clear();
    this.reveal = null;
    this.phase = "playing";
    const timeline = this.settings.gameMode !== "quiz";
    if (this.coop) {
      this.coop = { ...this.coop, activeId: this.nextActive(this.coop.activeId), placing: null, closesAt: null };
    }
    const startAt = Date.now() + LEAD_MS;
    const buzzer = this.settings.gameMode === "quiz" && this.settings.buzzer;
    this.buzzes = [];
    this.round = {
      mode: this.settings.gameMode,
      index,
      total: this.coop ? 0 : this.rounds.length,
      kind: prepared.question.kind,
      answerMode: timeline ? "text" : this.settings.answerMode,
      options: prepared.question.options,
      previewUrl: prepared.track.preview,
      startAt,
      clipMs: this.settings.clipSeconds * 1000,
      offsetSec: prepared.question.offsetSec,
      buzzer: buzzer ? { playerId: null, until: null, judgeId: null, lockedOut: [], playedMs: 0, runningSince: startAt } : null,
    };
    this.setTimer(() => this.endRound(), LEAD_MS + this.round.clipMs + (buzzer ? BUZZ_AFTER_CLIP_MS : GRACE_MS));
    this.broadcastState();
  }

  private handleAnswer(player: Player, msg: Extract<ClientMessage, { type: "answer" }>) {
    const round = this.round;
    if (this.phase !== "playing" || !round || msg.round !== round.index) return;
    if (this.answers.has(player.id)) return;
    if (round.buzzer && (round.buzzer.playerId !== player.id || round.answerMode === "oral")) return;
    let choice: number | null = null;
    let text: string | null = null;
    let slot: number | null = null;
    let joker = false;
    let guess: Answer["guess"] = null;
    if (round.mode !== "quiz") {
      // In co-op mode only the player whose turn it is places the song; the others may name it.
      const places = !this.coop || this.coop.activeId === player.id;
      if (places) {
        const cards = this.coop?.cards ?? player.cards;
        if (!Number.isInteger(msg.slot) || msg.slot! < 0 || msg.slot! > cards.length) return;
        slot = msg.slot!;
        joker = msg.joker === true && (this.coop?.tokens ?? player.tokens) >= JOKER_COST;
      }
      const artist = typeof msg.artist === "string" ? cleanText(msg.artist) : "";
      const title = typeof msg.title === "string" ? cleanText(msg.title) : "";
      if (artist || title) guess = { artist, title };
    } else if (round.answerMode === "text") {
      if (typeof msg.text !== "string") return;
      text = cleanText(msg.text);
      if (!text) return;
    } else {
      if (!Number.isInteger(msg.choice) || msg.choice! < 0 || msg.choice! >= round.options.length) return;
      choice = msg.choice!;
    }

    if (round.buzzer) {
      this.finishBuzz({ choice, text, guess, slot, joker, elapsedMs: round.buzzer.playedMs });
      return;
    }

    const serverElapsed = Date.now() - round.startAt;
    if (serverElapsed < 0) return;
    // The client measures from its own audio start, which is fairer with network delay.
    // It may never claim to be faster than 0 or slower than the server saw.
    const clientElapsed = Number.isFinite(msg.elapsedMs) ? msg.elapsedMs : serverElapsed;
    const elapsedMs = Math.round(Math.min(Math.max(clientElapsed, 0), serverElapsed, round.clipMs));
    this.answers.set(player.id, { choice, text, guess, slot, joker, elapsedMs });
    if (this.coop?.activeId === player.id) {
      const roundEnd = round.startAt + round.clipMs + GRACE_MS;
      const closesAt = Math.min(Date.now() + COOP_CLOSING_MS, roundEnd);
      this.coop = { ...this.coop, placing: slot, closesAt };
      this.setTimer(() => this.endRound(), closesAt - Date.now());
    }
    this.broadcastState();
    this.maybeEndRoundEarly();
  }

  // ---- buzzer ------------------------------------------------------------------------------

  private handleBuzz(player: Player, msg: Extract<ClientMessage, { type: "buzz" }>) {
    const round = this.round;
    const buzzer = round?.buzzer;
    if (this.phase !== "playing" || !round || !buzzer || msg.round !== round.index) return;
    if (buzzer.playerId || buzzer.runningSince === null || buzzer.lockedOut.includes(player.id)) return;
    // A client clock that is slightly ahead must not lose the press.
    const sinceStart = Math.max(0, Date.now() - buzzer.runningSince);
    if (Date.now() < buzzer.runningSince - 300 || this.buzzes.some((b) => b.playerId === player.id)) return;
    const elapsedMs = buzzTime(msg.elapsedMs, buzzer.playedMs + sinceStart, buzzer.playedMs);
    this.buzzes.push({ playerId: player.id, elapsedMs });
    // Wait a moment: someone with a slower connection may have pressed earlier.
    if (this.buzzes.length === 1) this.setTimer(() => this.resolveBuzz(), BUZZ_WINDOW_MS);
  }

  private resolveBuzz() {
    const round = this.round;
    const first = firstBuzz(this.buzzes.filter((b) => this.isConnected(b.playerId)));
    this.buzzes = [];
    if (this.phase !== "playing" || !round?.buzzer) return;
    if (!first) {
      this.resumeClip();
      return;
    }
    const answerMs = BUZZ_ANSWER_MS[round.answerMode];
    const buzzer = {
      ...round.buzzer,
      playerId: first.playerId,
      until: Date.now() + answerMs,
      playedMs: Math.min(first.elapsedMs, round.clipMs),
      runningSince: null,
    };
    this.round = { ...round, buzzer };
    if (round.answerMode === "oral") this.appointJudge();
    this.setTimer(() => this.finishBuzz(null), answerMs + ALL_ANSWERED_DELAY_MS);
    this.broadcastState();
    this.sendSolution();
  }

  private appointJudge() {
    const round = this.round;
    if (!round?.buzzer?.playerId) return;
    const { playerId, judgeId, lockedOut } = round.buzzer;
    const connected = [...this.players.keys()].filter((id) => this.isConnected(id));
    const judge = pickJudge({ buzzerId: playerId, previousJudge: judgeId, lockedOut, hostId: this.hostId, connected });
    const out = judge && judge !== playerId && !lockedOut.includes(judge) ? [...lockedOut, judge] : lockedOut;
    this.round = { ...round, buzzer: { ...round.buzzer, judgeId: judge, lockedOut: out } };
  }

  /** Tells the judge, and nobody else, what the right answer is. */
  private sendSolution() {
    const buzzer = this.round?.buzzer;
    const track = this.rounds[this.roundIndex]?.track;
    if (!buzzer?.playerId || !buzzer.judgeId || !track) return;
    const connections = this.players.get(buzzer.judgeId)?.connections ?? new Set();
    for (const conn of this.getConnections()) {
      if (!connections.has(conn.id)) continue;
      this.send(conn, { type: "solution", round: this.roundIndex, title: track.title, artist: track.artist });
    }
  }

  private handleJudge(player: Player, msg: Extract<ClientMessage, { type: "judge" }>) {
    const round = this.round;
    if (this.phase !== "playing" || !round?.buzzer?.playerId || msg.round !== round.index) return;
    if (round.buzzer.judgeId !== player.id || typeof msg.correct !== "boolean") return;
    const elapsedMs = round.buzzer.playedMs;
    this.finishBuzz({ choice: null, text: null, guess: null, slot: null, joker: false, elapsedMs, judged: msg.correct });
  }

  /** The player who buzzed has answered; null if they ran out of time or left. */
  private finishBuzz(answer: Answer | null) {
    const round = this.round;
    const prepared = this.rounds[this.roundIndex];
    if (this.phase !== "playing" || !round?.buzzer?.playerId || !prepared) return;
    const { playerId, lockedOut, playedMs } = round.buzzer;
    const given = answer ?? { choice: null, text: null, guess: null, slot: null, joker: false, elapsedMs: playedMs };
    this.answers.set(playerId, given);
    const out = lockedOut.includes(playerId) ? lockedOut : [...lockedOut, playerId];
    this.round = { ...round, buzzer: { ...round.buzzer, playerId: null, until: null, lockedOut: out } };
    if (isAnswerCorrect(given, round, prepared)) this.endRound();
    else this.resumeClip();
  }

  /** The song goes on for everyone who is still in, or the round ends if nobody is. */
  private resumeClip() {
    const round = this.round;
    if (!round?.buzzer) return;
    const { lockedOut, playedMs, runningSince } = round.buzzer;
    if (![...this.players.keys()].some((id) => this.isConnected(id) && !lockedOut.includes(id))) {
      this.endRound();
      return;
    }
    const since = runningSince ?? Date.now() + BUZZ_RESUME_MS;
    this.round = { ...round, buzzer: { ...round.buzzer, runningSince: since } };
    const endsAt = since + round.clipMs - playedMs + BUZZ_AFTER_CLIP_MS;
    this.setTimer(() => this.endRound(), Math.max(0, endsAt - Date.now()));
    this.broadcastState();
  }

  private buzzerPlayerLeft(id: string) {
    const buzzer = this.round?.buzzer;
    if (!buzzer) return;
    if (buzzer.playerId === id) {
      this.finishBuzz(null);
    } else if (buzzer.playerId && buzzer.judgeId === id) {
      this.appointJudge();
      this.sendSolution();
    } else if (!buzzer.playerId && this.buzzes.length === 0) {
      this.resumeClip();
    }
  }

  /** Co-op mode: shows everyone where the active player holds the song. */
  private handlePlace(player: Player, msg: Extract<ClientMessage, { type: "place" }>) {
    const round = this.round;
    if (!this.coop || this.phase !== "playing" || !round || msg.round !== round.index) return;
    if (this.coop.activeId !== player.id || this.answers.has(player.id)) return;
    const slot = msg.slot;
    if (slot !== null && (!Number.isInteger(slot) || slot < 0 || slot > this.coop.cards.length)) return;
    this.coop = { ...this.coop, placing: slot };
    // Sent on its own: the full state would be a lot of data for every step of a drag.
    this.broadcast(JSON.stringify({ type: "placing", round: round.index, slot } satisfies ServerMessage));
  }

  private maybeEndRoundEarly() {
    const connected = [...this.players.values()].filter((p) => p.connections.size > 0);
    if (connected.length > 0 && connected.every((p) => this.answers.has(p.id))) {
      this.setTimer(() => this.endRound(), ALL_ANSWERED_DELAY_MS);
    }
  }

  /** Replaces the round's preview link if it is about to expire (see preview.ts). */
  private async refreshPreview(index: number) {
    const prepared = this.rounds[index];
    if (!prepared) return;
    const preview = await freshPreview(prepared.track.id, prepared.track.preview);
    if (this.rounds[index] === prepared && preview !== prepared.track.preview) {
      this.rounds[index] = { ...prepared, track: { ...prepared.track, preview } };
    }
  }

  private endRound() {
    const round = this.round;
    const prepared = this.rounds[this.roundIndex];
    if (this.phase !== "playing" || !round || !prepared) return;
    // Fetched while the answer is shown, so the next round starts right away with a valid link.
    void this.refreshPreview(this.roundIndex + 1);

    let coop: CoopReveal | null = null;
    let results: Record<string, PlayerResult>;
    if (round.mode === "coop") ({ results, coop } = this.scoreCoopRound(prepared));
    else if (round.mode === "timeline") results = this.scoreTimelineRound(prepared);
    else results = this.scoreQuizRound(round, prepared);
    this.refillDeck();
    const { track } = prepared;
    const goalReached = [...this.players.values()].some((p) => p.cards.length >= this.settings.timelineGoal);
    this.reveal = {
      mode: round.mode,
      index: round.index,
      total: round.total,
      kind: round.kind,
      answerMode: round.answerMode,
      options: round.options,
      correctIndex: prepared.question.correctIndex,
      track: { id: track.id, title: track.title, artist: track.artist, album: track.album, cover: track.cover, link: track.link },
      year: prepared.year,
      results,
      coop,
      last: this.coop
        ? this.coop.lives === 0 || (!this.refill && round.index + 1 >= this.rounds.length)
        : round.index + 1 >= this.rounds.length || (round.mode === "timeline" && goalReached),
      nextAt: Date.now() + REVEAL_MS,
    };
    this.history.push(this.reveal);
    this.logRound(prepared, results);
    this.phase = "reveal";
    this.setTimer(() => void this.advance(), REVEAL_MS);
    this.broadcastState();
  }

  private scoreQuizRound(round: RoundInfo, prepared: PreparedRound): Record<string, PlayerResult> {
    const results: Record<string, PlayerResult> = {};
    for (const player of this.players.values()) {
      const answer = this.answers.get(player.id);
      const correct = !!answer && isAnswerCorrect(answer, round, prepared);
      const { points, bonus } = answer
        ? scoreAnswer(correct, answer.elapsedMs, round.clipMs, player.streak)
        : { points: 0, bonus: 0 };
      player.score += points;
      // With a buzzer only one player can score, so not answering does not end a streak.
      if (answer || !round.buzzer) player.streak = correct ? player.streak + 1 : 0;
      results[player.id] = {
        buzzed: !!round.buzzer && !!answer,
        choice: answer?.choice ?? null,
        text: answer?.text ?? null,
        correct,
        points,
        bonus,
        elapsedMs: answer?.elapsedMs ?? null,
        slot: null,
        joker: false,
        guess: null,
        guessCorrect: false,
        star: false,
      };
    }
    return results;
  }

  /**
   * A song placed in the right gap stays in the timeline; with a joker it stays anyway (at its
   * correct place). Naming both artist and title earns a bonus point.
   */
  private scoreTimelineRound(prepared: PreparedRound): Record<string, PlayerResult> {
    const year = prepared.year ?? 0;
    const card = toCard(prepared.track, year);
    const results: Record<string, PlayerResult> = {};
    for (const player of this.players.values()) {
      const answer = this.answers.get(player.id);
      const slot = answer?.slot ?? null;
      const correct = slot !== null && isCorrectSlot(player.cards, slot, year);
      const joker = slot !== null && !!answer?.joker && player.tokens >= JOKER_COST;
      if (joker) player.tokens -= JOKER_COST;
      if (slot !== null && (correct || joker)) player.cards = insertCard(player.cards, card, slot);
      const { guess, guessCorrect } = checkGuess(answer?.guess, prepared);
      // Only a correctly placed card earns the bonus point; a joker does not count as placed right.
      const star = correct && guessCorrect;
      if (star) player.tokens += 1;
      player.streak = correct ? player.streak + 1 : 0;
      results[player.id] = {
        buzzed: false,
        choice: null,
        text: null,
        correct,
        points: 0,
        bonus: 0,
        elapsedMs: answer?.elapsedMs ?? null,
        slot,
        joker,
        guess,
        guessCorrect,
        star,
      };
    }
    return results;
  }

  /** Co-op mode: one placement for the whole team; anyone's correct guess earns the bonus point. */
  private scoreCoopRound(prepared: PreparedRound): { results: Record<string, PlayerResult>; coop: CoopReveal } {
    const team = this.coop!;
    const activeAnswer = team.activeId ? this.answers.get(team.activeId) : undefined;
    // A song that was put somewhere but never confirmed counts where it is.
    const slot = activeAnswer?.slot ?? team.placing;
    const guesses = new Map(
      [...this.players.keys()].map((id) => [id, checkGuess(this.answers.get(id)?.guess, prepared)] as const),
    );
    const named = [...guesses.values()].some((g) => g.guessCorrect);
    const placed = placeForTeam(team, toCard(prepared.track, prepared.year ?? 0), {
      slot,
      joker: !!activeAnswer?.joker,
      named,
    });
    const { correct, joker, star, lostLife } = placed;
    this.coop = { ...team, cards: placed.cards, tokens: placed.tokens, lives: placed.lives, closesAt: null };

    const results: Record<string, PlayerResult> = {};
    for (const [id, { guess, guessCorrect }] of guesses) {
      const active = id === team.activeId;
      results[id] = {
        buzzed: false,
        choice: null,
        text: null,
        correct: active && correct,
        points: 0,
        bonus: 0,
        elapsedMs: this.answers.get(id)?.elapsedMs ?? null,
        slot: active ? slot : null,
        joker: active && joker,
        guess,
        guessCorrect,
        star: star && guessCorrect,
      };
    }
    return { results, coop: { activeId: team.activeId, slot, correct, joker, star, lostLife } };
  }

  /** Co-op mode: loads more songs in the background before they run out. */
  private refillDeck() {
    const { deck } = this;
    if (!deck || deck.empty || this.refill) return;
    if (this.rounds.length - (this.roundIndex + 1) >= COOP_REFILL_BELOW) return;
    const refill = deck
      .take(COOP_REFILL_SONGS)
      .then((more) => {
        if (this.deck === deck) this.rounds.push(...more);
      })
      .catch((err) => console.error("Loading more songs failed", err))
      .finally(() => {
        if (this.refill === refill) this.refill = null;
      });
    this.refill = refill;
  }

  private async advance() {
    if (this.phase !== "reveal") return;
    if (this.reveal?.last) {
      this.finishGame(this.coop?.lives === 0 ? "lives" : "songs");
      return;
    }
    const next = this.roundIndex + 1;
    if (!this.rounds[next] && this.refill) {
      const token = this.gameToken;
      await this.refill;
      await this.refreshPreview(next);
      if (token !== this.gameToken || this.phase !== "reveal" || this.roundIndex + 1 !== next) return;
    }
    if (this.rounds[next]) this.startRound(next);
    else this.finishGame("songs");
  }

  private finishGame(end: CoopEnd) {
    this.clearTimer();
    this.phase = "finished";
    this.round = null;
    this.reveal = null;
    if (this.coop) this.coop = { ...this.coop, activeId: null, placing: null, closesAt: null, ended: end };
    void this.saveGame(end);
    this.broadcastState();
  }

  // ---- statistics --------------------------------------------------------------------------

  private async coopBest(): Promise<number | null> {
    if (!this.group || this.settings.lives === 0) return null;
    return this.groupStub(this.group.id)
      .coopBest(this.settings.lives, this.settings.difficulty)
      .catch(() => null);
  }

  private logRound(prepared: PreparedRound, results: Record<string, PlayerResult>) {
    const { track, source, year, question } = prepared;
    const answers: LoggedRound["answers"] = [];
    for (const [playerId, r] of Object.entries(results)) {
      const answered = this.answers.has(playerId);
      // Not answering counts as wrong, but not for someone who was not even there.
      if (!answered && !this.isConnected(playerId)) continue;
      if (!answered && this.round?.buzzer) continue;
      const waits = this.coop !== null && this.coop.activeId !== playerId;
      if (waits && !r.guess) continue;
      answers.push({ playerId, correct: waits ? null : r.correct, elapsedMs: r.elapsedMs, named: r.guessCorrect });
    }
    const { title, artist, cover, link } = track;
    this.log.push({ title, artist, cover, link, year, source, kind: question.kind, answers });
  }

  private async saveGame(end: CoopEnd) {
    const { group, settings } = this;
    if (!group || this.log.length === 0) return;
    const token = this.gameToken;
    this.saved = { status: "saving", newRecord: false, previousBest: null };

    const took = new Set(this.log.flatMap((r) => r.answers.map((a) => a.playerId)));
    const players = [...this.players.values()].filter((p) => took.has(p.id));
    const better = (a: Player, b: Player) =>
      settings.gameMode === "quiz" ? a.score > b.score : a.cards.length > b.cards.length || (a.cards.length === b.cards.length && a.tokens > b.tokens);
    const record: GameRecord = {
      endedAt: Date.now(),
      mode: settings.gameMode,
      difficulty: settings.difficulty,
      answerMode: settings.answerMode,
      buzzer: settings.gameMode === "quiz" && settings.buzzer,
      lives: settings.lives,
      cards: this.coop?.cards.length ?? 0,
      end: this.coop ? end : null,
      sources: settings.sources.map((s) => s.name),
      players: players.map((p) => ({
        name: p.name,
        score: p.score,
        cards: p.cards.length,
        rank: this.coop ? 1 : 1 + players.filter((other) => better(other, p)).length,
      })),
      rounds: this.log.map((r) => ({
        ...r,
        answers: r.answers.flatMap(({ playerId, ...answer }) => {
          const player = players.findIndex((p) => p.id === playerId);
          return player < 0 ? [] : [{ player, ...answer }];
        }),
      })),
    };
    let saved: PublicState["saved"] = { status: "error", newRecord: false, previousBest: null };
    try {
      const result = await this.groupStub(group.id).save(record);
      if (result) saved = { status: "saved", newRecord: result.newRecord, previousBest: result.previousBest };
    } catch (err) {
      console.error("Saving the game failed", err);
    }
    if (token !== this.gameToken) return;
    this.saved = saved;
    this.broadcastState();
  }

  private resetToLobby() {
    this.gameToken++;
    this.clearTimer();
    this.phase = "lobby";
    this.tv = this.screens.size > 0;
    this.clearTeam();
    this.rounds = [];
    this.startCards = [];
    this.roundIndex = -1;
    this.round = null;
    this.reveal = null;
    this.history = [];
    this.log = [];
    this.saved = null;
    this.answers.clear();
    this.message = null;
    for (const [id, p] of this.players) {
      if (p.connections.size === 0) this.players.delete(id);
      this.resetPlayer(p);
    }
  }

  private clearTeam() {
    this.coop = null;
    this.deck = null;
    this.refill = null;
  }

  private nextActive(last: string | null): string | null {
    const order = [...this.players.values()]
      .sort((a, b) => a.joinedAt - b.joinedAt)
      .map((p) => ({ id: p.id, connected: p.connections.size > 0 }));
    return nextInTurn(order, last);
  }

  private resetPlayer(p: Player) {
    p.score = 0;
    p.streak = 0;
    p.cards = [];
    p.tokens = 0;
  }

  /** Timeline mode: every player starts with one song that is already revealed. */
  private dealStartCard(p: Player) {
    if (this.settings.gameMode !== "timeline" || p.cards.length > 0) return;
    const card = this.startCards.shift();
    if (card) p.cards = [card];
  }

  // ---- helpers -----------------------------------------------------------------------------

  private setTimer(fn: () => void, ms: number) {
    this.clearTimer();
    this.timer = setTimeout(() => {
      this.timer = null;
      fn();
    }, ms);
  }

  private clearTimer() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  private isConnected(playerId: string) {
    return (this.players.get(playerId)?.connections.size ?? 0) > 0;
  }

  private firstConnectedPlayerId(): string | null {
    const connected = [...this.players.values()]
      .filter((p) => p.connections.size > 0)
      .sort((a, b) => a.joinedAt - b.joinedAt);
    return connected[0]?.id ?? null;
  }

  private publicState(): PublicState {
    return {
      code: this.name,
      phase: this.phase,
      hostId: this.hostId,
      players: [...this.players.values()]
        .sort((a, b) => a.joinedAt - b.joinedAt)
        .map((p) => ({
          id: p.id,
          name: p.name,
          score: p.score,
          streak: p.streak,
          connected: p.connections.size > 0,
          answered: this.phase === "playing" && this.answers.has(p.id),
          cards: p.cards.length,
          tokens: p.tokens,
        })),
      settings: this.settings,
      round: this.phase === "playing" ? this.round : null,
      reveal: this.phase === "reveal" ? this.reveal : null,
      history: this.phase === "finished" ? this.history : [],
      timelines:
        this.settings.gameMode === "timeline" ? Object.fromEntries([...this.players.values()].map((p) => [p.id, p.cards])) : {},
      coop: this.coop,
      tv: this.tv ? { connected: this.screens.size > 0 } : null,
      group: this.group && { name: this.group.name, tag: this.group.tag },
      saved: this.saved,
      message: this.message,
    };
  }

  private broadcastState() {
    const msg: ServerMessage = { type: "state", state: this.publicState() };
    this.broadcast(JSON.stringify(msg));
  }

  private send(conn: Connection, msg: ServerMessage) {
    conn.send(JSON.stringify(msg));
  }
}

function isAnswerCorrect(answer: Answer, round: RoundInfo, prepared: PreparedRound): boolean {
  if (round.answerMode === "oral") return answer.judged === true;
  if (round.answerMode === "text") return isTextAnswerCorrect(answer.text ?? "", prepared.question.accepted);
  return answer.choice !== null && answer.choice === prepared.question.correctIndex;
}

/** Compares the typed artist and title with the song. */
function checkGuess(typed: Answer["guess"] | undefined, prepared: PreparedRound): { guess: Guess | null; guessCorrect: boolean } {
  if (!typed) return { guess: null, guessCorrect: false };
  const artistCorrect = !!typed.artist && isTextAnswerCorrect(typed.artist, prepared.guess?.artists ?? []);
  const titleCorrect = !!typed.title && isTextAnswerCorrect(typed.title, prepared.guess?.titles ?? []);
  return { guess: { ...typed, artistCorrect, titleCorrect }, guessCorrect: artistCorrect && titleCorrect };
}

function cleanText(raw: string): string {
  return raw.replace(/\s+/g, " ").trim().slice(0, MAX_TEXT_ANSWER_LENGTH);
}
