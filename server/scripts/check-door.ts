/**
 * Checks from the outside that the server lets nobody in who shouldn't be, and that players can't see too much.
 *   npm run check:door              the server on this computer
 *   npm run check:door -- --live    the real one
 */
import { existsSync, readFileSync } from "node:fs";
import WebSocket from "ws";

const live = process.argv.includes("--live");
const setting = (file: string, key: string) => (existsSync(file) ? new RegExp(`^${key}=(.+)$`, "m").exec(readFileSync(file, "utf8"))?.[1].trim() : undefined);
const SERVER = (live ? setting("site/.env.production", "VITE_SERVER") : "ws://127.0.0.1:8787")!, PIN = setting(".dev.vars", "TEST_PIN")!;
const SITE = "https://matthiaschanjk.github.io", NOWHERE = "ZZ" + Math.random().toString(36).slice(2, 8).toUpperCase();
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const results: [boolean, string][] = [];
const check = (ok: boolean, text: string) => { results.push([ok, text]); };

/** A connection that remembers what it was told. */
async function visit(room: string, origin: string | undefined = SITE) {
  const heard: any[] = [], ws = new WebSocket(`${SERVER}/room/${room}`, { origin });
  let refused = 0, closed = 0;
  ws.on("message", (d) => { const text = String(d); if (text !== "pong") heard.push(JSON.parse(text)); });
  ws.on("unexpected-response", (_, r) => { refused = r.statusCode ?? 0; }); ws.on("error", () => {}); ws.on("close", (code) => { closed = code; });
  for (let i = 0; i < 400 && ws.readyState === 0 && !refused; i++) await wait(50); // a room's very first connection can be slow
  const say = async (msg: unknown, ms = 500) => { heard.length = 0; ws.send(typeof msg === "string" ? msg : JSON.stringify(msg)); await wait(ms); return [...heard]; };
  return { say, heard, leave: () => ws.close(), get refused() { return refused; }, get closed() { return closed; } };
}

const home = await fetch(SERVER.replace(/^ws/, "http") + "/"), odd = await fetch(SERVER.replace(/^ws/, "http") + "/questions.json");
check(home.status === 200 && odd.status === 404, "the address itself shows nothing but a short text");

const strangers = await Promise.all(["https://example.com", "https://matthiaschanjk.github.io.example.com", "http://localhost.example.com", undefined].map((o) => visit("TEST", o === undefined ? "" : o)));
check(strangers.every((s) => s.refused === 403), `other websites are refused (${strangers.map((s) => s.refused).join(", ")})`);

const early = await visit(NOWHERE);
check((await early.say({ t: "hello", as: "player" }))[0]?.t === "closed-door" && (await early.say({ t: "join", name: "Sam", buddy: 0 }))[0]?.t === "closed-door", "nobody can join a room the host hasn't opened");
check((await early.say({ t: "host", n: 1, do: "export" })).every((m) => m.t === "closed-door"), "that room gives nothing away either");

const thief = await visit(NOWHERE);
const answers = [await thief.say({ t: "hello", as: "host", pin: "0000" }), await thief.say({ t: "hello", as: "host", pin: PIN }), await thief.say({ t: "hello", as: "host" }), await thief.say({ t: "hello", as: "host", pass: "a".repeat(64) }), await thief.say({ t: "hello", as: "host", pin: { length: 1 } })];
check(answers.every((a) => a.length === 1 && a[0].t === "host-in" && a[0].error !== undefined && !a[0].pass), "wrong PINs, the TEST room's PIN and made-up passes don't open another room");
const skipped: string[] = [];
if (answers[0][0]?.error?.includes("no host PIN")) skipped.push("guessing PINs is slowed down: can't be checked until HOST_PIN is set");
else {
for (let i = 0; i < 8; i++) await thief.say({ t: "hello", as: "host", pin: "try" + i }, 60);
await wait(1_000);
check((await thief.say({ t: "hello", as: "host", pin: "one more" })).some((m) => /too many/i.test(m.error)), "guessing PINs is slowed down");
await wait(live ? 15_000 : 0); // long enough for an idle room to go to sleep
check((await thief.say({ t: "hello", as: "host", pin: "and another" })).some((m) => /too many/i.test(m.error)), "and waiting for the room to fall asleep doesn't help");
}

