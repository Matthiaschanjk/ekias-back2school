/** What has just happened in the room that deserves a sound on the projector. */
import { compareRows, roundScore } from "../../shared/board.ts";
import type { Row } from "../../shared/protocol.ts";

/** before is null for the first list after opening the page or reconnecting: that isn't news. */
export function cheers(before: Row[] | null, after: Row[]): { joined: number; hundreds: number; leader: boolean } {
  if (!before) return { joined: 0, hundreds: 0, leader: false };
  const old = new Map(before.map((r) => [r.id, r])), count = (r?: Row) => r?.q.filter((p) => p === 100).length ?? 0, top = (rows: Row[]) => [...rows].sort(compareRows("round"))[0];
  const was = top(before), now = top(after);
  return {
    joined: after.filter((r) => !old.has(r.id)).length,
    hundreds: after.reduce((n, r) => n + Math.max(0, count(r) - count(old.get(r.id))), 0),
    leader: !!was && !!now && was.id !== now.id && roundScore(was) > 0 && roundScore(now) > roundScore(was),
  };
}
