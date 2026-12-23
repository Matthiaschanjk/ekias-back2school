/** A room's storage in its Durable Object's SQLite database. */
import type { Question } from "./game-rules.ts";
import { emptySave, line, type Line, type Meta, type Play, type Player, type Rejected, type Round, type Save, type Store } from "./store.ts";
import type { BankQuestion } from "../../shared/bank-csv.ts";
import { cleanSettings } from "../../shared/settings.ts";

/** The part of a Durable Object's storage.sql that is used here. */
export type Sql = { exec<T extends Record<string, unknown> = Record<string, never>>(query: string, ...values: unknown[]): { toArray(): T[]; readonly rowsWritten: number } };

// The free plan counts every row written, and an index counts as another row. So there are none: each table is
// stored in the order of its key, and questions are found by a number that is kept in memory.
const TABLES = [
  "CREATE TABLE meta (k TEXT PRIMARY KEY, v TEXT NOT NULL) WITHOUT ROWID",
  "CREATE TABLE questions (n INTEGER PRIMARY KEY, id TEXT NOT NULL, category TEXT NOT NULL, text TEXT NOT NULL, live INTEGER NOT NULL, answers INTEGER NOT NULL, v TEXT NOT NULL)",
  "CREATE TABLE players (id TEXT PRIMARY KEY, v TEXT NOT NULL) WITHOUT ROWID",
  "CREATE TABLE plays (round INTEGER NOT NULL, player TEXT NOT NULL, v TEXT NOT NULL, PRIMARY KEY (round, player)) WITHOUT ROWID",
  "CREATE TABLE rounds (n INTEGER PRIMARY KEY, v TEXT NOT NULL)",
];

export class SqlStore implements Store {
  #sql: Sql;
  #at = new Map<string, number>(); // question id -> its row
  /** Rows written since this object started. The free plan allows 100,000 a day. */
  written = 0;
  constructor(sql: Sql) {
    this.#sql = sql;
    if (this.exists()) this.#at = new Map(this.#rows<{ n: number; id: string }>("SELECT n, id FROM questions").map(({ n, id }) => [id, n]));
  }
  #run(query: string, ...values: unknown[]) { this.written += this.#sql.exec(query, ...values).rowsWritten; }
  #rows<T extends Record<string, unknown>>(query: string, ...values: unknown[]) { return this.#sql.exec<T>(query, ...values).toArray(); }

  /** False until the host opens the room, so that a mistyped room code leaves nothing behind. */
  exists() { return this.#rows("SELECT 1 AS yes FROM sqlite_master WHERE type = 'table' AND name = 'meta'").length > 0; }
  /** From now on the room's own copy of the bank is the one that counts. A redeploy doesn't change it. */
  create(bank: Question[]) {
    for (const table of TABLES) this.#run(table);
    for (const q of bank) this.putQuestion({ ...q, on: true });
  }
  load(): Save {
    const save = emptySave(), parse = <T,>(v: string) => JSON.parse(v) as T;
    const meta = Object.fromEntries(this.#rows<{ k: string; v: string }>("SELECT k, v FROM meta").map(({ k, v }) => [k, parse(v)])) as Partial<Meta> & { rejects?: Rejected[] };
    const { rejects = [], ...rest } = meta;
    const bank = this.#rows<{ id: string; category: string; text: string; live: number; answers: number }>("SELECT id, category, text, live, answers FROM questions ORDER BY n");
    return {
      meta: { ...save.meta, ...rest, settings: cleanSettings(rest.settings) },
      bank: bank.map(({ id, category, text, live, answers }): Line => ({ id, category, text, on: live === 1, answers })),
      players: this.#rows<{ v: string }>("SELECT v FROM players").map(({ v }) => parse<Player>(v)),
      plays: this.#rows<{ round: number; player: string; v: string }>("SELECT round, player, v FROM plays").map(({ round, player, v }) => ({ round, player, play: parse<Play>(v) })),
      rounds: this.#rows<{ v: string }>("SELECT v FROM rounds").map(({ v }) => parse<Round>(v)),
      rejects,
    };
  }

  #meta(k: string, v: unknown) { this.#run("INSERT INTO meta (k, v) VALUES (?, ?) ON CONFLICT (k) DO UPDATE SET v = excluded.v", k, JSON.stringify(v)); }
  meta<K extends keyof Meta>(key: K, value: Meta[K]) { this.#meta(key, value); }
  /** All of them together in one row. */
  rejects(list: Rejected[]) { this.#meta("rejects", list); }
  player(p: Player) { this.#run("INSERT INTO players (id, v) VALUES (?, ?) ON CONFLICT (id) DO UPDATE SET v = excluded.v", p.id, JSON.stringify(p)); }
  dropPlayer(id: string) { this.#run("DELETE FROM players WHERE id = ?", id); this.#run("DELETE FROM plays WHERE player = ?", id); }
  play(round: number, player: string, play: Play) { this.#run("INSERT INTO plays (round, player, v) VALUES (?, ?, ?) ON CONFLICT (round, player) DO UPDATE SET v = excluded.v", round, player, JSON.stringify(play)); }
  round(r: Round) { this.#run("INSERT INTO rounds (n, v) VALUES (?, ?) ON CONFLICT (n) DO UPDATE SET v = excluded.v", r.n, JSON.stringify(r)); }
  clearGame() { for (const table of ["players", "plays", "rounds"]) this.#run(`DELETE FROM ${table}`); this.#run("DELETE FROM meta WHERE k = 'rejects'"); }

  question(id: string): BankQuestion | null {
    const n = this.#at.get(id);
    return n === undefined ? null : JSON.parse(this.#rows<{ v: string }>("SELECT v FROM questions WHERE n = ?", n)[0].v);
  }
  all(): BankQuestion[] { return this.#rows<{ v: string }>("SELECT v FROM questions ORDER BY n").map(({ v }) => JSON.parse(v)); }
  putQuestion(q: BankQuestion) {
    const { category, text, on, answers } = line(q), n = this.#at.get(q.id) ?? Math.max(0, ...this.#at.values()) + 1;
    this.#at.set(q.id, n);
    this.#run("INSERT INTO questions (n, id, category, text, live, answers, v) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT (n) DO UPDATE SET category = excluded.category, text = excluded.text, live = excluded.live, answers = excluded.answers, v = excluded.v",
      n, q.id, category, text, on ? 1 : 0, answers, JSON.stringify(q));
  }
  dropQuestion(id: string) { const n = this.#at.get(id); if (n !== undefined) { this.#run("DELETE FROM questions WHERE n = ?", n); this.#at.delete(id); } }
}
