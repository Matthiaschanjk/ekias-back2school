/**
 * The load test: fake players join one room at the same moment and play a whole round, with wrong guesses and typos.
 * One in five drops out in the middle of a question and comes back.
 *
 *   npm run bots -- 150          against the server on this computer (npm run dev:server)
 *   npm run bots -- 150 --live   against the real one
 *
 * It clears the room it plays in, so it only ever uses the room called TEST. That room has its own PIN, TEST_PIN in .dev.vars.
 */
import { existsSync, readFileSync } from "node:fs";
import WebSocket from "ws";
import type { Question } from "../src/game-rules.ts";
import { prepare, type Checker } from "../src/prepare.ts";
import { compareRows } from "../../shared/board.ts";
import { TIME, type HostAction, type HostDesk, type Me, type Row, type ToClient, type ToServer } from "../../shared/protocol.ts";
import { DEFAULTS } from "../../shared/settings.ts";

const args = process.argv.slice(2), live = args.includes("--live"), COUNT = Number(args.find((a) => /^\d+$/.test(a)) ?? 150);
const setting = (file: string, key: string) => (existsSync(file) ? new RegExp(`^${key}=(.+)$`, "m").exec(readFileSync(file, "utf8"))?.[1].trim() : undefined);
const SERVER = live ? setting("site/.env.production", "VITE_SERVER") : "ws://127.0.0.1:8787";
const PIN = setting(".dev.vars", "TEST_PIN"), ORIGIN = "https://matthiaschanjk.github.io";
if (!SERVER || !PIN || !existsSync("server/questions.json")) {
  console.error("Missing: the server address (site/.env.production), TEST_PIN (.dev.vars) or server/questions.json (npm run import).");
  process.exit(1);
}

const bank: Question[] = JSON.parse(readFileSync("server/questions.json", "utf8"));
const byText = new Map(bank.map((q) => [q.category + q.text, q]));
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const between = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T,>(list: T[]) => list[Math.floor(Math.random() * list.length)];
/** Prepared before the round. Doing it during the round would hold up all the bots at once and look like a slow server. */
const checkers = new Map<string, Checker>();
const checker = (q: Question) => checkers.get(q.id)!;
function connect() {
  const ws = new WebSocket(`${SERVER}/room/TEST`, { origin: ORIGIN, perMessageDeflate: false });
  const ping = setInterval(() => { if (ws.readyState === 1) ws.send("ping"); }, TIME.ping);
  ws.on("close", () => clearInterval(ping));
  return ws;
}

const LONGEST = 75_000; // a normal run takes about 50 seconds
const lags: number[] = [];
let lastBeat = performance.now();
setInterval(() => { const now = performance.now(); lags.push(Math.max(0, now - lastBeat - 10)); lastBeat = now; }, 10);
const replies: number[] = [], joins: number[] = [], problems: string[] = [];
let received = 0, hints = 0, wrong = 0;

class Bot {
  me: Me | null = null;
  rows = new Map<string, Row>();
  points: number[] = [];
  boards: number[] = []; // when each leaderboard update arrived
  resumed: boolean | null = null;
  finished = false;
  heard = ""; // the last thing the server said, in case this bot gets stuck
  name: string; dropAt: number;
  #ws!: WebSocket;
  #sent = new Map<number, number>(); #n = 0;
  #question: Question | null = null; #answer = ""; #expected = 0; #clockFrom = 0; #away: { i: number; left: number } | null = null;
  #ready!: () => void; #started = 0; #leaving = false;

