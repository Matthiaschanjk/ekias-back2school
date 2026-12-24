import { beforeEach, describe, expect, test } from "vitest";
import { Room, sampleBank } from "./helpers.ts";

let room: Room;
beforeEach(() => { room = new Room(); });

describe("joining", () => {
  test("a name that is taken gets a number, whatever its capitals", () => {
    const ids = ["Sam", "sam", "SAM "].map((n) => room.join(n));
    expect(ids.map((id) => room.row(id).n)).toEqual(["Sam", "sam 2", "SAM 3"]);
  });
  test("a numbered name still fits in 16 characters", () => {
    room.join("Abcdefghijklmnopqrstuvwxyz");
    const second = room.join("Abcdefghijklmnopqrstuvwxyz");
    expect(room.game.rows().map((r) => r.n)).toEqual(["Abcdefghijklmnop", "Abcdefghijklmn 2"]);
    expect([...room.row(second).n]).toHaveLength(16);
  });
  test("a name with nothing visible in it is refused", () => {
    expect(room.game.join(" \u200B\u202E ", 0)).toEqual({ error: expect.any(String) });
    expect(room.game.rows()).toHaveLength(0);
  });
  test("characters that flip or hide text are removed from names", () => {
    expect(room.row(room.join("A\u202Eb\u200Bc\nd")).n).toBe("Abc d");
  });
  test("a phone that comes back with its token is the same player", () => {
    const joined = room.game.join("Sam", 2);
    if ("error" in joined) throw new Error();
    expect(room.game.who(joined.token)).toMatchObject({ id: joined.id, name: "Sam", buddy: 2 });
    expect(room.game.who("made-up")).toBe(null);
  });
});

