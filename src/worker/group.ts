/**
 * One Durable Object per group of friends: keeps their finished games and statistics.
 * It is addressed by the group's secret id and stays empty until the group is created.
 */
import { DurableObject } from "cloudflare:workers";
import type { GameDetail, GameRecord, GroupOverview, SaveResult } from "../shared/stats";
import { GroupStore, MergeError } from "./group-store";

export class Group extends DurableObject<Env> {
  private store = new GroupStore((query, ...params) => this.ctx.storage.sql.exec(query, ...params).toArray());

  create(name: string) {
    this.ctx.storage.transactionSync(() => this.store.create(name));
  }

  getName(): string | null {
    return this.store.name();
  }

  save(game: GameRecord): SaveResult | null {
    if (this.store.name() === null) return null;
    return this.ctx.storage.transactionSync(() => this.store.save(game));
  }

  coopBest(lives: number, difficulty: string): number | null {
    return this.store.name() === null ? null : this.store.coopBest(lives, difficulty);
  }

  overview(): GroupOverview | null {
    return this.store.name() === null ? null : this.store.overview();
  }

  game(id: number): GameDetail | null {
    return this.store.name() === null ? null : this.store.game(id);
  }

  deleteGame(id: number) {
    if (this.store.name() !== null) this.ctx.storage.transactionSync(() => this.store.deleteGame(id));
  }

  /** Returns what went wrong, or null. */
  merge(from: number, into: number): string | null {
    if (this.store.name() === null) return "Diese Gruppe gibt es nicht.";
    try {
      this.ctx.storage.transactionSync(() => this.store.merge(from, into));
      return null;
    } catch (err) {
      if (err instanceof MergeError) return err.message;
      throw err;
    }
  }
}
