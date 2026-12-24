import { beforeEach, describe, expect, test } from "vitest";
import { DEFAULTS } from "../../shared/settings.ts";
import type { Row } from "../../shared/protocol.ts";
import { Room, sampleBank } from "./helpers.ts";

let room: Room;
beforeEach(() => { room = new Room(); });
const crowd = (n: number) => Array.from({ length: n }, (_, i) => room.join("P" + i));
const finish = (id: string, text = "ant") => { for (let i = room.last(id, "q")!.i; i < 7; i++) room.answer(id, text); };
const drawn = () => room.game.drawn().map((q) => q.id);
const playRound = (id: string) => { room.begin(); finish(id); };

describe("leaderboard updates", () => {
  test("go out at most once a second, however much happens", () => {
    const ids = crowd(20);
    room.begin(); room.cast.length = 0;
    for (let step = 0; step < 60; step++) { const id = ids[step % 20]; room.game.guess(id, room.last(id, "q")!.i, "ant"); room.game.next(id, room.last(id, "q")!.i); room.pass(170); }
    const times = room.casts("rows").map((c) => c.at);
    expect(times.length).toBeGreaterThan(5);
    expect(Math.min(...times.slice(1).map((t, i) => t - times[i]))).toBeGreaterThanOrEqual(1_000);
  });
  test("contain only the rows that changed", () => {
    const ids = crowd(5);
    room.begin(); room.pass(2_000); room.cast.length = 0;
    room.game.guess(ids[3], 0, "dog"); room.pass(1_000);
    expect(room.casts("rows").map((c) => c.msg.rows.map((r) => r.id))).toEqual([[ids[3]]]);
    room.pass(5_000);
    expect(room.casts("rows")).toHaveLength(1); // nothing changed, so nothing was sent
  });
  test("a list built from the updates is the same as the server's", () => {
    const ids = crowd(8);
    const mine = new Map<string, Row>(room.last(ids[0], "hi")!.rows.map((r) => [r.id, r]));
    room.begin();
    ids.forEach((id, i) => room.answer(id, ["ant", "bee", "cat", "dog", "eel", "fox"][i % 6]));
    room.game.remove(ids[7]); room.game.rename(ids[1], "Renamed"); room.game.end(); room.pass(1_000);
    for (const { msg } of room.casts("rows")) { msg.rows.forEach((r) => mine.set(r.id, r)); msg.gone.forEach((id) => mine.delete(id)); }
    const byId = (a: Row, b: Row) => (a.id < b.id ? -1 : 1);
    expect([...mine.values()].sort(byId)).toEqual(room.game.rows().sort(byId));
  });
  test("the full list goes only to a phone that joins or reconnects", () => {
    const [a, b] = crowd(2);
    expect(room.last(b, "hi")!.rows.map((r) => r.n)).toEqual(["P0", "P1"]);
    room.begin(); room.game.disconnect(a); room.game.connect(a);
    expect(room.all(a, "hi")).toHaveLength(2);
    expect(room.all(b, "hi")).toHaveLength(1);
  });
  test("never show what someone answered while the round is open", () => {
    const [a] = crowd(2);
    room.begin(); room.answer(a, "hound"); room.game.guess(a, 1, "unicorn"); room.pass(3_000);
    expect(JSON.stringify(room.cast)).not.toMatch(/hound|Dog|unicorn/);
  });
});