describe("a round", () => {
  test("no phone gets a question before the 3-second countdown is over", () => {
    const sam = room.join("Sam");
    room.game.start();
    room.pass(2_999);
    expect(room.all(sam, "q")).toHaveLength(0);
    expect(room.casts("room").at(-1)!.msg.room).toMatchObject({ phase: "countdown", round: 1, wait: 3_000 });
    room.pass(1);
    expect(room.last(sam, "q")).toMatchObject({ i: 0, read: 3_000, left: 25_000 });
  });
  test("everyone gets the same questions in the same order", () => {
    const ids = ["A", "B"].map((n) => room.join(n));
    room.begin();
    for (let i = 0; i < 7; i++) for (const id of ids) room.answer(id, "ant");
    const [a, b] = ids.map((id) => room.all(id, "q").map((q) => q.text));
    expect(a).toHaveLength(7);
    expect(new Set(a).size).toBe(7);
    expect(b).toEqual(a);
  });
  test("a phone is only ever sent the question its player has reached", () => {
    const slow = room.join("Slow"), fast = room.join("Fast");
    room.begin();
    room.answer(fast, "ant"); room.answer(fast, "ant");
    expect(room.all(slow, "q")).toHaveLength(1);
    const others = room.all(fast, "q").slice(1).map((q) => q.text);
    expect(others).toHaveLength(2);
    for (const text of others) expect(JSON.stringify([room.sent.get(slow), room.cast])).not.toContain(text);
  });
  test("a correct answer scores its tier's points and the time used", () => {
    const sam = room.join("Sam");
    room.begin(); room.pass(4_000);
    room.game.guess(sam, 0, "a HOUND");
    expect(room.last(sam, "result")).toMatchObject({ i: 0, got: { typed: "a HOUND", name: "Dog", pts: 60, ms: 4_000 }, auto: 11_000 });
  });
  test("only the first accepted answer counts", () => {
    const sam = room.join("Sam");
    room.begin();
    room.game.guess(sam, 0, "ant"); room.game.guess(sam, 0, "fox");
    expect(room.all(sam, "result")).toHaveLength(1);
    expect(room.row(sam).q).toEqual([10]);
  });
  test("a near miss is suggested, not scored, and the suggestion is accepted when sent again", () => {
    const sam = room.join("Sam");
    room.begin();
    room.game.guess(sam, 0, "girafe");
    expect(room.last(sam, "hint")).toMatchObject({ text: "Giraffe" });
    expect(room.row(sam).q).toEqual([-1]);
    room.game.guess(sam, 0, room.last(sam, "hint")!.text);
    expect(room.row(sam).q).toEqual([100]);
  });
  test("wrong guesses cost nothing and there is no limit", () => {
    const sam = room.join("Sam");
    room.begin();
    for (let i = 0; i < 40; i++) { room.game.guess(sam, 0, "zzz" + i); room.pass(400); }
    expect(room.all(sam, "no")).toHaveLength(40);
    room.game.guess(sam, 0, "ant");
    expect(room.row(sam)).toMatchObject({ q: [10], ms: 16_000 });
  });
  test("a guess for an earlier question is ignored", () => {
    const sam = room.join("Sam");
    room.begin(); room.answer(sam, "ant");
    room.game.guess(sam, 0, "fox");
    expect(room.row(sam).q).toEqual([10, -1]);
  });
  test("a guess before the clock starts is ignored", () => {
    const sam = room.join("Sam");
    room.game.start(); room.pass(3_000 + 1_000);
    room.game.guess(sam, 0, "ant");
    expect(room.row(sam).q).toEqual([-1]);
  });
  test("an answer 1.4 seconds late still counts, as the full time", () => {
    const sam = room.join("Sam");
    room.begin(); room.pass(26_400);
    room.game.guess(sam, 0, "ant");
    expect(room.row(sam)).toMatchObject({ q: [10], ms: 25_000 });
  });
  test("after 1.5 seconds the question is missed and scores 0", () => {
    const sam = room.join("Sam");
    room.begin(); room.pass(26_501);
    room.game.guess(sam, 0, "ant");
    expect(room.row(sam)).toMatchObject({ q: [0], ms: 25_000 });
    expect(room.last(sam, "result")).toMatchObject({ got: { typed: "", name: "", pts: 0 }, auto: 8_000 });
  });
  test("a phone whose clock has run out doesn't have to wait for the extra time", () => {
    const sam = room.join("Sam");
    room.begin(); room.pass(20_000); room.game.up(sam, 0);
    expect(room.row(sam).q).toEqual([-1]); // too early: ignored
    room.pass(5_000); room.game.up(sam, 0);
    expect(room.row(sam).q).toEqual([0]);
  });
  test("the next question starts when the player taps Next", () => {
    const sam = room.join("Sam");
    room.begin(); room.game.guess(sam, 0, "ant"); room.game.next(sam, 0);
    expect(room.last(sam, "q")).toMatchObject({ i: 1, read: 3_000, left: 25_000 });
  });
  test("tapping Next twice doesn't skip a question", () => {
    const sam = room.join("Sam");
    room.begin(); room.game.guess(sam, 0, "ant"); room.game.next(sam, 0); room.game.next(sam, 0);
    expect(room.all(sam, "q").map((q) => q.i)).toEqual([0, 1]);
  });
  test("or by itself: 8 seconds after the 3-second drop", () => {
    const sam = room.join("Sam");
    room.begin(); room.game.guess(sam, 0, "ant"); room.pass(10_999);
    expect(room.all(sam, "q")).toHaveLength(1);
    room.pass(1);
    expect(room.all(sam, "q")).toHaveLength(2);
  });
  test("a round takes under 5 minutes, even for someone who never answers or never taps", () => {
    const idle = room.join("Idle"), late = room.join("Late");
    const from = room.clock;
    room.game.start(); room.pass(3_000 + 28_000); // countdown, reading time, and the whole clock
    for (let i = 0; i < 7; i++) { room.game.guess(late, i, "ant"); room.pass(11_000 + 28_000); }
    expect(room.row(idle)).toMatchObject({ q: [0, 0, 0, 0, 0, 0, 0], f: 1 });
    expect(room.row(late)).toMatchObject({ q: [10, 10, 10, 10, 10, 10, 10], f: 1 });
    expect(room.store.save.rounds[0].closedAt - from).toBeLessThan(300_000);
  });
});

