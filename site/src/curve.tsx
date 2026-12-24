/** The bell curve: a smooth curve of everyone's scores, filled in up to the player, reshaping as more people finish. */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import { density } from "../../shared/board.ts";
import { calm } from "./theme.ts";

const POINTS = 141;

/** Slides from the old values to the new ones instead of jumping. */
function useGliding(target: number[], ms = 700) {
  const [shown, show] = useState(target), from = useRef(target), key = target.map((v) => v.toFixed(3)).join();
  useEffect(() => {
    if (calm()) { show(target); return; }
    const start = performance.now(), old = from.current;
    let frame = 0;
    const step = (t: number) => {
      const p = Math.min(1, (t - start) / ms), k = 1 - (1 - p) ** 3;
      show((from.current = target.map((v, i) => (old[i] ?? 0) + (v - (old[i] ?? 0)) * k)));
      if (p < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [key]);
  return shown;
}

/** big: for the projector. It fills the space it gets, and marks the average instead of a player. */
export function Curve({ scores, mine, max, height = 190, big = false }: { scores: number[]; mine?: number; max: number; height?: number; big?: boolean }) {
  // Everything is laid out in em, the size of the labels, so it grows with them.
  const box = useRef<HTMLDivElement>(null), [{ width, tall, em }, measure] = useState({ width: 320, tall: height, em: 13 });
  useLayoutEffect(() => {
    const el = box.current!, look = () => measure({ width: el.clientWidth, tall: big ? el.clientHeight : height, em: parseFloat(getComputedStyle(el).fontSize) }), watch = new ResizeObserver(look);
    look(); watch.observe(el);
    return () => watch.disconnect();
  }, []);
  const heights = useMemo(() => density(scores, max, POINTS), [scores.join(), max]), peak = Math.max(...heights, 1e-9);
  const shape = useGliding(heights.map((h) => h / peak));
  const at = big ? (scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : undefined) : mine, name = big ? `Average ${Math.round(at ?? 0)}` : "You";
  const side = 1.4 * em, foot = 2.1 * em, head = at === undefined ? 0.8 * em : big ? 2.6 * em : 2.3 * em, base = tall - foot;
  const x = (score: number) => side + (score / max) * (width - 2 * side), y = (share: number) => base - share * (base - head);
  const dots = shape.map((h, i) => [x((i * max) / (POINTS - 1)), y(h)]), path = (list: number[][]) => list.map(([a, b], i) => `${i ? "L" : "M"}${a.toFixed(1)} ${b.toFixed(1)}`).join("");
  const step = at === undefined ? 0 : (at / max) * (POINTS - 1), i = Math.min(POINTS - 2, Math.floor(step)), atX = at === undefined ? 0 : x(at), atY = at === undefined ? 0 : y(shape[i] + (shape[i + 1] - shape[i]) * (step - i));
  const wide = (name.length * 0.6 + 1.2) * em, high = 1.75 * em, flag = Math.min(width - wide / 2 - 2, Math.max(wide / 2 + 2, atX));
  const label = scores.length ? `Bell curve of ${scores.length} round scores from 0 to ${max}.${mine === undefined ? "" : ` Yours is ${mine}.`}` : "The bell curve is still empty";
  const ticks = big ? [0, 0.5, 1] : [0, 0.25, 0.5, 0.75, 1], flagY = big ? 0 : Math.max(2, Math.min(atY - 2.6 * em, base - 3 * em)); // big: above the whole curve, so that it never covers the peak
  return (
    <div class={big ? "curve big" : "curve"} ref={box}>
      <svg width={width} height={tall} role="img" aria-label={label}>
        {big && !scores.length && <path class="ghost" d={path(shape.map((_, i) => [x((i * max) / (POINTS - 1)), y(0.72 * Math.exp(-0.5 * ((i / (POINTS - 1) - 0.5) / 0.16) ** 2))]))} />}
        {scores.length > 0 && <path class="all" d={`${path(dots)}L${x(max)} ${base}L${x(0)} ${base}Z`} />}
        {at !== undefined && <path class="left" d={`${path([...dots.filter(([a]) => a <= atX), [atX, atY]])}L${atX} ${base}L${x(0)} ${base}Z`} />}
        {scores.length > 0 && <path class="edge" d={path(dots)} />}
        <path class="ground" d={`M${x(0)} ${base}H${x(max)}`} />
        {ticks.map((p) => <text key={p} x={x(p * max)} y={tall - 0.6 * em} text-anchor="middle">{Math.round(p * max)}</text>)}
        {at !== undefined && <g class="me"><path d={`M${atX} ${base}V${big ? high : Math.min(atY - 0.5 * em, base - 0.6 * em)}`} /><circle cx={atX} cy={atY} r={0.46 * em} /><g transform={`translate(${flag} ${flagY})`}><rect x={-wide / 2} width={wide} height={high} rx={0.5 * em} /><text y={1.24 * em} text-anchor="middle">{name}</text></g></g>}
      </svg>
    </div>
  );
}