describe("the draw", () => {
  test("takes one question from every category", () => {
    expect(new Set(room.game.drawn().map((q) => q.category)).size).toBe(7);
  });
  test("a question counts as used once its round starts, not when it is drawn", () => {
    const first = drawn();
    expect(room.game.used).toEqual([]);
    room.game.start();
    expect(room.game.used).toEqual(first);
    expect(drawn().some((id) => first.includes(id))).toBe(false);
  });
  test("nothing repeats until every question has been used, then the oldest come back first", () => {
    room = new Room(sampleBank(6)); // drawRound picks from the 5 oldest, so 6 per category leaves the newest out
    const sam = room.join("Sam"), played: string[][] = [];
    for (let i = 0; i < 9; i++) { played.push(drawn()); playRound(sam); }
    expect(new Set(played.slice(0, 6).flat()).size).toBe(42);
    for (const i of [6, 7, 8]) expect(played[i].filter((id) => played[i - 1].includes(id))).toEqual([]);
  });
  test("with 15 questions in each category, 15 rounds use all 105 once, and rounds 16 to 30 never repeat one from the last 10", () => {
    for (let event = 0; event < 10; event++) {
      room = new Room(sampleBank(15));
      const played: string[][] = [];
      for (let i = 0; i < 30; i++) {
        const now = room.game.drawn();
        if (i < 15) expect(new Set(now.map((q) => q.category)).size).toBe(7);
        played.push(now.map((q) => q.id)); room.game.start(); room.game.end();
      }
      expect(new Set(played.slice(0, 15).flat()).size).toBe(105);
      for (let i = 15; i < 30; i++) expect(played.slice(i - 10, i).flat().filter((id) => played[i].includes(id))).toEqual([]);
    }
  });
  test("the used list survives a new game and a restart", () => {
    room.join("Sam"); room.game.start(); room.game.end();
    const used = room.game.used;
    room.game.newGame(); room.restart();
    expect(room.game.used).toEqual(used);
    expect(room.game.desk()).toMatchObject({ total: 21, unused: 14 });
  });
  test("a swap brings another unused question from the same category", () => {
    room.game.start(); room.game.end();
    const [out] = room.game.drawn(), used = room.game.used, others = drawn().slice(1);
    expect(room.game.swap(out.id)).toBeUndefined();
    const now = room.game.drawn();
    expect(now.map((q) => q.id).slice(1)).toEqual(others);
    expect(now[0]).toMatchObject({ category: out.category, used: false });
    expect([out.id, ...used]).not.toContain(now[0].id);
  });
  test("a swap says so when the category has no unused question left", () => {
    const sam = room.join("Sam");
    for (let i = 0; i < 2; i++) playRound(sam); // 1 of 3 left in each category, and it is already drawn
    const before = drawn();
    expect(room.game.swap(before[0])).toMatch(/no unused/i);
    expect(drawn()).toEqual(before);
  });
  test("drawing all 7 again keeps the pinned ones", () => {
    const pin = room.game.drawn()[2].id;
    room.game.pin(pin, true); room.game.redraw();
    expect(drawn()).toContain(pin);
    expect(new Set(drawn()).size).toBe(7);
  });
  test("pinned questions come up in the next round, even two from one category, and the pins then clear", () => {
    const pins = ["RE01", "RE03"];
    pins.forEach((id) => room.game.pin(id, true));
    expect(drawn()).toEqual(expect.arrayContaining(pins));
    room.game.start();
    expect(room.game.bankLines().filter((q) => q.pinned)).toEqual([]);
  });
  test("a pin brings back a question that was already used", () => {
    const sam = room.join("Sam"); playRound(sam);
    const id = room.game.used[0];
    expect(drawn()).not.toContain(id);
    room.game.pin(id, true);
    expect(drawn()).toContain(id);
  });
  test("questions that are off are never drawn, not even when pinned", () => {
    for (const id of ["RE01", "RE02"]) room.game.switchQuestion(id, false);
    room.game.pin("RE01", true);
    for (let i = 0; i < 20; i++) { room.game.redraw(); expect(drawn()).not.toContain("RE01"); expect(drawn()).toContain("RE03"); }
  });
  test("switching off or deleting a question that is already drawn replaces it", () => {
    const [a, b] = drawn();
    room.game.switchQuestion(a, false); room.game.dropQuestion(b);
    expect(drawn()).toHaveLength(7);
    expect(drawn()).not.toContain(a); expect(drawn()).not.toContain(b);
  });
  test("all questions can be marked as unused", () => {
    room.game.start(); room.game.end(); room.game.unuse();
    expect(room.game.desk().unused).toBe(21);
  });
  test("only the host is told which questions are drawn", () => {
    const sam = room.join("Sam"); const texts = room.game.drawn().map((q) => q.text);
    room.pass(5_000);
    const toPhones = JSON.stringify([room.sent.get(sam), room.cast]);
    for (const text of texts) expect(toPhones).not.toContain(text);
  });
});