describe("closing a round", () => {
  const finish = (id: string, text = "ant") => { for (let i = room.last(id, "q")!.i; i < 7; i++) room.answer(id, text); };

  test("it closes when everyone has finished", () => {
    const a = room.join("A"), b = room.join("B");
    room.begin(); finish(a, "fox");
    expect(room.game.phase).toBe("open");
    finish(b);
    expect(room.game.phase).toBe("closed");
    expect(room.row(a)).toMatchObject({ q: Array(7).fill(100), f: 1 });
  });
  test("the host can end it early, and unanswered questions score 0", () => {
    const sam = room.join("Sam");
    room.begin(); room.answer(sam, "dog"); room.game.end();
    expect(room.game.phase).toBe("closed");
    expect(room.row(sam)).toMatchObject({ f: 1, q: [60, 0] });
    expect(room.last(sam, "recap")!.items.map((x) => x.pts)).toEqual([60, 0, 0, 0, 0, 0, 0]);
  });
  test("someone who joins during a round starts at question 1 with a full clock", () => {
    const early = room.join("Early");
    room.begin(); room.answer(early, "ant");
    const late = room.join("Late");
    expect(room.last(late, "q")).toMatchObject({ i: 0, read: 3_000, left: 25_000 });
    finish(early);
    expect(room.game.phase).toBe("open");
    room.pass(3_000); finish(late);
    expect(room.game.phase).toBe("closed");
  });
  test("someone who joins after a round has closed waits for the next one", () => {
    const a = room.join("A");
    room.begin(); finish(a);
    const b = room.join("B");
    expect(room.all(b, "q")).toHaveLength(0);
    expect(room.row(b)).toMatchObject({ q: [], f: 0 });
    room.begin();
    expect(room.last(b, "q")).toMatchObject({ i: 0 });
  });
  test("scores add up across rounds", () => {
    const sam = room.join("Sam");
    room.begin(); finish(sam, "dog"); room.begin(); room.answer(sam, "cat");
    expect(room.row(sam)).toMatchObject({ pt: 420, q: [30, -1] });
  });
  test("accepted answers and other players' answers stay locked until the round is closed", () => {
    const a = room.join("A"), b = room.join("B");
    room.begin(); finish(a, "fox");
    expect(room.game.answers(0)).toBe(null);
    expect(room.game.sheet(a)).toBe(null);
    expect(room.last(a, "recap")).toMatchObject({ open: true });
    finish(b);
    expect(room.game.answers(0)).toMatchObject({ 10: ["Ant"], 15: ["Bee"], 100: ["Fox", "Giraffe"] });
    expect(room.game.sheet(a)!.map((x) => x.typed)).toEqual(Array(7).fill("fox"));
    expect(room.last(a, "recap")).toMatchObject({ open: false });
  });
  test("the results say how many others gave the same answer", () => {
    const [a, b, c] = ["A", "B", "C"].map((n) => room.join(n));
    room.begin();
    for (let i = 0; i < 7; i++) { room.answer(a, "bee"); room.answer(b, "bumblebee"); room.answer(c, "fox"); }
    expect(room.last(a, "recap")!.items[0]).toMatchObject({ typed: "bee", name: "Bee", same: 1 });
    expect(room.last(c, "recap")!.items[0]).toMatchObject({ same: 0 });
  });
  test("the podium comes after the last round, and new rounds are still possible after it", () => {
    const a = room.join("A");
    room.begin(); finish(a); room.game.podium();
    expect(room.casts("room").at(-1)!.msg.room.phase).toBe("podium");
    room.begin();
    expect(room.game.phase).toBe("open");
  });
});

