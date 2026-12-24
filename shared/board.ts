/** Leaderboard order and bell-curve maths, the same on phones, the projector, the server and the test bots. */
import type { Row } from "./protocol.ts";

export type Mode = "round" | "overall";

export const roundScore = (r: Row) => r.q.reduce((sum, points) => sum + Math.max(0, points), 0);
export const totalScore = (r: Row) => r.pt + roundScore(r);
export const scoreIn = (mode: Mode, r: Row) => (mode === "round" ? roundScore(r) : totalScore(r));
const timeIn = (mode: Mode, r: Row) => (mode === "round" ? r.ms : r.pm + r.ms);

/** Highest score first; with equal scores, less answering time first. The id only keeps the order stable. */
export const compareRows = (mode: Mode) => (a: Row, b: Row) =>
  scoreIn(mode, b) - scoreIn(mode, a) || timeIn(mode, a) - timeIn(mode, b) || (a.id < b.id ? -1 : 1);

/** Someone's place, from 1. The list may still hold an older row of theirs, which doesn't count. */
export const placeOf = (mode: Mode, me: Row, rows: Row[]) => 1 + rows.filter((r) => r.id !== me.id && compareRows(mode)(r, me) < 0).length;

/** A smoothed curve of the scores from 0 to max, mirrored at both ends so that nothing leaks out. Its area is 1. */
export function density(scores: number[], max: number, points = 141): number[] {
  const n = scores.length;
  if (!n) return Array(points).fill(0);
  const mean = scores.reduce((a, b) => a + b, 0) / n;
  const sd = n > 1 ? Math.sqrt(scores.reduce((s, x) => s + (x - mean) ** 2, 0) / (n - 1)) : 0;
  const h = Math.max((35 * max) / 700, 1.06 * sd * n ** -0.2);
  const bump = (d: number) => Math.exp(-0.5 * (d / h) ** 2);
  return Array.from({ length: points }, (_, i) => {
    const x = (i * max) / (points - 1);
    return scores.reduce((sum, s) => sum + bump(x - s) + bump(x + s) + bump(x - (2 * max - s)), 0) / (n * h * Math.sqrt(2 * Math.PI));
  });
}

/** Share of the other finished players with a lower score, in percent. null when nobody else has finished. */
export function betterThan(score: number, finished: number[]): number | null {
  const others = finished.length - 1;
  return others > 0 ? Math.round((100 * finished.filter((s) => s < score).length) / others) : null;
}