describe("rejected answers", () => {
  let a: string, b: string, c: string, id: string;
  const timeUp = () => room.pass(26_600);
  beforeEach(() => { [a, b, c] = crowd(3); room.begin(); id = room.game.used[0]; });

  test("are listed with how many people typed each one", () => {
    for (const [who, text] of [[a, "Unicorn"], [a, "unicorn!"], [b, "UNICORN"], [b, "dragon"]]) room.game.guess(who, 0, text);
    expect(room.game.desk().rejects).toEqual([
      { round: 1, id, question: expect.any(String), text: "Unicorn", people: 2 },
      { round: 1, id, question: expect.any(String), text: "dragon", people: 1 },
    ]);
  });
  test("accepting one gives the points to everyone who typed it and ended on 0", () => {
    room.game.guess(a, 0, "Unicorn"); room.game.guess(b, 0, "unicorn"); room.game.guess(b, 0, "ant");
    timeUp();
    expect(room.game.accept(1, id, "Unicorn", 60)).toBeUndefined();
    expect([a, b, c].map((p) => room.row(p).q[0])).toEqual([60, 10, 0]);
    expect(room.last(a, "credit")).toMatchObject({ round: 1, i: 0, got: { typed: "Unicorn", name: "Unicorn", pts: 60 } });
    expect(room.all(b, "credit").concat(room.all(c, "credit"))).toEqual([]);
    expect(room.game.desk().rejects).toEqual([]);
  });
  test("accepting one saves it to the bank and counts at once in the open round", () => {
    room.game.guess(a, 0, "unicorn"); room.game.accept(1, id, "unicorn", 85); room.game.guess(b, 0, "unicorn");
    expect(room.row(b).q).toEqual([85]);
    expect(room.store.question(id)!.tiers[85]).toEqual([["Eel"], ["unicorn"]]);
  });
  test("someone still on the question gets the points when their time runs out", () => {
    room.game.guess(a, 0, "unicorn"); room.game.accept(1, id, "unicorn", 85);
    expect(room.row(a).q).toEqual([-1]);
    timeUp();
    expect(room.row(a).q).toEqual([85]);
    expect(room.last(a, "result")).toMatchObject({ got: { typed: "unicorn", pts: 85 } });
  });
  test("one can be marked as another spelling of an existing answer", () => {
    room.game.guess(a, 0, "good boy"); timeUp();
    room.game.alias(1, id, "good boy", "Dog");
    expect(room.last(a, "credit")).toMatchObject({ got: { typed: "good boy", name: "Dog", pts: 60 } });
    expect(room.store.question(id)!.tiers[60]).toEqual([["Dog", "hound", "good boy"]]);
  });
  test("a spelling of an answer that doesn't exist is refused", () => {
    room.game.guess(a, 0, "good boy");
    expect(room.game.alias(1, id, "good boy", "Cow")).toMatch(/Cow/);
  });
  test("an answer from an earlier round can still be accepted, and adds to the overall score", () => {
    room.game.guess(a, 0, "unicorn"); timeUp(); room.game.end(); room.begin();
    room.game.accept(1, id, "unicorn", 100);
    expect(room.row(a)).toMatchObject({ pt: 100, q: [-1] });
  });
  test("a suggestion someone turned down is listed too, but only if they ended on 0", () => {
    room.game.guess(a, 0, "girafe"); room.game.guess(b, 0, "girafe"); room.game.guess(b, 0, "Giraffe");
    expect(room.game.desk().rejects).toEqual([]);
    timeUp();
    expect(room.game.desk().rejects).toMatchObject([{ text: "girafe", people: 1 }]);
  });
  test("they are saved together, at most every 10 seconds, and survive a restart", () => {
    room.store.rejectWrites = 0;
    for (let i = 0; i < 24; i++) { room.game.guess([a, b, c][i % 3], 0, "nope" + i); room.pass(1_000); }
    expect(room.store.rejectWrites).toBeLessThanOrEqual(3);
    room.pass(10_000); const before = room.game.desk().rejects;
    room.restart([a, b, c]);
    expect(room.game.desk().rejects).toEqual(before);
    expect(before).toHaveLength(24);
  });
  test("only the 300 most typed are sent to the host page, with a count of all of them", () => {
    const late = crowd(20); room.pass(3_000);
    for (const [i, p] of late.entries()) for (let j = 0; j < 17; j++) room.game.guess(p, 0, `x${i}y${j}z`);
    room.game.guess(a, 0, "x3y3z");
    expect(room.game.desk()).toMatchObject({ rejected: 340, rejects: { length: 300, 0: { text: "x3y3z", people: 2 } } });
  });
  test("one can be dismissed", () => {
    room.game.guess(a, 0, "rubbish"); room.game.dismiss(1, id, "rubbish");
    expect(room.game.desk().rejects).toEqual([]);
  });
});