describe("a phone that nobody is holding", () => {
  const finish = (id: string) => { for (let i = room.last(id, "q")!.i; i < 7; i++) room.answer(id, "ant"); };
  /** The clock of the question it is at runs out, and the next question comes by itself. */
  const runOut = (id: string) => { room.pass(room.last(id, "q")!.left); room.game.up(id, room.last(id, "q")!.i); room.pass(8_000 + 3_000); };

  test("stops holding up the round after two questions in a row without a touch", () => {
    const away = room.join("Away"), here = room.join("Here");
    room.begin(); finish(here);
    room.pass(25_000 + 1_500); // its first question runs out
    expect(room.game.phase).toBe("open");
    room.pass(8_000 + 3_000 + 25_000);
    room.game.up(away, 1);
    expect(room.game.phase).toBe("closed");
    expect(room.row(away)).toMatchObject({ q: [0, 0], f: 0 }); // it didn't finish, so its zeros aren't on the bell curve
    expect(room.row(here)).toMatchObject({ f: 1 });
  });
  test("lets the round close as soon as the last of the others is done", () => {
    const away = room.join("Away"), here = room.join("Here");
    room.begin(); runOut(away); runOut(away); // two gone by, and it is reading its third
    expect(room.game.phase).toBe("open");
    room.game.next(here, 1); room.pass(3_000); finish(here);
    expect(room.game.phase).toBe("closed");
    expect(room.row(away)).toMatchObject({ q: [0, 0, 0], f: 0 }); // the question it was on counts as a blank, like any other cut short
  });
  for (const [what, touch] of [
    ["taps Next", (id: string, i: number) => room.game.next(id, i)],
    ["types a wrong answer", (id: string, i: number) => { room.pass(8_000 + 3_000); room.game.guess(id, i + 1, "zzz"); }],
    ["reconnects", (id: string) => { room.game.disconnect(id); room.game.connect(id); }],
  ] as const) test(`is waited for again once someone ${what}`, () => {
    const slow = room.join("Slow"), here = room.join("Here");
    room.begin(); finish(here);
    room.pass(25_000 - 21_000); room.game.up(slow, 0);
    touch(slow, 0);
    while (room.last(slow, "q")!.i < 1) room.pass(1_000);
    room.pass(28_000); room.game.up(slow, 1); // the second one in a row is blank too, but somebody was there in between
    expect(room.row(slow).q.slice(0, 2)).toEqual([0, 0]);
    expect(room.game.phase).toBe("open");
  });
  test("isn't one whose connection dropped: a question that ran out meanwhile doesn't count against it", () => {
    const sam = room.join("Sam"), here = room.join("Here");
    room.begin(); finish(here); room.pass(4_000); room.game.up(sam, 0); // thinking, and out of time
    room.pass(8_000 + 3_000 + 5_000); room.game.disconnect(sam); room.pass(30_000); // gone in the middle of the second one
    expect(room.row(sam).q).toEqual([0, 0]);
    expect(room.game.phase).toBe("open");
    room.game.connect(sam); room.pass(8_000 + 3_000); room.game.guess(sam, 2, "fox");
    expect(room.row(sam).q).toEqual([0, 0, 100]);
  });
  test("keeps its place in the round when nobody else is playing", () => {
    const only = room.join("Only");
    room.begin(); for (let i = 0; i < 3; i++) runOut(only);
    expect(room.game.phase).toBe("open");
    room.game.guess(only, 3, "fox");
    expect(room.row(only).q).toEqual([0, 0, 0, 100]);
  });
});

