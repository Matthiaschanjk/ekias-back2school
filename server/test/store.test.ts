import { DatabaseSync } from "node:sqlite";
import { expect, test } from "vitest";
import { Game } from "../src/game.ts";
import { SqlStore, type Sql } from "../src/sql-store.ts";
import { DEFAULTS } from "../../shared/settings.ts";
import type { ToClient } from "../../shared/protocol.ts";
import { sampleBank } from "./helpers.ts";

/** The same calls as a Durable Object's storage, on Node's own SQLite. */
function database() {
  const db = new DatabaseSync(":memory:");
  const sql: Sql = { exec: (query, ...values) => { const rows = db.prepare(query).all(...(values as string[])); return { toArray: () => rows as never[], rowsWritten: 0 }; } };
  return { db, sql };
}
const quiet = { to: () => {}, cast: () => {}, host: () => {} };

test("a room that was never opened has no tables", () => {
  const { db, sql } = database();
  expect(new SqlStore(sql).exists()).toBe(false);
  expect(db.prepare("SELECT count(*) AS n FROM sqlite_master").get()).toEqual({ n: 0 });
});

test("everything a room saves comes back the same after a restart", () => {
  const { sql } = database(), store = new SqlStore(sql);
  let clock = 1_800_000_000_000;
  store.create(sampleBank());
  const game = new Game(quiet, store, () => clock, store.load());
  const pass = (ms: number) => { const end = clock + ms; for (let d = game.nextDue(); d !== null && d <= end; d = game.nextDue()) { clock = Math.max(clock, d); game.tick(); } clock = end; game.tick(); };
  game.open("DEMO"); game.saveSettings({ ...DEFAULTS, title: "It's \"quoted\"; DROP TABLE players" });
  const ids = ["Zoë 🐻", "李雷", "Robert'); --"].map((name, i) => { const p = game.join(name, i); if ("error" in p) throw p; game.connect(p.id); return p.id; });
  game.pin("RE02", true); game.start(); pass(6_000);
  game.guess(ids[0], 0, "dog"); game.guess(ids[1], 0, "unicorn"); game.next(ids[0], 0); pass(30_000);
  game.remove(ids[2]); game.switchQuestion("BL01", false); game.dropQuestion("GR01"); game.pin("OR02", true); pass(11_000);

  const again = new SqlStore(sql);
  expect(again.exists()).toBe(true);
  const reborn = new Game(quiet, again, () => clock, again.load(), ids.slice(0, 2));
  const picture = (g: Game) => ({ info: g.info(), rows: g.rows(), used: g.used, drawn: g.drawn(), bank: g.bankLines(), desk: { ...g.desk(), online: 0 }, results: g.results(), question: g.question("RE02") });
  expect(picture(reborn)).toEqual(picture(game));
  expect(reborn.who(((game.hi(ids[0]) as Extract<ToClient, { t: "hi" }>).me!).token)).toMatchObject({ name: "Zoë 🐻" });
});

test("the bank keeps its order, and a new question goes to the end", () => {
  const { sql } = database(), store = new SqlStore(sql), bank = sampleBank(2);
  store.create(bank);
  store.putQuestion({ ...bank[3], text: "Edited" }); store.putQuestion({ ...bank[0], id: "AA01" }); store.dropQuestion(bank[1].id);
  const ids = [...bank.filter((_, i) => i !== 1).map((q) => q.id), "AA01"];
  expect(new SqlStore(sql).load().bank.map((q) => q.id)).toEqual(ids);
  expect(new SqlStore(sql).all().map((q) => q.id)).toEqual(ids);
  expect(new SqlStore(sql).question(bank[3].id)!.text).toBe("Edited");
});

test("a new game clears players and scores from the database, and nothing else", () => {
  const { db, sql } = database(), store = new SqlStore(sql);
  store.create(sampleBank());
  const game = new Game(quiet, store, () => 1, store.load());
  game.open("DEMO"); game.join("Sam", 0); game.start(); game.end(); game.newGame();
  const count = (table: string) => (db.prepare(`SELECT count(*) AS n FROM ${table}`).get() as { n: number }).n;
  expect(["players", "plays", "rounds", "questions"].map(count)).toEqual([0, 0, 0, 21]);
  expect(store.load().meta.used).toHaveLength(7);
});