describe("settings", () => {
  test("changes made during a round apply from the next one", () => {
    const sam = room.join("Sam");
    room.begin(); room.game.saveSettings({ ...DEFAULTS, seconds: 10, title: "New" });
    room.answer(sam, "ant");
    expect(room.last(sam, "q")!.left).toBe(25_000);
    expect(room.game.info().settings.title).toBe(DEFAULTS.title);
    finish(sam); room.begin();
    expect(room.last(sam, "q")!.left).toBe(10_000);
    expect(room.game.info().settings.title).toBe("New");
  });
  test("in the lobby they show straight away", () => {
    room.join("Sam"); room.game.saveSettings({ ...DEFAULTS, title: "New" });
    expect(room.casts("room").at(-1)!.msg.room.settings.title).toBe("New");
  });
  test("changing the questions per round draws again", () => {
    room.game.saveSettings({ ...DEFAULTS, perRound: 10 });
    expect(drawn()).toHaveLength(10);
  });
  test("they survive a new game", () => {
    room.game.saveSettings({ ...DEFAULTS, seconds: 15 }); room.game.newGame(); room.restart();
    expect(room.game.desk().settings.seconds).toBe(15);
  });
});

describe("the bank", () => {
  test("a new question can be drawn, and an edit changes what the next round accepts", () => {
    const q = room.store.question("RE01")!;
    room.game.saveQuestion({ ...q, id: "NE01", category: "New", text: "Name a new thing" });
    expect(room.game.desk().total).toBe(22);
    room.game.saveQuestion({ ...q, tiers: { 100: [["Zebra"]] } }); room.game.pin("RE01", true);
    const sam = room.join("Sam"); room.begin();
    for (let i = 0; i < 7; i++) { const text = room.last(sam, "q")!.text === q.text ? "zebra" : "ant"; room.answer(sam, text); }
    expect(room.row(sam).q.filter((p) => p === 100)).toHaveLength(1);
  });
  test("an import replaces the whole bank but keeps what has been used", () => {
    room.game.start(); room.game.end(); const used = room.game.used;
    room.game.importBank(sampleBank(4));
    expect(room.game.desk()).toMatchObject({ total: 28, unused: 21 });
    expect(room.game.used).toEqual(used);
    expect(drawn().every((id) => !used.includes(id))).toBe(true);
  });
});

