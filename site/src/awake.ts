/** Keeps the screen on, so that a phone waiting in the lobby isn't dark when the round starts, and the projector never goes to sleep. */
import { signal } from "@preact/signals";

const ENOUGH = 30 * 60_000; // after this long without a tap or any news nobody is looking any more, so the phone may save its battery

/** False while the browser won't do it: it may be too old or low on battery, and iPhones want a tap first. */
export const awake = signal(false);
let lock: WakeLockSentinel | null = null, asking = false, wanted = false, long = 0, timer: ReturnType<typeof setTimeout> | undefined;

async function ask() {
  if (!wanted || lock || asking || document.visibilityState !== "visible") return;
  asking = true;
  try {
    const got = await navigator.wakeLock.request("screen");
    if (!got.released) { lock = got; awake.value = true; got.addEventListener("release", () => { lock = null; awake.value = false; }); }
  } catch { /* the next tap asks again */ }
  asking = false;
}
/** Keeps the screen on from now, for so long at most. Call it again whenever something happens. */
export function stayAwake(ms = ENOUGH) {
  wanted = true; long = ms; clearTimeout(timer);
  if (ms !== Infinity) timer = setTimeout(() => { wanted = false; void lock?.release(); }, ms);
  void ask();
}
for (const tap of ["click", "touchend", "keydown"]) addEventListener(tap, () => { if (long) stayAwake(long); }, { capture: true, passive: true });
document.addEventListener("visibilitychange", () => void ask()); // hiding the page lets the screen go, so it's asked for again
