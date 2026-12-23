import { expect, test } from "vitest";
import { buildIndex, check, type Question } from "../src/game-rules.ts";
import { prepare } from "../src/prepare.ts";
import { typos } from "./typos.ts";

/** Repeatable "random" numbers, so a failure can be reproduced. */
const dice = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };

test("the faster check gives exactly the same results as game-rules.ts", () => {
  const random = dice(7), part = () => ["ba", "ke", "lo", "min", "tar", "so", "ri", "der", "un", "chi"][Math.floor(random() * 10)];
  const names = Array.from({ length: 400 }, () => Array.from({ length: 1 + Math.floor(random() * 3) }, () => part() + part() + (random() < 0.5 ? part() : "")).join(" "));
  const q: Question = { id: "X", category: "X", text: "X", ignore: ["bake"], tiers: { 10: names.slice(0, 50).map((n) => [n]), 60: names.slice(50, 300).map((n) => [n]), 85: Array.from({ length: 50 }, (_, i) => names.slice(300 + i * 2, 302 + i * 2)) } };
  const slow = buildIndex(q), fast = prepare(q), seen = { accepted: 0, "did-you-mean": 0, "not-on-list": 0 };
  for (let i = 0; i < 2000; i++) {
    const name = names[i % 400], typed = [name, typos(name, random), typos(name, random), part() + " " + name, name.split("").reverse().join("")][i % 5];
    const expected = check(typed, slow);
    seen[expected.result]++;
    expect(fast(typed), typed).toEqual(expected);
  }
  expect(Math.min(...Object.values(seen))).toBeGreaterThan(300); // all three results were really compared
});