describe("the best answers of a round", () => {
  const best = () => room.casts("best").at(-1)?.msg;
  /** Everyone gives their own answer to every question; "" lets the time run out. */
  const all = (...answers: string[]) => {
    const ids = answers.map((_, i) => room.join("P" + i));
    room.begin();
    for (let i = 0; i < 7; i++) { answers.forEach((a, k) => { if (a) room.game.guess(ids[k], i, a); room.pass(100); }); if (answers.includes("")) { room.pass(25_000); answers.forEach((a, k) => a || room.game.up(ids[k], i)); } ids.forEach((id) => room.game.next(id, i)); room.pass(3_000); }
    return ids;
  };
  test("are sent to everyone when it closes: the rarest with who said it, and the most common", () => {
    all("ant", "ant", "eel", "bumblebee", "");
    expect(room.casts("best")).toHaveLength(1);
    expect(best()).toMatchObject({ round: 1 });
    expect(best()!.items).toHaveLength(7);
    expect(best()!.items[0]).toMatchObject({ category: expect.any(String), text: expect.stringContaining("animal"), deep: { name: "Eel", pts: 85, who: ["P2"], n: 1 }, top: { name: "Ant", pts: 10, n: 2 }, blank: 1 });
  });
  test("name the quickest three when several people had the rarest, and prefer the answer fewer people had", () => {
    all("fox", "FOX", "fox", "fox", "ant");
    expect(best()!.items[0].deep).toEqual({ name: "Fox", pts: 100, who: ["P0", "P1", "P2"], n: 4 });
    room = new Room(); all("fox", "fox", "giraffe");
    expect(best()!.items[0].deep).toEqual({ name: "Giraffe", pts: 100, who: ["P2"], n: 1 });
  });
  test("leave out what isn't there: no common answer when all differ, no rarest when nobody scored", () => {
    all("ant", "bee"); expect(best()!.items[0].top).toBeUndefined();
    room = new Room(); room.join("Sam"); room.begin(); room.game.end();
    expect(best()!.items[0]).toEqual({ category: expect.any(String), text: expect.any(String), of: 1, blank: 1 });
    expect(best()!.items[1].blank).toBe(0); // nobody got that far
  });
  test("are never sent while a round is open, and phones and screens that come later get them too", () => {
    const [a] = all("eel", "ant"), late = () => (room.game.hi() as { best?: unknown[] }).best;
    expect(late()).toEqual(best()!.items);
    room.begin(); room.answer(a, "fox");
    expect(room.casts("best")).toHaveLength(1);
    expect(late()).toBeUndefined();
    expect(JSON.stringify(room.cast.slice(room.cast.findLastIndex((c) => c.msg.t === "best") + 1))).not.toMatch(/Fox/);
  });
  test("follow the host: an accepted answer, a new name and a removed player", () => {
    const [a, b] = all("zebra crossing", "ant").map(String);
    room.pass(200_000);
    expect(room.game.phase).toBe("closed");
    expect(best()!.items[0].deep).toMatchObject({ name: "Ant" });
    room.game.accept(1, room.game.desk().rejects.find((r) => r.question === best()!.items[0].text)!.id, "zebra crossing", 100);
    expect(best()!.items[0].deep).toMatchObject({ name: "zebra crossing", pts: 100, who: ["P0"] });
    room.game.rename(a, "Nice Name"); expect(best()!.items[0].deep!.who).toEqual(["Nice Name"]);
    room.game.remove(a); expect(best()!.items[0].deep).toMatchObject({ name: "Ant", who: [room.row(b).n] });
  });
});

describe("going through the answers on the projector", () => {
  const shown = () => room.casts("room").at(-1)!.msg.room.reveal;
  const played = () => { const sam = room.join("Sam"); room.begin(); room.answer(sam, "dog"); room.game.end(); return sam; };
  test("shows one question at a time, but only once the round is closed", () => {
    expect(room.game.reveal(0)).toMatch(/round/i);
    room.join("Sam"); room.begin(); expect(room.game.reveal(0)).toMatch(/round/i); expect(shown()).toBe(-1);
    room.game.end(); expect(room.game.reveal(0)).toBeUndefined(); expect(shown()).toBe(0);
    room.game.reveal(6); expect(shown()).toBe(6);
  });
  test("only goes to questions that the round has", () => {
    played();
    for (const i of [7, -2, 1.5, NaN]) expect(room.game.reveal(i)).toMatch(/question/i);
    expect(shown()).toBe(-1);
  });
  test("survives a restart, and ends when the host stops it", () => {
    played(); room.game.reveal(3); room.restart();
    expect(room.game.info().reveal).toBe(3);
    room.game.reveal(-1); expect(shown()).toBe(-1);
  });
  test.each([["the next round", () => room.game.start()], ["the podium", () => room.game.podium()], ["a new game", () => room.game.newGame()]])("ends with %s", (_, go) => {
    played(); room.game.reveal(2); go();
    expect(shown()).toBe(-1); room.restart(); expect(room.game.info().reveal).toBe(-1);
  });
  test("says how many had the question, next to how many gave the common answer", () => {
    const ids = ["ant", "ant", "eel"].map((a, i) => [room.join("P" + i), a]); room.join("Too late").length;
    room.begin(); for (const [id, a] of ids) room.game.guess(id, 0, a); room.game.end();
    expect(room.casts("best").at(-1)!.msg.items[0]).toMatchObject({ of: 4, blank: 1, top: { n: 2 } });
    expect(room.casts("best").at(-1)!.msg.items[1].of).toBe(0);
  });
});