describe("the host", () => {
  test("can remove a player, whose phone is told and whose row disappears", () => {
    const [a, b] = crowd(2); room.begin();
    room.game.remove(a); room.pass(1_000);
    expect(room.last(a, "bye")).toEqual({ t: "bye", why: "removed" });
    expect(room.casts("rows").at(-1)!.msg.gone).toEqual([a]);
    finish(b);
    expect(room.game.phase).toBe("closed");
  });
  test("can rename a player, and a taken name still gets a number", () => {
    const [a, b] = crowd(2);
    room.game.rename(a, "P1");
    expect(room.row(a).n).toBe("P1 2"); expect(room.row(b).n).toBe("P1");
    expect(room.last(a, "name")).toEqual({ t: "name", name: "P1 2" });
  });
  test("starts a new game: players and scores go, the bank and the used list stay", () => {
    const [a] = crowd(2); room.begin(); finish(a); const used = room.game.used;
    room.game.newGame(); room.restart();
    expect(room.game.rows()).toEqual([]);
    expect(room.game.info()).toMatchObject({ phase: "lobby", round: 0 });
    expect(room.game.used).toEqual(used);
    expect(room.last(a, "bye")).toEqual({ t: "bye", why: "new-game" });
    expect(room.store.save).toMatchObject({ players: [], plays: [], rounds: [], rejects: [] });
  });
  test("can't start a round while one is running", () => {
    crowd(1); room.begin();
    expect(room.game.start()).toMatch(/already/i);
    expect(room.game.info().round).toBe(1);
  });
  test("gets everyone's answers for the results file", () => {
    const [a, b] = crowd(2); room.begin(); finish(a, "dog"); finish(b, "fox");
    expect(room.game.results()).toMatchObject([
      { name: "P1", buddy: "bear", total: 700, rounds: [expect.arrayContaining([expect.objectContaining({ typed: "fox" })])] },
      { name: "P0", total: 420 },
    ]);
  });
});

describe("a locked room", () => {
  const latest = () => room.casts("room").at(-1)!.msg.room;
  test("lets nobody new in, while everyone who is in can still come back", () => {
    const [a] = crowd(1); room.game.lock(true);
    expect(room.game.join("Late", 0)).toEqual({ error: "locked" });
    expect(room.game.rows()).toHaveLength(1);
    room.game.disconnect(a); room.game.connect(a);
    expect(room.last(a, "hi")).toMatchObject({ me: { id: a }, room: { locked: true } });
  });
  test("tells every page at once, and lets people in again when the host unlocks it", () => {
    room.game.lock(true); expect(latest().locked).toBe(true);
    room.game.lock(false); expect(latest().locked).toBe(false);
    expect(room.game.join("Late", 0)).toMatchObject({ name: "Late" });
  });
  test("is still locked after a restart, but opens for a new game, which everyone has to join again", () => {
    room.game.lock(true); room.restart(); expect(room.game.info().locked).toBe(true);
    room.game.newGame(); expect(latest().locked).toBe(false);
    room.restart(); expect(room.game.join("Sam", 0)).toMatchObject({ name: "Sam" });
  });
});

describe("names on the projector", () => {
  test("can be hidden and shown again, and stay hidden through a restart and a new game", () => {
    crowd(1); expect(room.game.info().veiled).toBe(false);
    room.game.veil(true); expect(room.casts("room").at(-1)!.msg.room.veiled).toBe(true);
    room.game.newGame(); room.restart(); expect(room.game.info().veiled).toBe(true);
    room.game.veil(false); expect(room.casts("room").at(-1)!.msg.room.veiled).toBe(false);
  });
});

describe("clean-up", () => {
  test("7 days after the last use, players and scores are deleted; bank, settings and used questions stay", () => {
    const [a] = crowd(1); room.game.saveSettings({ ...DEFAULTS, title: "Kept" }); playRound(a);
    const used = room.game.used, bank = room.store.save.bank;
    room.game.disconnect(a); room.pass(7 * 86_400_000 - 60_000);
    expect(room.game.rows()).toHaveLength(1);
    room.pass(120_000); room.restart();
    expect(room.store.save).toMatchObject({ players: [], plays: [], rounds: [], rejects: [] });
    expect(room.game.used).toEqual(used);
    expect(room.game.desk()).toMatchObject({ total: 21, settings: { title: "Kept" } });
    expect(room.store.save.bank).toEqual(bank);
  });
});
