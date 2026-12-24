/** The inside of the bag. A camera hangs at a depth in centimetres, and the bag moves past it. One point is one centimetre. */
import { signal, useSignalEffect } from "@preact/signals";
import type { ComponentChildren } from "preact";
import { useRef } from "preact/hooks";
import { Art } from "./art.tsx";
import { calm } from "./theme.ts";

export const SCALE = 8; // pixels per centimetre
const ANCHOR = 0.45; // the camera's depth is this far down the screen

/** How deep we are looking. Below zero is above the rim, in the room. */
export const camera = signal(0);
let moving = 0;
export function stopCamera() { cancelAnimationFrame(moving); }
export function lookAt(cm: number, ms = 0) {
  stopCamera();
  if (!ms || calm()) { camera.value = cm; return; }
  const from = camera.value, start = performance.now();
  const step = (t: number) => {
    const p = Math.min(1, (t - start) / ms);
    camera.value = from + (cm - from) * (p < 0.5 ? 4 * p ** 3 : 1 - (-2 * p + 2) ** 3 / 2);
    if (p < 1) moving = requestAnimationFrame(step);
  };
  moving = requestAnimationFrame(step);
}
/** From here the room fills the screen, with just the rim of the bag along the bottom. */
export const inTheRoom = () => -((window.visualViewport?.height ?? innerHeight) * (1 - ANCHOR) - 74) / SCALE;

/** What drifts past on the way down, for a bag that is 700 cm deep. */
const LOST: [cm: number, what: string][] = [
  [30, "water bottle, still full"], [90, "the pen you lent someone"], [160, "laundry coins"], [240, "week 1 notes, untouched"], [330, "orientation T-shirt"],
  [420, "calculator, no battery"], [510, "someone else's matric card"], [600, "an Allen key, keep it"], [700, "the bottom of the bag"],
];

export function Bag({ max, children }: { max: number; children?: ComponentChildren }) {
  const deep = useRef<HTMLDivElement>(null), deepest = useRef<HTMLDivElement>(null), world = useRef<HTMLDivElement>(null);
  useSignalEffect(() => {
    const cm = camera.value, down = Math.min(1, Math.max(0, cm / max)) * 2;
    // Blue at the rim, deep blue halfway, navy at the bottom. Fading layers in is far cheaper than changing a colour.
    if (deep.current) deep.current.style.opacity = String(Math.min(1, down));
    if (deepest.current) deepest.current.style.opacity = String(Math.max(0, down - 1));
    if (world.current) world.current.style.transform = `translate3d(0, ${-cm * SCALE}px, 0)`;
  });
  return (
    <div class="bag" aria-hidden="true">
      <div class="lining deep" ref={deep} /><div class="lining deepest" ref={deepest} /><div class="lining shadow" />
      <div class="world" ref={world} style={{ top: `${ANCHOR * 100}%` }}>
        <div class="room">{[[12, 60], [82, 110], [30, 220], [68, 300], [90, 420], [8, 380], [48, 520]].map(([x, y], i) => <span key={i} class={i % 2 ? "spark dark" : "spark"} style={{ left: x + "%", bottom: y + "px" }}><Art id="sparkle" size={i % 3 ? 16 : 24} /></span>)}</div>
        <svg class="rim" viewBox="0 0 100 80" preserveAspectRatio="none"><path d="M-2 -12V-4Q50 34 102 -4V-12Z" fill="var(--peach)" /><path d="M-2 -4Q50 34 102 -4V40Q50 78 -2 40Z" fill="var(--yellow)" stroke="var(--navy)" stroke-width="4" vector-effect="non-scaling-stroke" /><path d="M-2 28Q50 66 102 28" fill="none" stroke="var(--navy)" stroke-width="2.5" stroke-dasharray="9 7" opacity=".55" vector-effect="non-scaling-stroke" /></svg>
        <div class="strap left" style={{ height: max * SCALE + 40 }} /><div class="strap right" style={{ height: max * SCALE + 40 }} />
        {LOST.map(([cm, what], i) => <span key={cm} class={i % 2 ? "lost right" : "lost"} style={{ top: (cm * max * SCALE) / 700 }}>{what}</span>)}
        {children}
        <div class="floor" style={{ top: max * SCALE + 34 }} />
      </div>
    </div>
  );
}

export function Tape({ max }: { max: number }) {
  const strip = useRef<HTMLDivElement>(null), depth = useRef<HTMLSpanElement>(null);
  useSignalEffect(() => {
    if (strip.current) strip.current.style.transform = `translate3d(0, ${-camera.value * SCALE}px, 0)`;
    const cm = Math.max(0, Math.round(camera.value)) + " cm";
    if (depth.current && depth.current.textContent !== cm) depth.current.textContent = cm;
  });
  return (
    <div class="tape" aria-hidden="true">
      <div class="strip" ref={strip} style={{ top: `${ANCHOR * 100}%`, height: max * SCALE + 14 }}>
        {Array.from({ length: max / 10 }, (_, i) => <span key={i} style={{ top: (i + 1) * 10 * SCALE }}>{(i + 1) * 10}</span>)}
      </div>
      <b class="you" style={{ top: `${ANCHOR * 100}%` }}>You<span ref={depth} /></b>
    </div>
  );
}