describe("teams", () => {
  const teams = () => room.casts("best").at(-1)!.msg.teams;
  /** A whole round in which everyone gives their own answer to every question. */
  const round = (plan: Record<string, string>) => { room.begin(); for (let i = 0; i < 7; i++) { for (const [id, a] of Object.entries(plan)) { room.game.guess(id, i, a); room.game.next(id, i); } room.pass(3_000); } };
  test("score the average of their players, so that a big team has no advantage", () => {
    const [a, b, c] = [room.join("A", 0), room.join("B", 0), room.join("C", 1)];
    round({ [a]: "ant", [b]: "fox", [c]: "dog" });
    expect(teams()).toEqual([{ b: 1, n: 1, round: 420, total: 420 }, { b: 0, n: 2, round: 385, total: 385 }]);
  });
  test("add up round by round, so that joining late never pulls a team down", () => {
    const a = room.join("A", 0), b = room.join("B", 1);
    round({ [a]: "dog", [b]: "cat" });
    const late = room.join("Late", 0); round({ [a]: "dog", [b]: "cat", [late]: "fox" });
    expect(teams()).toEqual([{ b: 0, n: 2, round: 560, total: 980 }, { b: 1, n: 1, round: 210, total: 420 }]);
  });
  test("don't count players who left in the middle of a round", () => {
    const a = room.join("A", 2), gone = room.join("Gone", 2), other = room.join("Other", 3);
    room.begin(); room.game.disconnect(gone); room.pass(130_000); room.game.disconnect(other); room.pass(130_000);
    for (let i = room.last(a, "q")!.i; i < 7; i++) room.answer(a, "fox");
    expect(room.game.phase).toBe("closed");
    expect(teams().map((t) => [t.b, t.n])).toEqual([[2, 1]]);
  });
  test("are only known once the round is closed, and phones that come later get them too", () => {
    const a = room.join("A", 0), late = () => (room.game.hi() as { teams?: unknown[] }).teams;
    room.begin(); expect(late()).toBeUndefined();
    room.answer(a, "dog"); room.game.end();
    expect(late()).toEqual(teams()); expect(teams()).toHaveLength(1);
    room.game.podium(); expect(late()).toEqual(teams());
  });
  test("follow the host: an answer accepted for an earlier round, and a removed player", () => {
    const a = room.join("A", 0), b = room.join("B", 1);
    room.begin(); room.game.guess(a, 0, "zebra"); room.answer(b, "ant"); room.game.end();
    room.begin(); room.answer(a, "ant"); room.answer(b, "ant"); room.game.end();
    expect(teams().map((t) => [t.b, t.total])).toEqual([[1, 20], [0, 10]]);
    room.game.accept(1, room.game.desk().rejects[0].id, "zebra", 100);
    expect(teams().map((t) => [t.b, t.total])).toEqual([[0, 110], [1, 20]]);
    room.game.remove(a); expect(teams().map((t) => t.b)).toEqual([1]);
  });
});

