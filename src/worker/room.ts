/**
 * One Durable Object per game room. Holds the players and the game state in memory,
 * runs the round timers and is the only place that knows the correct answers.
 */
import { Server, type Connection, type ConnectionContext, type WSMessage } from "partyserver";
import {
  DEFAULT_SETTINGS,
  JOKER_COST,
  REVEAL_MS,
  sanitizeName,
  sanitizeSettings,
  type ClientMessage,
  type Phase,
  type PlayerResult,
  type PublicState,
  type RevealInfo,
  type RoundInfo,
  type ServerMessage,
  type Settings,
} from "../shared/protocol";
import { scoreAnswer } from "../shared/scoring";
import { isTextAnswerCorrect, MAX_TEXT_ANSWER_LENGTH } from "../shared/text";
import { insertCard, isCorrectSlot, type TimelineCard } from "../shared/timeline";
import { prepareRounds, prepareTimeline, SetupError, toCard, type PreparedRound } from "./game-setup";
import { freshPreview } from "./preview";

/** Time between announcing a round and the clip starting, so every client can preload the audio. */
const LEAD_MS = 3000;
/** Extra time after the clip ends for late audio starts and network delay. */
const GRACE_MS = 2000;
/** Short pause once everyone has answered, so the last click is visible. */
const ALL_ANSWERED_DELAY_MS = 700;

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
}

interface ConnState {
  playerId: string;
}

export class Room extends Server<Env> {
  static options = { hibernate: false };

  private phase: Phase = "lobby";
  private hostId: string | null = null;
  private players = new Map<string, Player>();
  private settings: Settings = DEFAULT_SETTINGS;
  private rounds: PreparedRound[] = [];
  /** Timeline mode: start cards left for players who join during the game. */
  private startCards: TimelineCard[] = [];
  private roundIndex = -1;
  private round: RoundInfo | null = null;
  private answers = new Map<string, Answer>();
  private reveal: RevealInfo | null = null;
  private history: RevealInfo[] = [];
  private message: PublicState["message"] = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  /** Incremented whenever a game starts or is aborted, so stale async work can tell it is outdated. */
  private gameToken = 0;

  onConnect(conn: Connection<ConnState>, ctx: ConnectionContext) {
    const url = new URL(ctx.request.url);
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
  }

  onClose(conn: Connection<ConnState>) {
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
      this.players.clear();
      return;
    }
    if (this.phase === "playing") this.maybeEndRoundEarly();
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
    const playerId = conn.state?.playerId;
    const player = playerId ? this.players.get(playerId) : undefined;
    if (!player) return;
    const isHost = player.id === this.hostId;

