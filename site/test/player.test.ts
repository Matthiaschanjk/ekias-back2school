import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { DEFAULTS } from "../../shared/settings.ts";
import type { Got, Phase, RoomInfo, Row, ToClient, ToServer } from "../../shared/protocol.ts";
import { Player } from "../src/player.ts";

let sent: ToServer[], hear: (m: ToClient) => void, hello: () => ToServer, player: Player, kept: Map<string, string>;
beforeEach(() => {
  vi.useFakeTimers(); sent = []; kept = new Map();
  vi.stubGlobal("localStorage", { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) });
  open();
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
/** Open the page, with whatever the phone has kept from before. */
function open() { player = new Player("DEMO", (h, r) => { hello = h; hear = r; return { send: (m) => void sent.push(m), open() {}, stop() {} }; }); }

const room = (phase: Phase, round = 1, wait = 0): RoomInfo => ({ code: "DEMO", phase, round, wait, settings: DEFAULTS });
const me = { id: "a", token: "secret", name: "Sam", buddy: 1 };
const got = (pts: number, typed = pts ? "dog" : ""): Got => ({ typed, name: pts ? "Dog" : "", pts, ms: 1_000 });
const row = (id: string, q: number[] = []): Row => ({ id, n: id, b: 0, q, ms: 0, pt: 0, pm: 0, f: 0 });
const q = (i: number, read = 3_000, left = 25_000): ToClient => ({ t: "q", i, category: "Blue", text: "Name a blue animal " + i, read, left });
const recap = (isOpen: boolean): ToClient => ({ t: "recap", round: 1, open: isOpen, items: [] });
const stage = () => player.stage.value;
const join = (phase: Phase = "lobby") => hear({ t: "hi", room: room(phase), me, got: [], rows: [row("a")] });
/** Joined, and question i has been on screen long enough for its clock to run. */
const atQuestion = (i = 0) => { join("open"); hear(q(i)); vi.advanceTimersByTime(3_100); };

test("a new phone is asked for a name, and joining keeps its token for later", () => {
  hear({ t: "hi", room: room("lobby"), got: [], rows: [] });
  expect(stage()).toMatchObject({ is: "join" });
  player.join("Sam", 1); join();
  expect(sent.at(-1)).toEqual({ t: "join", name: "Sam", buddy: 1 });
  expect(stage()).toEqual({ is: "lobby" });
  open();
  expect(hello()).toEqual({ t: "hello", as: "player", token: "secret" });
  expect([player.name.value, player.buddy.value]).toEqual(["Sam", 1]);
});
test("a room the host hasn't opened yet says so", () => {
  hear({ t: "closed-door", why: "no-room" });
  expect(stage()).toEqual({ is: "door", why: "no-room" });
});
test("a phone waiting outside is let in as soon as the host opens the room", () => {
  hear({ t: "closed-door", why: "no-room" }); hear({ t: "room", room: room("lobby", 0) });
  expect(stage()).toMatchObject({ is: "join" });
});
test("coming back in the middle of a question goes straight to it, without a glimpse of the lobby", () => {
  const seen: string[] = []; player.stage.subscribe((s) => void seen.push(s.is));
  atQuestion(3); hear({ t: "hi", room: room("open"), me, got: [got(10), got(10), got(10)], rows: [] }); hear(q(3, 0, 12_000));
  expect(stage()).toMatchObject({ is: "question", i: 3, ends: performance.now() + 12_000 });
  expect(seen).not.toContain("lobby");
});
test("an accepted answer drops, then shows its card; a miss goes straight to the card", () => {
  atQuestion(); hear({ t: "result", i: 0, got: got(60), auto: 11_000 });
  expect(stage()).toMatchObject({ is: "drop", got: { pts: 60 } });
  player.landed();
  expect(stage()).toMatchObject({ is: "card", got: { pts: 60 } });
  hear(q(1)); hear({ t: "result", i: 1, got: got(0), auto: 8_000 });
  expect(stage()).toMatchObject({ is: "card", got: { pts: 0 } });
  expect(player.got.value.map((g) => g.pts)).toEqual([60, 0]);
});
test("after reconnecting on a result there is no second drop", () => {
  join("open"); hear({ t: "result", i: 0, got: got(60), auto: 8_000, again: true });
  expect(stage()).toMatchObject({ is: "card" });
});
test("Next asks for the next question, but after the last one it shows the results", () => {
  atQuestion(5); hear({ t: "result", i: 5, got: got(10), auto: 11_000 }); player.landed(); player.next();
  expect(sent.at(-1)).toMatchObject({ t: "next", i: 5 });
  hear(q(6)); hear({ t: "result", i: 6, got: got(10), auto: 11_000 }); hear(recap(true));
  expect(stage()).toMatchObject({ is: "drop" });
  player.landed(); player.next();
  expect(stage()).toEqual({ is: "results" });
  expect(sent.at(-1)).toMatchObject({ t: "next", i: 5 });
});
test("the last card leaves by itself when its time is up", () => {
  atQuestion(6); hear({ t: "result", i: 6, got: got(10), auto: 11_000 }); hear(recap(true)); player.landed();
  vi.advanceTimersByTime(10_900); expect(stage().is).toBe("card");
  vi.advanceTimersByTime(200); expect(stage().is).toBe("results");
});
test("when the host ends the round, a drop is still shown to the end and then come the results", () => {
  atQuestion(2); hear({ t: "result", i: 2, got: got(100), auto: 11_000 }); hear({ t: "room", room: room("closed") }); hear(recap(false));
  expect(stage().is).toBe("drop");
  player.landed(); player.next();
  expect(stage().is).toBe("results");
});
test("when the host ends the round during a question, the results come at once", () => {
  atQuestion(2); hear({ t: "room", room: room("closed") }); hear(recap(false));
  expect(stage().is).toBe("results");
});
test("a suggestion is put in the answer box, and a wrong guess empties it", () => {
  atQuestion(); player.draft.value = "wethervane"; player.guess();
  expect(sent.at(-1)).toMatchObject({ t: "guess", i: 0, text: "wethervane" });
  hear({ t: "hint", i: 0, text: "Weathervane" });
  expect([player.draft.value, player.reply.value]).toEqual(["Weathervane", { is: "hint", text: "Weathervane" }]);
  player.draft.value = "banana"; player.guess(); hear({ t: "no", i: 0, text: "banana" });
  expect([player.draft.value, player.reply.value]).toEqual(["", { is: "no", text: "banana" }]);
});
test("typing on after sending a guess isn't wiped when the reply comes", () => {
  atQuestion(); player.draft.value = "banana"; player.guess(); player.draft.value = "banana sp"; hear({ t: "no", i: 0, text: "banana" });
  expect(player.draft.value).toBe("banana sp");
});
test("an answer sent while the question can only be read goes out as soon as the clock starts", () => {
  join("open"); hear(q(0)); player.draft.value = "dog"; player.guess();
  expect(sent.filter((m) => m.t === "guess")).toEqual([]);
  vi.advanceTimersByTime(3_050);
  expect(sent.filter((m) => m.t === "guess")).toMatchObject([{ i: 0, text: "dog" }]);
});
test("when the clock runs out, the phone tells the server once", () => {
  atQuestion(); vi.advanceTimersByTime(24_800); expect(sent.filter((m) => m.t === "up")).toEqual([]);
  vi.advanceTimersByTime(2_000); expect(sent.filter((m) => m.t === "up")).toEqual([{ t: "up", i: 0 }]);
});
test("a new game goes back to the name box with the same name; being removed says why", () => {
  player.join("Sam", 1); join(); hear({ t: "bye", why: "new-game" });
  expect(stage()).toMatchObject({ is: "join", note: expect.stringContaining("new game") }); expect(player.name.value).toBe("Sam");
  expect(hello()).toEqual({ t: "hello", as: "player" }); // the old token is forgotten
  join(); hear({ t: "bye", why: "removed" });
  expect(stage()).toMatchObject({ is: "join", note: expect.stringContaining("host") });
});
test("points the host gives later are added, and the player is told", () => {
  atQuestion(); hear({ t: "result", i: 0, got: got(0), auto: 8_000 }); hear({ t: "credit", round: 1, i: 0, got: got(85, "unicorn") });
  expect(player.got.value).toMatchObject([{ pts: 85 }]);
  expect(player.notice.value).toMatch(/unicorn.*85/);
});
test("a new round starts from the rim again", () => {
  atQuestion(); hear({ t: "result", i: 0, got: got(60), auto: 11_000 }); hear({ t: "room", room: room("countdown", 2, 3_000) });
  expect(stage()).toMatchObject({ is: "countdown", until: performance.now() + 3_000 });
  expect(player.got.value).toEqual([]);
});
test("leaderboard updates change, add and remove rows", () => {
  join(); hear({ t: "rows", rows: [row("a", [10]), row("b")], gone: [] }); hear({ t: "rows", rows: [], gone: ["b"] });
  expect([...player.rows.value.values()]).toEqual([row("a", [10])]);
});
test("someone who joins between rounds waits in the lobby", () => {
  join("closed"); expect(stage()).toEqual({ is: "lobby" });
});
test("asking for the accepted answers returns what the server sends back", async () => {
  join("closed"); const answers = player.ask({ t: "answers", i: 2 });
  const { n } = sent.at(-1) as { n: number }; hear({ t: "answers", n, i: 2, tiers: { 10: ["Ant"] } });
  expect(await answers).toMatchObject({ tiers: { 10: ["Ant"] } });
});
