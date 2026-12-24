/** Small pieces that several screens share. */
import { createContext } from "preact";
import { useContext, useEffect, useState } from "preact/hooks";
import { BUDDIES } from "../../shared/protocol.ts";
import { Art } from "./art.tsx";

/** The size can also come from CSS, as --size. */
export const Buddy = ({ b, size }: { b: number; size?: number }) => <span class={`buddy b${b}`} style={size ? { "--size": size + "px" } : undefined}><Art id={BUDDIES[b] ?? "bear"} /></span>;

/** One square per question. Points, 0 for a miss, -1 while answering; the rest haven't been reached. */
export const Squares = ({ q, of }: { q: number[]; of: number }) => (
  <span class="squares" style={{ "--of": of }} role="img" aria-label={`${q.filter((p) => p >= 0).length} of ${of} questions done`}>
    {Array.from({ length: of }, (_, i) => {
      const p = q[i];
      return <i key={i} class={p === undefined ? "" : p < 0 ? "now" : p ? "hit p" + p : "miss"} style={p > 0 ? { background: `var(--t${p})` } : undefined} />;
    })}
  </span>
);

/** Milliseconds until a moment on this phone's own clock, refreshed often enough for a countdown in seconds. */
export function useLeft(until: number) {
  const [, again] = useState(0);
  useEffect(() => { const t = setInterval(() => again((n) => n + 1), 100); return () => clearInterval(t); }, [until]);
  return Math.max(0, until - performance.now());
}
/** Long names are set a little smaller, so that 16 letters still fit. */
const nameClass = (n: string) => (n.length > 11 ? "name long" : "name");
/** True on the projector while the host hides the names there. */
export const Veiled = createContext(false);
/** A player's name, or a stroke of marker pen about as long. */
export const Name = ({ n }: { n: string }) => (useContext(Veiled) ? <span class="name struck" role="img" aria-label="Hidden name" style={{ "--long": Math.min(11, Math.max(4, n.length)) }} /> : <span class={nameClass(n)}>{n}</span>);
/** Everyone with the same buddy is a team. */
export const teamName = (b: number) => { const s: string = BUDDIES[b] ?? ""; return s.slice(0, 1).toUpperCase() + s.slice(1); };
/** A number whose digits are all equally wide, so it doesn't wobble while it counts. The heading font has no such digits of its own. */
export const Num = ({ n }: { n: number }) => <span class="num" aria-label={String(n)}>{[...String(n)].map((d, i, all) => <i key={all.length - i} aria-hidden="true">{d}</i>)}</span>;
/** 4th, 21st, 112th */
export const place = (n: number) => n + (["th", "st", "nd", "rd"][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] ?? "th");
export const plural = (n: number, one: string, many = one + "s") => `${n} ${n === 1 ? one : many}`;