    switch (msg.type) {
      case "ping":
        this.send(conn, { type: "pong", t: msg.t, serverNow: Date.now() });
        return;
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
      case "next":
        if (isHost && this.phase === "reveal") this.advance();
        return;
      default:
        return;
    }
    this.broadcastState();
  }

  // ---- game flow -------------------------------------------------------------------------

  private async startGame() {
    const token = ++this.gameToken;
    this.clearTimer();
    this.phase = "loading";
    this.message = { kind: "info", text: "Songs werden geladen …" };
    this.round = null;
    this.reveal = null;
    this.history = [];
    for (const p of this.players.values()) this.resetPlayer(p);
    // Players who left during the last game are dropped now.
    for (const [id, p] of this.players) if (p.connections.size === 0) this.players.delete(id);
    this.broadcastState();

    try {
      if (this.settings.gameMode === "timeline") {
        const setup = await prepareTimeline(this.settings, this.players.size, (text) => {
          if (token !== this.gameToken) return;
          this.message = { kind: "info", text };
          this.broadcastState();
        });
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
    const timeline = this.settings.gameMode === "timeline";
    this.round = {
      mode: this.settings.gameMode,
      index,
      total: this.rounds.length,
      kind: prepared.question.kind,
      answerMode: timeline ? "text" : this.settings.answerMode,
      options: prepared.question.options,
      previewUrl: prepared.track.preview,
      startAt: Date.now() + LEAD_MS,
      clipMs: this.settings.clipSeconds * 1000,
      offsetSec: prepared.question.offsetSec,
    };
    this.setTimer(() => this.endRound(), LEAD_MS + this.round.clipMs + GRACE_MS);
    this.broadcastState();
  }

  private handleAnswer(player: Player, msg: Extract<ClientMessage, { type: "answer" }>) {
    const round = this.round;
    if (this.phase !== "playing" || !round || msg.round !== round.index) return;
    if (this.answers.has(player.id)) return;
    let choice: number | null = null;
    let text: string | null = null;
    let slot: number | null = null;
    let joker = false;
    let guess: Answer["guess"] = null;
    if (round.mode === "timeline") {
      if (!Number.isInteger(msg.slot) || msg.slot! < 0 || msg.slot! > player.cards.length) return;
      slot = msg.slot!;
      joker = msg.joker === true && player.tokens >= JOKER_COST;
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

    const serverElapsed = Date.now() - round.startAt;
    if (serverElapsed < 0) return;
    // The client measures from its own audio start, which is fairer with network delay.
    // It may never claim to be faster than 0 or slower than the server saw.
    const clientElapsed = Number.isFinite(msg.elapsedMs) ? msg.elapsedMs : serverElapsed;
    const elapsedMs = Math.round(Math.min(Math.max(clientElapsed, 0), serverElapsed, round.clipMs));
    this.answers.set(player.id, { choice, text, guess, slot, joker, elapsedMs });
    this.broadcastState();
    this.maybeEndRoundEarly();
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

    const results =
      round.mode === "timeline" ? this.scoreTimelineRound(prepared) : this.scoreQuizRound(round, prepared);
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
      last: round.index + 1 >= this.rounds.length || (round.mode === "timeline" && goalReached),
      nextAt: Date.now() + REVEAL_MS,
    };
    this.history.push(this.reveal);
    this.phase = "reveal";
    this.setTimer(() => this.advance(), REVEAL_MS);
    this.broadcastState();
  }

  private scoreQuizRound(round: RoundInfo, prepared: PreparedRound): Record<string, PlayerResult> {
    const results: Record<string, PlayerResult> = {};
    for (const player of this.players.values()) {
      const answer = this.answers.get(player.id);
      const correct = !answer
        ? false
        : round.answerMode === "text"
          ? isTextAnswerCorrect(answer.text ?? "", prepared.question.accepted)
          : answer.choice === prepared.question.correctIndex;
      const { points, bonus } = answer
        ? scoreAnswer(correct, answer.elapsedMs, round.clipMs, player.streak)
        : { points: 0, bonus: 0 };
      player.score += points;
      player.streak = correct ? player.streak + 1 : 0;
      results[player.id] = {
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
      const typed = answer?.guess;
      const guess = typed
        ? {
            ...typed,
            artistCorrect: !!typed.artist && isTextAnswerCorrect(typed.artist, prepared.guess?.artists ?? []),
            titleCorrect: !!typed.title && isTextAnswerCorrect(typed.title, prepared.guess?.titles ?? []),
          }
        : null;
      const guessCorrect = !!guess?.artistCorrect && !!guess.titleCorrect;
      // Only a correctly placed card earns the bonus point; a joker does not count as placed right.
      const star = correct && guessCorrect;
      if (star) player.tokens += 1;
      player.streak = correct ? player.streak + 1 : 0;
      results[player.id] = {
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

  private advance() {
    if (this.phase !== "reveal") return;
    if (!this.reveal?.last) {
      this.startRound(this.roundIndex + 1);
    } else {
      this.clearTimer();
      this.phase = "finished";
      this.round = null;
      this.broadcastState();
    }
  }

  private resetToLobby() {
    this.gameToken++;
    this.clearTimer();
    this.phase = "lobby";
    this.rounds = [];
    this.startCards = [];
    this.roundIndex = -1;
    this.round = null;
    this.reveal = null;
    this.history = [];
    this.answers.clear();
    this.message = null;
    for (const [id, p] of this.players) {
      if (p.connections.size === 0) this.players.delete(id);
      this.resetPlayer(p);
    }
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
      history: this.history,
      timelines:
        this.settings.gameMode === "timeline" ? Object.fromEntries([...this.players.values()].map((p) => [p.id, p.cards])) : {},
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

function cleanText(raw: string): string {
  return raw.replace(/\s+/g, " ").trim().slice(0, MAX_TEXT_ANSWER_LENGTH);
}
