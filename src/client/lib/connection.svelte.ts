/** WebSocket connection to a room, with clock sync against the server. */
import PartySocket from "partysocket";
import type { ClientMessage, PublicState, ServerMessage } from "../../shared/protocol";

const SYNC_SAMPLES = 6;
const SYNC_INTERVAL_MS = 30_000;

export class RoomConnection {
  state = $state<PublicState | null>(null);
  status = $state<"connecting" | "open" | "closed">("connecting");

  /** Sent only to the judge of a spoken answer. */
  solution = $state<{ round: number; title: string; artist: string } | null>(null);

  /** Empty for a shared screen, which is not a player. */
  readonly playerId: string;
  private socket: PartySocket;
  /** serverTime - localTime, estimated from the ping with the lowest round trip. */
  private offset = 0;
  private bestRtt = Infinity;
  private syncTimer: ReturnType<typeof setInterval> | null = null;

  constructor(code: string, playerId: string, getName: () => string) {
    this.playerId = playerId;
    this.socket = new PartySocket({
      host: location.host,
      party: "room",
      room: code,
      query: () => (playerId ? { pid: playerId, name: getName() } : { role: "screen" }),
    });
    this.socket.addEventListener("open", () => {
      this.status = "open";
      this.bestRtt = Infinity;
      this.syncClock();
    });
    this.socket.addEventListener("close", () => {
      this.status = "closed";
    });
    this.socket.addEventListener("message", (event) => this.onMessage(event.data));
    this.syncTimer = setInterval(() => this.syncClock(), SYNC_INTERVAL_MS);
  }

  send(msg: ClientMessage) {
    this.socket.send(JSON.stringify(msg));
  }

  /** Converts a server timestamp to local Date.now() time. */
  toLocalTime(serverTime: number): number {
    return serverTime - this.offset;
  }

  close() {
    if (this.syncTimer) clearInterval(this.syncTimer);
    this.socket.close();
  }

  private syncClock() {
    for (let i = 0; i < SYNC_SAMPLES; i++) {
      setTimeout(() => this.send({ type: "ping", t: Date.now() }), i * 120);
    }
  }

  private onMessage(data: unknown) {
    if (typeof data !== "string") return;
    const msg = JSON.parse(data) as ServerMessage;
    if (msg.type === "state") {
      this.state = msg.state;
    } else if (msg.type === "solution") {
      this.solution = { round: msg.round, title: msg.title, artist: msg.artist };
    } else if (msg.type === "placing") {
      if (this.state?.coop && this.state.round?.index === msg.round) this.state.coop.placing = msg.slot;
    } else if (msg.type === "pong") {
      const now = Date.now();
      const rtt = now - msg.t;
      // Periodic resyncs only win if they are at least as precise as before (lower round trip).
      if (rtt <= this.bestRtt * 1.2) {
        this.bestRtt = Math.min(this.bestRtt, rtt);
        this.offset = msg.serverNow - (msg.t + rtt / 2);
      }
    }
  }
}