const host = await visit("TEST"), welcome = await host.say({ t: "hello", as: "host", pin: PIN }, 1_500), pass = welcome.find((m) => m.t === "host-in")?.pass;
check(!!pass, "the right PIN opens the host's desk");
const act = async (action: object) => (await host.say({ t: "host", n: 7, ...action })).find((m) => m.t === "host");
await act({ do: "end" }); await act({ do: "new-game" });
const again = await visit("TEST");
check((await again.say({ t: "hello", as: "host", pass })).some((m) => m.t === "desk"), "a refreshed host page gets back in with its pass");

const player = await visit("TEST");
await player.say({ t: "hello", as: "player" });
const joined = await player.say({ t: "join", name: "<b>Sam</b>", buddy: 1 }), me = joined.find((m) => m.t === "hi")?.me;
check(me?.name === "<b>Sam</b>", "a player can join, and a name is kept as plain text");
const snoop = [...(await player.say({ t: "host", n: 1, do: "export" })), ...(await player.say({ t: "host", n: 2, do: "drawn" })), ...(await player.say({ t: "host", n: 3, do: "start" })), ...(await player.say({ t: "host", n: 4, do: "lock", on: true }))];
check(!snoop.some((m) => m.t === "host" || m.t === "room"), "a player's host commands are ignored");
const drawn = (await act({ do: "drawn" })).data as { text: string }[];
await act({ do: "start" }); await wait(4_000);
const locked = [...(await player.say({ t: "answers", n: 1, i: 0 })), ...(await player.say({ t: "player", n: 2, id: me?.id }))].filter((m) => m.t === "answers" || m.t === "player");
check(locked.length === 2 && locked[0].tiers === null && locked[1].items === null, "answers are locked while the round is open");
const rejoined = await visit("TEST"), told = await rejoined.say({ t: "hello", as: "player", token: me?.token }), question = told.find((m) => m.t === "q");
check(question?.text === drawn[0].text && !drawn.slice(1).some((q) => JSON.stringify(told).includes(q.text)), "a reconnecting player is told their own question and none of the others");
check(player.closed === 4000, "and the older tab is closed");

for (const junk of ["", "null", "[]", "5", '"x"', "{", '{"t":"guess"}', '{"t":"guess","i":0,"text":{}}', '{"t":"next","i":"0"}', '{"t":"nonsense"}', '{"t":"join","name":5}']) await rejoined.say(junk, 30);
check(rejoined.closed === 0 && (await rejoined.say({ t: "answers", n: 9, i: 0 })).some((m) => m.t === "answers"), "junk messages are ignored and do no harm");
await rejoined.say("x".repeat(5_000));
check(rejoined.closed === 1009, "a very long message from a phone ends the connection");
await act({ do: "lock", on: true });
const late = await visit("TEST"), turned = [...(await late.say({ t: "hello", as: "player" })), ...(await late.say({ t: "join", name: "Late", buddy: 0 }))];
check(turned.some((m) => m.t === "closed-door" && m.why === "locked") && !turned.some((m) => m.me), "nobody new gets into a locked room");
const back = await visit("TEST"); check((await back.say({ t: "hello", as: "player", token: me?.token })).some((m) => m.me?.id === me?.id), "but a player who is in can come back to it");
await act({ do: "end" }); await act({ do: "new-game" });
check((await late.say({ t: "join", name: "Late", buddy: 0 })).some((m) => m.me?.name === "Late"), "and a new game unlocks it"); await act({ do: "new-game" });

for (const [ok, text] of results) console.log(`${ok ? "PASS" : "FAIL"}  ${text}`);
for (const text of skipped) console.log(`SKIP  ${text}`);
for (const v of [...strangers, early, thief, host, again, player, rejoined, late, back]) v.leave();
await wait(300);
process.exit(results.every(([ok]) => ok) ? 0 : 1);
