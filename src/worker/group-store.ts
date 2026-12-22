/**
 * Stores the finished games of one group in SQLite and works out its statistics.
 * Only needs something that runs SQL, so it can be tested without a Durable Object.
 */
import {
  decadeLabel,
  nameKey,
  type GameDetail,
  type GameRecord,
  type GameSummary,
  type GroupOverview,
  type PlayerStats,
  type Records,
  type SaveResult,
  type Tally,
} from "../shared/stats";

type SqlValue = string | number | null;
export type RunSql = (query: string, ...params: SqlValue[]) => Record<string, unknown>[];

const LISTED_GAMES = 200;

const SCHEMA = [
  `CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL) WITHOUT ROWID`,
  `CREATE TABLE players (id INTEGER PRIMARY KEY, name TEXT NOT NULL)`,
  // Every spelling and every merged name points to a player.
  `CREATE TABLE aliases (key TEXT PRIMARY KEY, player_id INTEGER NOT NULL) WITHOUT ROWID`,
  `CREATE TABLE games (
    id INTEGER PRIMARY KEY AUTOINCREMENT, ended_at INTEGER NOT NULL, mode TEXT NOT NULL, difficulty TEXT NOT NULL,
    answer_mode TEXT NOT NULL, buzzer INTEGER NOT NULL, lives INTEGER NOT NULL, cards INTEGER NOT NULL,
    ended TEXT, sources TEXT NOT NULL, songs INTEGER NOT NULL)`,
  `CREATE TABLE game_players (
    game_id INTEGER NOT NULL, player_id INTEGER NOT NULL, score INTEGER NOT NULL, cards INTEGER NOT NULL,
    rank INTEGER NOT NULL, best_streak INTEGER NOT NULL, fastest_ms INTEGER,
    PRIMARY KEY (game_id, player_id)) WITHOUT ROWID`,
  `CREATE TABLE rounds (
    game_id INTEGER NOT NULL, idx INTEGER NOT NULL, title TEXT NOT NULL, artist TEXT NOT NULL, cover TEXT NOT NULL,
    link TEXT NOT NULL, year INTEGER, source TEXT NOT NULL, kind TEXT NOT NULL,
    PRIMARY KEY (game_id, idx)) WITHOUT ROWID`,
  `CREATE TABLE answers (
    game_id INTEGER NOT NULL, idx INTEGER NOT NULL, player_id INTEGER NOT NULL, correct INTEGER,
    elapsed_ms INTEGER, named INTEGER NOT NULL,
    PRIMARY KEY (game_id, idx, player_id)) WITHOUT ROWID`,
];

export class MergeError extends Error {}

export class GroupStore {
  constructor(private sql: RunSql) {}

  /** The group's name, or null if it was never created. */
  name(): string | null {
    const exists = this.sql(`SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'meta'`).length > 0;
    if (!exists) return null;
    return (this.sql(`SELECT value FROM meta WHERE key = 'name'`)[0]?.value as string | undefined) ?? null;
  }

  create(name: string) {
    if (this.name() !== null) return;
    for (const statement of SCHEMA) this.sql(statement);
    this.sql(`INSERT INTO meta (key, value) VALUES ('name', ?)`, name);
  }

