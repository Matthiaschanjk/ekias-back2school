import { describe, expect, test } from "vitest";
import { TIME } from "../../shared/protocol.ts";
import { fall, TIERS } from "../src/fall.ts";

/** Every moment of a fall, 4 ms apart: more often than any screen shows. */
const film = (points: number) => { const f = fall(points); return Array.from({ length: Math.ceil(f.endsAt / 4) + 1 }, (_, i) => ({ ms: i * 4, ...f.at(i * 4) })); };

describe.each(TIERS)("an answer worth %i", (points) => {
  const f = fall(points), frames = film(points);
  test("ends exactly at its own band, and the counter never goes back or shows too much", () => {
    expect(frames.at(-1)).toMatchObject({ depth: points, landed: true, band: TIERS.indexOf(points) });
    for (const [i, { depth }] of frames.entries()) { expect(depth).toBeLessThanOrEqual(points); if (i) expect(depth).toBeGreaterThanOrEqual(frames[i - 1].depth); }
  });
  test("snaps every band above it, one by one, and never its own", () => {
    expect([...new Set(frames.map((m) => m.snapped))]).toEqual(Array.from({ length: TIERS.indexOf(points) + 1 }, (_, i) => i));
    for (const [i, m] of frames.entries()) if (i && m.snapped > frames[i - 1].snapped) expect(m.depth).toBeCloseTo(TIERS[m.snapped - 1], 0); // the counter stands at 60 while the band at 60 decides
  });
  test("moves smoothly: the tag never jumps", () => {
    for (let i = 1; i < frames.length; i++) expect(Math.abs(frames[i].depth + frames[i].below - frames[i - 1].depth - frames[i - 1].below)).toBeLessThan(0.4);
  });
  test("comes to rest on its band before the card appears, and leaves enough time to read the card", () => {
    expect(Math.abs(frames.at(-1)!.below)).toBeLessThan(0.25);
    expect(f.endsAt).toBeGreaterThan(f.landsAt + 300);
    expect(TIME.drop + TIME.card - f.endsAt).toBeGreaterThan(6_000);
  });
});

test("nobody can tell how deep an answer goes until its own band holds", () => {
  const deepest = fall(100);
  for (const points of TIERS.slice(0, -1)) { const f = fall(points); for (let ms = 0; ms < f.landsAt; ms += 4) expect(f.at(ms)).toEqual(deepest.at(ms)); }
});
test("rarer answers take longer, but never drag on", () => {
  const ends = TIERS.map((p) => fall(p).landsAt);
  expect(ends).toEqual([...ends].sort((a, b) => a - b));
  expect(ends[0]).toBeGreaterThan(600); expect(ends.at(-1)).toBeLessThan(3_600);
});
