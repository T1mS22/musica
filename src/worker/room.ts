/**
 * One Durable Object per game room. Holds the players and the game state in memory,
 * runs the round timers and is the only place that knows the correct answers.
 */
import { Server, type Connection, type ConnectionContext, type WSMessage } from "partyserver";
import {
  DEFAULT_SETTINGS,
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
import { prepareRounds, SetupError, type PreparedRound } from "./game-setup";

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
  connections: Set<string>;
  joinedAt: number;
}

interface Answer {
  choice: number | null;
  text: string | null;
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
      player = { id: playerId, name, score: 0, streak: 0, connections: new Set(), joinedAt: Date.now() };
      this.players.set(playerId, player);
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
    for (const p of this.players.values()) {
      p.score = 0;
      p.streak = 0;
    }
    // Players who left during the last game are dropped now.
    for (const [id, p] of this.players) if (p.connections.size === 0) this.players.delete(id);
    this.broadcastState();

    try {
      const rounds = await prepareRounds(this.settings);
      if (token !== this.gameToken) return;
      if (rounds.length === 0) throw new SetupError("Es konnten keine Fragen erstellt werden.");
      this.rounds = rounds;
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
    this.round = {
      index,
      total: this.rounds.length,
      kind: prepared.question.kind,
      answerMode: this.settings.answerMode,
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
    if (round.answerMode === "text") {
      if (typeof msg.text !== "string") return;
      text = msg.text.replace(/\s+/g, " ").trim().slice(0, MAX_TEXT_ANSWER_LENGTH);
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
    this.answers.set(player.id, { choice, text, elapsedMs });
    this.broadcastState();
    this.maybeEndRoundEarly();
  }

  private maybeEndRoundEarly() {
    const connected = [...this.players.values()].filter((p) => p.connections.size > 0);
    if (connected.length > 0 && connected.every((p) => this.answers.has(p.id))) {
      this.setTimer(() => this.endRound(), ALL_ANSWERED_DELAY_MS);
    }
  }

  private endRound() {
    const round = this.round;
    const prepared = this.rounds[this.roundIndex];
    if (this.phase !== "playing" || !round || !prepared) return;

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
      };
    }

    const { track } = prepared;
    this.reveal = {
      index: round.index,
      total: round.total,
      kind: round.kind,
      answerMode: round.answerMode,
      options: round.options,
      correctIndex: prepared.question.correctIndex,
      track: { id: track.id, title: track.title, artist: track.artist, album: track.album, cover: track.cover, link: track.link },
      results,
      nextAt: Date.now() + REVEAL_MS,
    };
    this.history.push(this.reveal);
    this.phase = "reveal";
    this.setTimer(() => this.advance(), REVEAL_MS);
    this.broadcastState();
  }

  private advance() {
    if (this.phase !== "reveal") return;
    if (this.roundIndex + 1 < this.rounds.length) {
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
    this.roundIndex = -1;
    this.round = null;
    this.reveal = null;
    this.history = [];
    this.answers.clear();
    this.message = null;
    for (const [id, p] of this.players) {
      if (p.connections.size === 0) this.players.delete(id);
      p.score = 0;
      p.streak = 0;
    }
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
        })),
      settings: this.settings,
      round: this.phase === "playing" ? this.round : null,
      reveal: this.phase === "reveal" ? this.reveal : null,
      history: this.history,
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