  save(game: GameRecord): SaveResult {
    const previousBest = game.mode === "coop" ? this.coopBest(game.lives, game.difficulty) : null;
    const gameId = this.sql(
      `INSERT INTO games (ended_at, mode, difficulty, answer_mode, buzzer, lives, cards, ended, sources, songs)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
      game.endedAt,
      game.mode,
      game.difficulty,
      game.answerMode,
      Number(game.buzzer),
      game.lives,
      game.cards,
      game.end,
      JSON.stringify(game.sources),
      game.rounds.length,
    )[0].id as number;

    const ids = this.playerIds(game.players.map((p) => p.name));
    game.players.forEach((p, i) => {
      let streak = 0;
      let bestStreak = 0;
      let fastest: number | null = null;
      for (const round of game.rounds) {
        const answer = round.answers.find((a) => a.player === i);
        if (!answer || answer.correct === null) continue;
        streak = answer.correct ? streak + 1 : 0;
        bestStreak = Math.max(bestStreak, streak);
        // With a buzzer the time says little about how fast someone knew the song.
        if (answer.correct && game.mode === "quiz" && !game.buzzer && answer.elapsedMs !== null) {
          fastest = Math.min(fastest ?? Infinity, answer.elapsedMs);
        }
      }
      this.sql(
        `INSERT INTO game_players (game_id, player_id, score, cards, rank, best_streak, fastest_ms) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        gameId,
        ids[i],
        p.score,
        p.cards,
        p.rank,
        bestStreak,
        fastest,
      );
    });
    game.rounds.forEach((r, idx) => {
      this.sql(
        `INSERT INTO rounds (game_id, idx, title, artist, cover, link, year, source, kind) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        gameId,
        idx,
        r.title,
        r.artist,
        r.cover,
        r.link,
        r.year,
        r.source,
        r.kind,
      );
      for (const a of r.answers) {
        this.sql(
          `INSERT INTO answers (game_id, idx, player_id, correct, elapsed_ms, named) VALUES (?, ?, ?, ?, ?, ?)`,
          gameId,
          idx,
          ids[a.player],
          a.correct === null ? null : Number(a.correct),
          a.elapsedMs,
          Number(a.named),
        );
      }
    });
    const counts = game.mode === "coop" && game.lives > 0;
    return { gameId, previousBest, newRecord: counts && game.cards > (previousBest ?? 0) };
  }

  /** Most cards in a co-op game with these settings; unlimited lives never count. */
  coopBest(lives: number, difficulty: string): number | null {
    if (lives === 0) return null;
    const row = this.sql(
      `SELECT MAX(cards) AS best FROM games WHERE mode = 'coop' AND lives = ? AND difficulty = ?`,
      lives,
      difficulty,
    )[0];
    return (row?.best as number | null) ?? null;
  }

  overview(): GroupOverview {
    return { name: this.name() ?? "", records: this.records(), players: this.players(), games: this.games() };
  }

  game(id: number): GameDetail | null {
    const [summary] = this.games(id);
    if (!summary) return null;
    const answers = this.sql(
      `SELECT a.idx, p.name, a.correct, a.elapsed_ms, a.named FROM answers a JOIN players p ON p.id = a.player_id
       WHERE a.game_id = ? ORDER BY a.idx, p.name`,
      id,
    );
    const rounds = this.sql(`SELECT * FROM rounds WHERE game_id = ? ORDER BY idx`, id).map((r) => ({
      title: r.title as string,
      artist: r.artist as string,
      cover: r.cover as string,
      link: r.link as string,
      year: r.year as number | null,
      source: r.source as string,
      answers: answers
        .filter((a) => a.idx === r.idx)
        .map((a) => ({
          name: a.name as string,
          correct: a.correct === null ? null : a.correct === 1,
          elapsedMs: a.elapsed_ms as number | null,
          named: a.named === 1,
        })),
    }));
    return { ...summary, rounds };
  }

  deleteGame(id: number) {
    for (const table of ["answers", "rounds", "game_players"]) this.sql(`DELETE FROM ${table} WHERE game_id = ?`, id);
    this.sql(`DELETE FROM games WHERE id = ?`, id);
    // Names that no longer appear in any game disappear with it.
    this.sql(`DELETE FROM players WHERE id NOT IN (SELECT player_id FROM game_players)`);
    this.sql(`DELETE FROM aliases WHERE player_id NOT IN (SELECT id FROM players)`);
  }

  /** Turns two names into one person: `from` becomes another name of `into`. */
  merge(from: number, into: number) {
    const known = this.sql(`SELECT id FROM players WHERE id IN (?, ?)`, from, into).length;
    if (from === into || known !== 2) throw new MergeError("Diese Namen gibt es nicht.");
    const together = this.sql(
      `SELECT 1 FROM game_players a JOIN game_players b ON a.game_id = b.game_id WHERE a.player_id = ? AND b.player_id = ? LIMIT 1`,
      from,
      into,
    );
    if (together.length > 0) {
      throw new MergeError("Die beiden haben schon gegeneinander gespielt, das sind also zwei Personen.");
    }
    for (const table of ["game_players", "answers", "aliases"]) {
      this.sql(`UPDATE ${table} SET player_id = ? WHERE player_id = ?`, into, from);
    }
    this.sql(`DELETE FROM players WHERE id = ?`, from);
  }

  /** Finds or adds the player for each name; two players with the same name in one game stay apart. */
  private playerIds(names: string[]): number[] {
    const taken = new Set<number>();
    return names.map((name) => {
      for (let n = 1; ; n++) {
        const label = n === 1 ? name : `${name} (${n})`;
        const key = nameKey(label);
        let id = this.sql(`SELECT player_id FROM aliases WHERE key = ?`, key)[0]?.player_id as number | undefined;
        if (id === undefined) {
          id = this.sql(`INSERT INTO players (name) VALUES (?) RETURNING id`, label)[0].id as number;
          this.sql(`INSERT INTO aliases (key, player_id) VALUES (?, ?)`, key, id);
        }
        if (taken.has(id)) continue;
        taken.add(id);
        return id;
      }
    });
  }

  private games(id?: number): GameSummary[] {
    const rows =
      id === undefined
        ? this.sql(`SELECT * FROM games ORDER BY id DESC LIMIT ?`, LISTED_GAMES)
        : this.sql(`SELECT * FROM games WHERE id = ?`, id);
    if (rows.length === 0) return [];
    const players = this.sql(
      `SELECT gp.game_id, p.name, gp.score, gp.cards, gp.rank FROM game_players gp JOIN players p ON p.id = gp.player_id
       WHERE gp.game_id BETWEEN ? AND ? ORDER BY gp.rank, p.name`,
      rows[rows.length - 1].id as number,
      rows[0].id as number,
    );
    return rows.map((g) => ({
      id: g.id as number,
      endedAt: g.ended_at as number,
      mode: g.mode as GameSummary["mode"],
      difficulty: g.difficulty as GameSummary["difficulty"],
      buzzer: g.buzzer === 1,
      lives: g.lives as number,
      cards: g.cards as number,
      end: g.ended as GameSummary["end"],
      sources: JSON.parse(g.sources as string) as string[],
      songs: g.songs as number,
      players: players
        .filter((p) => p.game_id === g.id)
        .map((p) => ({ name: p.name as string, score: p.score as number, cards: p.cards as number, rank: p.rank as number })),
    }));
  }

  private players(): PlayerStats[] {
    const people = this.sql(
      `SELECT p.id, p.name, COUNT(*) AS games,
         SUM(g.mode != 'coop' AND c.n > 1) AS versus,
         SUM(g.mode != 'coop' AND c.n > 1 AND gp.rank = 1) AS wins
       FROM players p JOIN game_players gp ON gp.player_id = p.id JOIN games g ON g.id = gp.game_id
         JOIN (SELECT game_id, COUNT(*) AS n FROM game_players GROUP BY game_id) c ON c.game_id = g.id
       GROUP BY p.id ORDER BY games DESC, p.name`,
    );
    // One pass over all answers; the different views are added up from it below.
    const groups = this.sql(
      `SELECT a.player_id, g.mode = 'quiz' AS quiz, r.year / 10 * 10 AS decade, r.source,
         COUNT(a.correct) AS total, COALESCE(SUM(a.correct), 0) AS correct, SUM(a.named) AS named
       FROM answers a JOIN rounds r ON r.game_id = a.game_id AND r.idx = a.idx JOIN games g ON g.id = a.game_id
       GROUP BY a.player_id, quiz, decade, r.source`,
    ) as { player_id: number; quiz: number; decade: number | null; source: string; total: number; correct: number; named: number }[];

    return people.map((p) => {
      const mine = groups.filter((g) => g.player_id === p.id);
      const decades = mine.filter((g) => g.decade).sort((a, b) => a.decade! - b.decade!);
      return {
        id: p.id as number,
        name: p.name as string,
        games: p.games as number,
        wins: p.wins as number,
        versusGames: p.versus as number,
        quiz: addUp(mine.filter((g) => g.quiz)),
        placed: addUp(mine.filter((g) => !g.quiz)),
        named: mine.reduce((sum, g) => sum + g.named, 0),
        byDecade: tallyBy(decades, (g) => decadeLabel(g.decade!)),
        bySource: tallyBy(mine, (g) => g.source).sort((a, b) => b.total - a.total),
      };
    });
  }

  private records(): Records {
    const coop = new Map<string, Records["coop"][number]>();
    for (const g of this.sql(
      `SELECT id, lives, difficulty, cards, ended_at FROM games WHERE mode = 'coop' AND lives > 0 ORDER BY cards DESC, id`,
    )) {
      const key = `${g.lives}|${g.difficulty}`;
      if (coop.has(key)) continue;
      const names = this.sql(
        `SELECT p.name FROM game_players gp JOIN players p ON p.id = gp.player_id WHERE gp.game_id = ? ORDER BY p.name`,
        g.id as number,
      );
      coop.set(key, {
        gameId: g.id as number,
        lives: g.lives as number,
        difficulty: g.difficulty as GameSummary["difficulty"],
        cards: g.cards as number,
        endedAt: g.ended_at as number,
        players: names.map((n) => n.name as string),
      });
    }

    const score = new Map<number, Records["score"][number]>();
    for (const r of this.sql(
      `SELECT g.songs, p.name, gp.score AS value, g.ended_at AS endedAt
       FROM game_players gp JOIN games g ON g.id = gp.game_id JOIN players p ON p.id = gp.player_id
       WHERE g.mode = 'quiz' AND g.buzzer = 0 AND gp.score > 0 ORDER BY gp.score DESC, g.id`,
    ) as Records["score"]) {
      if (!score.has(r.songs)) score.set(r.songs, r);
    }

    const single = (column: string, where: string, order: string) =>
      (this.sql(
        `SELECT p.name, gp.${column} AS value, g.ended_at AS endedAt
         FROM game_players gp JOIN games g ON g.id = gp.game_id JOIN players p ON p.id = gp.player_id
         WHERE ${where} ORDER BY gp.${column} ${order}, g.id LIMIT 1`,
      )[0] as unknown as Records["streak"]) ?? null;

    return {
      coop: [...coop.values()].sort((a, b) => b.cards - a.cards),
      score: [...score.values()].sort((a, b) => a.songs - b.songs),
      streak: single("best_streak", "gp.best_streak > 1", "DESC"),
      fastest: single("fastest_ms", "gp.fastest_ms IS NOT NULL", "ASC"),
    };
  }
}

function addUp(rows: Tally[]): Tally {
  return rows.reduce((sum, r) => ({ correct: sum.correct + r.correct, total: sum.total + r.total }), { correct: 0, total: 0 });
}

function tallyBy<T extends Tally>(rows: T[], label: (row: T) => string): ({ label: string } & Tally)[] {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    if (row.total === 0) continue;
    groups.set(label(row), [...(groups.get(label(row)) ?? []), row]);
  }
  return [...groups].map(([name, list]) => ({ label: name, ...addUp(list) }));
}