describe("a dropped phone", () => {
  test("comes back to the same question, with the same score and whatever time is left", () => {
    const sam = room.join("Sam");
    room.begin(); room.answer(sam, "dog"); room.pass(5_000);
    room.game.disconnect(sam); room.pass(8_000); room.game.connect(sam);
    expect(room.last(sam, "q")).toMatchObject({ i: 1, read: 0, left: 12_000 });
    expect(room.row(sam).q).toEqual([60, -1]);
  });
  test("that drops while the question can be read comes back with the reading time that is left", () => {
    const sam = room.join("Sam");
    room.game.start(); room.pass(3_000 + 1_000);
    room.game.disconnect(sam); room.pass(500); room.game.connect(sam);
    expect(room.last(sam, "q")).toMatchObject({ i: 0, read: 1_500, left: 25_000 });
  });
  test("misses at most the question it was on: no new one starts while it is away", () => {
    const sam = room.join("Sam"), other = room.join("Other");
    room.begin(); room.game.disconnect(sam);
    for (let i = 0; i < 3; i++) room.answer(other, "ant");
    room.pass(100_000);
    expect(room.row(sam).q).toEqual([0]);
    room.game.connect(sam);
    expect(room.last(sam, "result")).toMatchObject({ i: 0, got: { pts: 0 }, again: true, auto: 8_000 });
    room.pass(8_000);
    expect(room.last(sam, "q")).toMatchObject({ i: 1, left: 25_000 });
  });
  test("that was away when the round started begins at question 1 with a full clock", () => {
    const sam = room.join("Sam"); room.join("Other");
    room.game.disconnect(sam); room.begin(); room.pass(20_000); room.game.connect(sam);
    expect(room.last(sam, "q")).toMatchObject({ i: 0, read: 3_000, left: 25_000 });
  });
  test("doesn't hold up the round once it has been gone for 2 minutes", () => {
    const sam = room.join("Sam"), other = room.join("Other");
    room.begin(); room.game.disconnect(sam); const left = room.clock;
    for (let i = 0; i < 7; i++) room.answer(other, "ant");
    room.pass(119_999 - (room.clock - left));
    expect(room.game.phase).toBe("open");
    room.pass(1);
    expect(room.game.phase).toBe("closed");
    expect(room.row(sam).f).toBe(0); // it didn't finish, so it isn't on the bell curve
  });
  test("a round nobody has finished stays open when every phone drops at once", () => {
    const ids = ["A", "B"].map((n) => room.join(n));
    room.begin(); ids.forEach((id) => room.game.disconnect(id)); room.pass(600_000);
    expect(room.game.phase).toBe("open");
  });
});

describe("the server restarting in the middle of a round", () => {
  test("loses nothing: same question, score, time left, draw and used questions", () => {
    const sam = room.join("Sam"), other = room.join("Other");
    room.begin(); room.answer(sam, "dog"); room.pass(5_000);
    const before = { rows: room.game.rows(), used: room.game.used, next: room.game.drawn().map((q) => q.id) };
    room.restart(); room.pass(2_000); room.game.connect(sam);
    expect(room.last(sam, "q")).toMatchObject({ i: 1, read: 0, left: 18_000, text: room.all(sam, "q")[1].text });
    expect(room.game.rows()).toEqual(before.rows);
    expect(room.game.used).toEqual(before.used);
    expect(room.game.drawn().map((q) => q.id)).toEqual(before.next);
    room.game.connect(other); room.game.guess(sam, 1, "cat");
    expect(room.row(sam).q).toEqual([60, 30]);
  });
  test("during the countdown still starts the round", () => {
    const sam = room.join("Sam");
    room.game.start(); room.pass(1_000); room.restart([sam]); room.pass(2_000);
    expect(room.last(sam, "q")).toMatchObject({ i: 0 });
  });
  test("keeps the round's own questions even when the host has edited the bank since", () => {
    const sam = room.join("Sam");
    room.begin();
    const id = room.game.used[0], q = room.store.question(id)!;
    room.game.saveQuestion({ ...q, text: "Edited", tiers: { 10: [["Zebra"]] } });
    room.restart([sam]);
    room.game.guess(sam, 0, "fox");
    expect(room.row(sam).q).toEqual([100]);
  });
});

describe("saving", () => {
  test("a round costs about two saves per question and player", () => {
    const ids = Array.from({ length: 20 }, (_, i) => room.join("P" + i));
    room.store.writes = 0;
    room.begin();
    for (let i = 0; i < 7; i++) for (const id of ids) room.answer(id, "ant");
    expect(room.game.phase).toBe("closed");
    expect(room.store.writes).toBeLessThan(20 * 7 * 2 + 20 + 20);
  });
});

test("a room with fewer questions than a round needs still works", () => {
  room = new Room(sampleBank(1).slice(0, 3));
  const sam = room.join("Sam");
  room.begin();
  for (let i = 0; i < 3; i++) room.answer(sam, "fox");
  expect(room.game.phase).toBe("closed");
  expect(room.row(sam).q).toEqual([100, 100, 100]);
});
