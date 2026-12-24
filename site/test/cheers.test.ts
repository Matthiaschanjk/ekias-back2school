import { expect, test } from "vitest";
import type { Row } from "../../shared/protocol.ts";
import { cheers } from "../src/cheers.ts";

const row = (id: string, q: number[] = [], ms = 0): Row => ({ id, n: id, b: 0, q, ms, pt: 0, pm: 0, f: 0 });
const nothing = { joined: 0, hundreds: 0, leader: false };

test("the first list after opening or reconnecting is silent, however long it is", () => {
  expect(cheers(null, [row("a", [100]), row("b")])).toEqual(nothing);
});
test("everyone who joins is counted, and nobody who leaves", () => {
  expect(cheers([], [row("a")])).toEqual({ ...nothing, joined: 1 });
  expect(cheers([row("a"), row("b")], [row("b"), row("c"), row("d")])).toEqual({ ...nothing, joined: 2 });
});
test("each new 100-pointer is counted once", () => {
  const before = [row("a", [100, -1]), row("b", [60, -1]), row("c", [10])];
  expect(cheers(before, [row("a", [100, 15]), row("b", [60, 100]), row("c", [10, 100])]).hundreds).toBe(2);
  expect(cheers(before, before).hundreds).toBe(0);
});
test("overtaking the leader counts; scoring first or staying ahead doesn't", () => {
  expect(cheers([row("a", [-1]), row("b", [-1])], [row("a", [60]), row("b", [-1])]).leader).toBe(false);
  expect(cheers([row("a", [60]), row("b", [30])], [row("a", [60]), row("b", [30, 85])]).leader).toBe(true);
  expect(cheers([row("a", [60]), row("b", [30])], [row("a", [60, 10]), row("b", [30, 15])]).leader).toBe(false);
});
test("the board being wiped for a new round isn't an overtaking", () => {
  expect(cheers([row("a", [10]), row("b", [60])], [row("a"), row("b")])).toEqual(nothing);
});
