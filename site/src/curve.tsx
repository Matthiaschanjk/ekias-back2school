/** The bell curve: a smooth curve of everyone's scores, filled in up to the player, reshaping as more people finish. */
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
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

export function Curve({ scores, mine, max, height = 190, big = false }: { scores: number[]; mine?: number; max: number; height?: number; big?: boolean }) {
  const box = useRef<HTMLDivElement>(null), [width, setWidth] = useState(320);
  useLayoutEffect(() => {
    const el = box.current!, watch = new ResizeObserver(() => setWidth(el.clientWidth));
    setWidth(el.clientWidth); watch.observe(el);
    return () => watch.disconnect();
  }, []);
  const heights = density(scores, max, POINTS), peak = Math.max(...heights, 1e-9);
  const shape = useGliding(heights.map((h) => h / peak));
  const side = big ? 26 : 18, foot = big ? 40 : 28, head = mine === undefined ? 10 : 30, base = height - foot;
  const x = (score: number) => side + (score / max) * (width - 2 * side), y = (share: number) => base - share * (base - head);
  const dots = shape.map((h, i) => [x((i * max) / (POINTS - 1)), y(h)]), path = (list: number[][]) => list.map(([a, b], i) => `${i ? "L" : "M"}${a.toFixed(1)} ${b.toFixed(1)}`).join("");
  const at = mine === undefined ? 0 : (mine / max) * (POINTS - 1), i = Math.min(POINTS - 2, Math.floor(at)), mineY = mine === undefined ? 0 : y(shape[i] + (shape[i + 1] - shape[i]) * (at - i));
  const mineX = mine === undefined ? 0 : x(mine), flag = Math.min(width - side - 22, Math.max(side + 22, mineX));
  const label = scores.length ? `Bell curve of ${scores.length} round scores from 0 to ${max}.${mine === undefined ? "" : ` Yours is ${mine}.`}` : "The bell curve is still empty";
  return (
    <div class={big ? "curve big" : "curve"} ref={box}>
      <svg width={width} height={height} role="img" aria-label={label}>
        <path class="all" d={`${path(dots)}L${x(max)} ${base}L${x(0)} ${base}Z`} />
        {mine !== undefined && <path class="left" d={`${path([...dots.filter(([a]) => a <= mineX), [mineX, mineY]])}L${mineX} ${base}L${x(0)} ${base}Z`} />}
        <path class="edge" d={path(dots)} />
        <path class="ground" d={`M${x(0)} ${base}H${x(max)}`} />
        {[0, 0.25, 0.5, 0.75, 1].map((p) => <text key={p} x={x(p * max)} y={height - (big ? 10 : 8)} text-anchor="middle">{Math.round(p * max)}</text>)}
        {mine !== undefined && <g class="me"><path d={`M${mineX} ${base}V${Math.min(mineY - 6, base - 8)}`} /><circle cx={mineX} cy={mineY} r="6" /><g transform={`translate(${flag} ${Math.max(2, Math.min(mineY - 34, base - 40))})`}><rect x="-22" width="44" height="24" rx="7" /><text y="17" text-anchor="middle">You</text></g></g>}
      </svg>
    </div>
  );
}