  constructor(name: string, dropAt: number) { this.name = name; this.dropAt = dropAt; }
  enter() {
    this.#started = performance.now();
    return new Promise<void>((ready) => { this.#ready = ready; this.#open(); });
  }
  #open() {
    const ws = (this.#ws = connect());
    ws.on("open", () => this.#send({ t: "hello", as: "player", token: this.me?.token }));
    ws.on("message", (data) => { const text = String(data); received += text.length; if (text !== "pong") this.#hear(JSON.parse(text)); });
    ws.on("error", (e) => problems.push(`${this.name}: ${e.message}`));
    ws.on("close", (code, why) => { if (!this.#away && !this.#leaving) problems.push(`${this.name}: the server closed the connection (${code} ${why})`); });
  }
  #send(msg: ToServer) { if (this.#ws.readyState === 1) this.#ws.send(JSON.stringify(msg)); }
  /** Sends something the server has to reply to, and remembers when. */
  #ask(msg: Extract<ToServer, { t: "guess" | "next" }>) { this.#sent.set(++this.#n, performance.now()); this.#send({ ...msg, n: this.#n }); }

  #hear(msg: ToClient) {
    if (msg.t !== "rows") this.heard = JSON.stringify(msg).slice(0, 160);
    if ("n" in msg && msg.n !== undefined && this.#sent.has(msg.n)) { replies.push(performance.now() - this.#sent.get(msg.n)!); this.#sent.delete(msg.n); }
    if (msg.t === "hi") {
      if (!msg.me) return this.#send({ t: "join", name: this.name, buddy: Math.floor(Math.random() * 4) });
      if (!this.me) { joins.push(performance.now() - this.#started); this.#ready(); }
      this.me = msg.me; this.rows = new Map(msg.rows.map((r) => [r.id, r]));
    }
    if (msg.t === "rows") { this.boards.push(performance.now()); for (const r of msg.rows) this.rows.set(r.id, r); for (const id of msg.gone) this.rows.delete(id); }
    if (msg.t === "closed-door" || msg.t === "bye") problems.push(`${this.name}: was turned away (${msg.why})`);
    if (msg.t === "q") void this.#play(msg);
    if (msg.t === "hint") { hints++; void wait(between(150, 500)).then(() => this.#guess(msg.i, msg.text)); }
    if (msg.t === "no") { wrong++; void wait(between(150, 500)).then(() => this.#guess(msg.i, this.#answer)); }
    if (msg.t === "result") {
      if (msg.got.pts !== this.#expected || msg.i !== this.points.length) problems.push(`${this.name}: question ${msg.i + 1} gave ${msg.got.pts} for "${msg.got.typed}", expected ${this.#expected}`);
      this.points.push(msg.got.pts);
      if (this.points.length < 7) void wait(between(200, 900)).then(() => this.#ask({ t: "next", i: msg.i }));
    }
    if (msg.t === "recap") this.finished = true;
  }

  async #play({ i, category, text, read, left }: Extract<ToClient, { t: "q" }>) {
    if (this.#away) { // just reconnected: the same question, and the clock kept running
      const expected = this.#away.left - (performance.now() - this.#clockFrom);
      this.resumed = this.#away.i === i && read === 0 && Math.abs(left - expected) < 1_500;
      if (!this.resumed) problems.push(`${this.name}: dropped on question ${this.#away.i + 1} and came back to ${i + 1} with ${left} ms left, expected about ${Math.round(expected)}`);
      this.#away = null;
    } else {
      const q = (this.#question = byText.get(category + text) ?? null);
      if (!q) return problems.push(`${this.name}: got a question that isn't in server/questions.json: ${text}`);
      const names = Object.values(q.tiers).flat(2); // any answer in any of its spellings
      this.#answer = pick(names);
      const r = checker(q)(this.#answer);
      this.#expected = r.result === "accepted" ? r.points : -1;
      this.#clockFrom = performance.now() + read;
      await wait(read + between(200, 2_300));
      if (i === this.dropAt) {
        this.#away = { i, left }; this.#ws.terminate();
        return void wait(between(500, 4_000)).then(() => this.#open());
      }
    }
    const roll = Math.random(), name = this.#answer;
    if (roll < 0.2) this.#guess(i, pick(["asdfgh", "no idea lah", "something blue", "my roommate", "banana bread recipe", "idk"]) + (roll < 0.1 ? Math.floor(roll * 1e4) : ""));
    else if (roll < 0.4 && name.length > 5) { const at = 1 + Math.floor(Math.random() * (name.length - 2)); this.#guess(i, name.slice(0, at) + name.slice(at + 1)); }
    else this.#guess(i, name);
  }
  #guess(i: number, text: string) {
    const r = checker(this.#question!)(text);
    if (r.result === "accepted") this.#expected = r.points; // a "wrong" guess or a typo can happen to be another answer
    this.#ask({ t: "guess", i, text });
  }
  leave() { this.#leaving = true; this.#ws.close(); }
}

class Host {
  #ws!: WebSocket; #n = 0; #waiting = new Map<number, (m: Extract<ToClient, { t: "host" }>) => void>();
  rows: Row[] = []; desk: HostDesk | null = null; phase = "";
  enter() {
    return new Promise<void>((ready, fail) => {
      const ws = (this.#ws = connect());
      ws.on("open", () => ws.send(JSON.stringify({ t: "hello", as: "host", pin: PIN } satisfies ToServer)));
      ws.on("error", fail);
      ws.on("message", (data) => {
        if (String(data) === "pong") return;
        const msg: ToClient = JSON.parse(String(data));
        if (msg.t === "host-in" && msg.error !== undefined) fail(new Error(msg.error));
        if (msg.t === "hi") { this.rows = msg.rows; this.phase = msg.room.phase; }
        if (msg.t === "room") this.phase = msg.room.phase;
        if (msg.t === "desk") { this.desk = msg.desk; ready(); }
        if (msg.t === "host") { this.#waiting.get(msg.n)?.(msg); this.#waiting.delete(msg.n); }
      });
    });
  }
  do(action: HostAction) {
    return new Promise<unknown>((done, fail) => {
      this.#waiting.set(++this.#n, (m) => (m.error ? fail(new Error(m.error)) : done(m.data)));
      this.#ws.send(JSON.stringify({ t: "host", n: this.#n, ...action } satisfies ToServer));
    });
  }
  leave() { this.#ws.close(); }
}

for (const q of bank) checkers.set(q.id, prepare(q));
const host = new Host();
await host.enter();
if (host.phase === "countdown" || host.phase === "open") await host.do({ do: "end" });
await host.do({ do: "new-game" }); await host.do({ do: "settings", settings: DEFAULTS });
const theirs = (await host.do({ do: "export" })) as Question[], bare = (list: Question[]) => JSON.stringify(list.map(({ id, category, text, ignore, tiers }) => [id, category, text, ignore, tiers]));
if (bare(theirs) !== bare(bank)) { console.log("The TEST room's bank differs from server/questions.json, so it is being replaced."); await host.do({ do: "import", questions: bank.map((q) => ({ ...q, on: true })) }); }
await wait(1_200);
const before = host.desk?.written ?? 0;

console.log(`${COUNT} players join ${SERVER} at the same moment...`);
const droppers = Math.round(COUNT / 5);
const bots = Array.from({ length: COUNT }, (_, i) => new Bot(`Bot ${i + 1}`, i < droppers ? 1 + (i % 5) : -1));
await Promise.race([Promise.all(bots.map((b) => b.enter())), wait(20_000)]);
console.log(`${bots.filter((b) => b.me).length} are in. The round starts.`);
const from = performance.now();
lags.length = 0;
await host.do({ do: "start" });
while (host.phase !== "closed" && performance.now() - from < LONGEST) await wait(100);
if (host.phase !== "closed") problems.push(...bots.filter((b) => !b.finished).slice(0, 4).map((b) => `${b.name} got stuck after ${b.points.length} answers; last heard ${b.heard}`));
const took = (performance.now() - from) / 1000;
await wait(2_500); // the last leaderboard update

const written = (host.desk?.written ?? 0) - before;
const judge = new Host();
await judge.enter();
const byId = (a: Row, b: Row) => (a.id < b.id ? -1 : 1), truth = JSON.stringify([...judge.rows].sort(byId)), order = [...judge.rows].sort(compareRows("round")).map((r) => r.id).join();
const at = (list: number[], share: number) => [...list].sort((a, b) => a - b)[Math.max(0, Math.ceil(list.length * share) - 1)] ?? NaN;
const scored = judge.rows.reduce((n, r) => n + r.q.filter((p) => p > 0).length, 0);
const right = bots.filter((b) => b.me && JSON.stringify(judge.rows.find((r) => r.id === b.me!.id)?.q) === JSON.stringify(b.points)).length;
const boards = bots.filter((b) => JSON.stringify([...b.rows.values()].sort(byId)) === truth && [...b.rows.values()].sort(compareRows("round")).map((r) => r.id).join() === order).length;
const back = bots.filter((b) => b.resumed).length;
const gaps = bots.flatMap((b) => b.boards.slice(1).map((t, i) => t - b.boards[i]));

const checks: [boolean, string][] = [
  [scored === COUNT * 7 && right === COUNT, `${scored.toLocaleString("en")} of ${(COUNT * 7).toLocaleString("en")} answers scored, and ${right} of ${COUNT} players have exactly the points they should`],
  [back === droppers, `${back} of ${droppers} dropped players came back to the same question with the right time left`],
  [boards === COUNT, `${boards} of ${COUNT} players' leaderboards match the server's`],
  [at(replies, 0.95) <= 500, `95% of ${replies.length.toLocaleString("en")} replies within ${at(replies, 0.95).toFixed(0)} ms (half within ${at(replies, 0.5).toFixed(0)}, slowest ${Math.max(...replies).toFixed(0)})`],
  [written > 0 && written < 5_500, `${written.toLocaleString("en")} database rows written for joining and the round`],
  // Counted over the whole test: a hiccup on this computer can make two updates look closer together than they were sent.
  [Math.max(...bots.map((b) => b.boards.length / ((b.boards.at(-1)! - b.boards[0]) / 1000 + 1))) <= 1.02 && at(gaps, 0.5) > 980, `leaderboard updates at most once a second (typically ${at(gaps, 0.5).toFixed(0)} ms apart)`],
  [problems.length === 0, problems.length ? `${problems.length} problems: ${problems.slice(0, 5).join(" | ")}` : "no unexpected messages or errors"],
];
console.log(`\nThe round took ${took.toFixed(0)} s. ${hints} "did you mean", ${wrong} "not on our list". 95% joined within ${at(joins, 0.95).toFixed(0)} ms. Each phone received about ${(received / COUNT / 1024).toFixed(0)} KB. This program's own delays: 95% under ${at(lags, 0.95).toFixed(0)} ms, longest ${Math.max(...lags).toFixed(0)} ms.`);
for (const [ok, text] of checks) console.log(`${ok ? "PASS" : "FAIL"}  ${text}`);
for (const b of bots) b.leave();
host.leave(); judge.leave();
await wait(300);
process.exit(checks.every(([ok]) => ok) ? 0 : 1);
