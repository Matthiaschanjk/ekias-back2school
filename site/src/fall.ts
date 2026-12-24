/**
 * How an answer falls, as plain arithmetic: where everything is at any moment. No page elements here, so it can be tested.
 *
 * An elastic band is stretched across the bag at every tier. Each one catches the tag, holds it for a moment and snaps,
 * until the tag's own band doesn't. Every fall is the same up to that moment, so nobody can tell early how deep an answer goes.
 * It depends only on the time that has passed: a phone that skips a few frames still lands at the right moment.
 */
export const TIERS = [10, 15, 30, 60, 85, 100];

const HOOK = 400; // ms: the tag is hung up before it falls
const GRAVITY = 300, FASTEST = 88, KICK = 25; // centimetres and seconds. KICK: the speed just after a band has snapped
/** Per band: how far it stretches (cm), and how long it holds (ms). The deeper, the longer. */
const BANDS = [[1.6, 110], [1.8, 120], [2.4, 170], [3.2, 250], [4, 350], [4.4, 420]];
const FOLLOW = 70; // ms: how quickly the camera catches up with the tag
const REST: Record<number, number> = { 10: 520, 15: 520, 30: 600, 60: 800, 85: 1_100, 100: 1_600 }; // ms from landing to the card. The rare ones get a little party

export type Moment = {
  /** What the camera, the tape and the counter show, in cm below where this answer started. */
  depth: number;
  /** How far the tag hangs below that. Negative while it bounces up. */
  below: number;
  /** The band the tag is on, or -1 while it falls, and how far that band is stretched (cm). */
  band: number; stretch: number;
  /** From 0 to 1: how close the band is to snapping, or not. */
  strain: number;
  /** How many bands have snapped so far. */
  snapped: number;
  /** From 0 to 1. */
  speed: number;
  landed: boolean;
};
/** One stretch of free fall and the band at the end of it. Times in seconds. lag: how far the camera was behind when this began. */
type Leg = { from: number; top: number; speed: number; lag: number; touch: number; hits: number; late: number; until: number };

/** How far something falls in t seconds, starting at a speed of v. */
function fallen(v: number, t: number) {
  const free = Math.min(t, (FASTEST - v) / GRAVITY);
  return v * free + (GRAVITY * free * free) / 2 + FASTEST * (t - free);
}
function timeFor(v: number, far: number) {
  const free = (FASTEST - v) / GRAVITY, first = fallen(v, free);
  return far > first ? free + (far - first) / FASTEST : (Math.sqrt(v * v + 2 * GRAVITY * far) - v) / GRAVITY;
}
const fade = (t: number, ms: number) => Math.exp((-t * 1_000) / ms);

const LEGS = BANDS.reduce<Leg[]>((legs, [, holds], i) => {
  const last = legs.at(-1), from = last?.until ?? HOOK / 1_000, top = last ? TIERS[i - 1] + BANDS[i - 1][0] : 0, speed = last ? KICK : 0, lag = last ? BANDS[i - 1][0] + last.late * fade(last.until - last.touch, FOLLOW) : 0;
  const t = timeFor(speed, TIERS[i] - top), touch = from + t;
  return [...legs, { from, top, speed, lag, touch, hits: Math.min(FASTEST, speed + GRAVITY * t), late: lag * fade(t, FOLLOW), until: touch + holds / 1_000 }];
}, []);

export function fall(points: number) {
  const own = Math.max(0, TIERS.indexOf(points)), landsAt = LEGS[own].until * 1_000, endsAt = landsAt + REST[TIERS[own]];
  return {
    landsAt, endsAt,
    at(ms: number): Moment {
      const t = ms / 1_000, i = LEGS.findIndex((leg, k) => k === own || t < leg.until), { from, top, speed, lag, touch, hits, late, until } = LEGS[i], [most] = BANDS[i];
      if (t < touch) { // falling
        const s = Math.max(0, t - from), behind = lag * fade(s, FOLLOW);
        return { depth: top + fallen(speed, s) - behind, below: behind, band: -1, stretch: 0, strain: 0, snapped: i, speed: t < from ? 0 : Math.min(FASTEST, speed + GRAVITY * s) / FASTEST, landed: false };
      }
      const behind = late * fade(t - touch, FOLLOW);
      if (t < until) { // on a band, which slows it down from the speed it had
        const slow = (hits * (t - touch)) / most, stretch = most * (1 - Math.exp(-slow));
        return { depth: TIERS[i] - behind, below: stretch + behind, band: i, stretch, strain: (t - touch) / (until - touch), snapped: i, speed: (hits * Math.exp(-slow)) / FASTEST, landed: false };
      }
      const s = t - until, stretch = most * fade(s, 150) * Math.cos((2 * Math.PI * s) / 0.38), rest = s > 0.3 ? 0 : behind; // its own band springs back
      return { depth: TIERS[i] - rest, below: stretch + rest, band: i, stretch, strain: 0, snapped: i, speed: 0, landed: true };
    },
  };
}
