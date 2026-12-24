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
const stage = () => player.stage.value, guesses = () => sent.flatMap((m) => (m.t === "guess" ? [m.text] : []));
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
test("a locked room says so, and lets the phone in as soon as the host unlocks it", () => {
  const locked = (phase: Phase, on: boolean) => ({ ...room(phase), locked: on });
  hear({ t: "hi", room: locked("open", true), got: [], rows: [] }); expect(stage()).toEqual({ is: "door", why: "locked" });
  hear({ t: "room", room: locked("closed", true) }); expect(stage()).toEqual({ is: "door", why: "locked" }); // the round is over, but the room is still locked
  hear({ t: "room", room: locked("closed", false) }); expect(stage()).toMatchObject({ is: "join" });
});
test("someone who is typing a name when the host locks the room is told when they send it", () => {
  hear({ t: "hi", room: room("lobby"), got: [], rows: [] }); hear({ t: "room", room: { ...room("lobby"), locked: true } });
  expect(stage()).toMatchObject({ is: "join" });
  player.join("Sam", 1); hear({ t: "closed-door", why: "locked" });
  expect(stage()).toEqual({ is: "door", why: "locked" });
});
test("a lock changes nothing for a phone that is in, but someone the host takes out stays out", () => {
  join(); hear({ t: "room", room: { ...room("lobby"), locked: true } }); expect(stage()).toEqual({ is: "lobby" });
  hear({ t: "bye", why: "removed" }); expect(stage()).toEqual({ is: "door", why: "locked" });
});
test("after a new game in a locked room everyone is asked to join again", () => {
  hear({ t: "hi", room: { ...room("closed"), locked: true }, me, got: [], rows: [row("a")] });
  hear({ t: "bye", why: "new-game" }); hear({ t: "room", room: { ...room("lobby", 0), locked: false } });
  expect(stage()).toMatchObject({ is: "join", note: expect.stringContaining("new game") });
});
test("a new phone starts with a random buddy, and one that has played before with its own", () => {
  vi.spyOn(Math, "random").mockReturnValue(0.6); open(); expect(player.buddy.value).toBe(2);
  vi.spyOn(Math, "random").mockReturnValue(0.99); open(); expect(player.buddy.value).toBe(3);
  player.join("Sam", 0); open(); expect(player.buddy.value).toBe(0);
  vi.restoreAllMocks();
});
test("team scores come when a round is over, stay for the podium and go when the next round starts", () => {
  const teams = [{ b: 1, n: 3, round: 300, total: 300 }];
  join("open"); hear({ t: "room", room: room("closed") }); hear({ t: "best", round: 1, items: [], teams }); expect(player.teams.value).toEqual(teams);
  hear({ t: "room", room: room("podium") }); expect(player.teams.value).toEqual(teams);
  hear({ t: "room", room: room("countdown", 2, 3_000) }); expect(player.teams.value).toEqual([]);
  hear({ t: "hi", room: room("closed", 2), me, got: [], rows: [row("a")], best: [], teams }); expect(player.teams.value).toEqual(teams);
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
test("while an answer is on its way the phone knows, and pressing twice sends it once", () => {
  atQuestion(); expect(player.waiting.value).toBe(null);
  player.draft.value = "banana"; player.guess(); player.guess();
  expect(player.waiting.value).toMatchObject({ i: 0, guess: "banana" });
  expect(guesses()).toEqual(["banana"]);
  player.draft.value = "dog"; player.guess(); // another answer may always follow
  expect(guesses()).toEqual(["banana", "dog"]);
  const [first, second] = sent.flatMap((m) => (m.t === "guess" ? [m.n] : []));
  hear({ t: "no", i: 0, text: "banana", n: first }); expect([player.waiting.value?.guess, player.draft.value]).toEqual(["dog", "dog"]); // that was the reply to the first
  hear({ t: "no", i: 0, text: "dog", n: second }); expect([player.waiting.value, player.draft.value]).toEqual([null, ""]);
});
test("an answer that gets no reply can be pressed again after two seconds", () => {
  atQuestion(); player.draft.value = "banana"; player.guess(); vi.advanceTimersByTime(1_900); player.guess();
  expect(guesses()).toHaveLength(1);
  vi.advanceTimersByTime(200); player.guess();
  expect(guesses()).toHaveLength(2);
});
test("an answer that was on its way when the connection dropped is sent again on the same question", () => {
  atQuestion(3); player.draft.value = "dog"; player.guess();
  hear({ t: "hi", room: room("open"), me, got: [], rows: [] }); hear(q(3, 0, 18_000));
  expect(guesses()).toEqual(["dog", "dog"]);
  hear({ t: "no", i: 3, text: "dog" }); hear({ t: "hi", room: room("open"), me, got: [], rows: [] }); hear(q(3, 0, 15_000));
  expect(guesses()).toHaveLength(2); // it had its reply, so there is nothing to repeat
});
test("but not when the server had already accepted it, or the question is over", () => {
  atQuestion(3); player.draft.value = "dog"; player.guess(); hear({ t: "result", i: 3, got: got(60), auto: 8_000, again: true });
  expect([stage().is, guesses(), player.waiting.value]).toEqual(["card", ["dog"], null]);
  hear(q(4)); vi.advanceTimersByTime(3_100); player.draft.value = "cat"; player.guess(); hear(q(5));
  expect([guesses(), player.waiting.value, player.draft.value]).toEqual([["dog", "cat"], null, ""]);
});
test("a tap on Next shows at once, and is repeated if the connection dropped before the next question came", () => {
  atQuestion(); hear({ t: "result", i: 0, got: got(10), auto: 11_000 }); player.landed(); player.next(); player.next();
  const nexts = () => sent.filter((m) => m.t === "next").length;
  expect([player.waiting.value, nexts()]).toMatchObject([{ i: 0 }, 1]);
  hear({ t: "hi", room: room("open"), me, got: [got(10)], rows: [] }); hear({ t: "result", i: 0, got: got(10), auto: 8_000, again: true });
  expect([player.waiting.value, nexts()]).toMatchObject([{ i: 0 }, 2]);
  hear(q(1)); expect(player.waiting.value).toBe(null);
});
test("the host ending the round just after a tap on Next leads to the results, not to an empty page", () => {
  atQuestion(); hear({ t: "result", i: 0, got: got(10), auto: 11_000 }); player.landed(); player.next(); hear({ t: "room", room: room("closed") });
  expect(stage().is).toBe("results");
});
test("and the same when the round ended while the phone was reconnecting", () => {
  atQuestion(); hear({ t: "result", i: 0, got: got(10), auto: 11_000 }); player.landed(); player.next();
  hear({ t: "hi", room: room("closed"), me, got: [got(10)], rows: [] }); hear(recap(false));
  expect(stage().is).toBe("results");
});
test("wrong answers are listed until the next question, each of them once", () => {
  atQuestion(); for (const text of ["banana", "zebra crossing", "Banana"]) hear({ t: "no", i: 0, text });
  expect(player.tried.value).toEqual(["zebra crossing", "Banana"]); // the latest comes last
  hear({ t: "hi", room: room("open"), me, got: [], rows: [] }); hear(q(0, 0, 9_000)); expect(player.tried.value).toHaveLength(2);
  hear(q(1)); expect(player.tried.value).toEqual([]);
});
test("the player's place counts everyone in this round, and what one answer did to it", () => {
  join("open"); expect(player.place()).toBe(null);
  hear(q(0)); hear({ t: "rows", rows: [row("a", [-1]), row("b", [100]), row("c", [30, -1]), row("d", [10]), row("late")], gone: [] });
  hear({ t: "result", i: 0, got: got(60), auto: 11_000 });
  expect(player.place()).toEqual({ at: 2, of: 4 });
  expect(player.place(0)).toEqual({ at: 4, of: 4 });
});
test("the best answers of a round come with its end, or with the list after reconnecting, and go when the next one starts", () => {
  const best = [{ category: "Blue", text: "Name a blue animal", blank: 0 }];
  join("open"); expect(player.best.value).toEqual([]);
  hear({ t: "best", round: 1, items: best }); expect(player.best.value).toEqual(best);
  hear({ t: "room", room: room("countdown", 2, 3_000) }); expect(player.best.value).toEqual([]);
  hear({ t: "hi", room: room("closed"), me, got: [], rows: [], best }); expect(player.best.value).toEqual(best);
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
