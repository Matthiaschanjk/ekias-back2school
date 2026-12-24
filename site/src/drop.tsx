/** The drop. The answer falls on a swing tag onto the elastic band of each tier, until its own one holds. fall.ts knows where everything is; this draws it. */
import { batch, signal, useSignalEffect } from "@preact/signals";
import { useEffect, useRef } from "preact/hooks";
import { BUDDIES, type Got } from "../../shared/protocol.ts";
import type { Settings } from "../../shared/settings.ts";
import { Art, SharkBody } from "./art.tsx";
import { camera, SCALE, stopCamera } from "./bag.tsx";
import { buzz } from "./buzz.ts";
import { fall, TIERS, type Moment } from "./fall.ts";
import { play, wind } from "./sound.ts";
import { calm } from "./theme.ts";

/** Where the falling tag is right now; null when nothing falls. */
const moment = signal<Moment | null>(null);

/**
 * The bands below a starting depth. They live in the bag, so they scroll past with it. Each is two halves that meet under the tag.
 * falling: a tag is on its way, so nothing may give away yet where it will stop.
 */
export function TierLines({ from, reached, tiers, falling }: { from: number; reached: number; tiers: Settings["tiers"]; falling: boolean }) {
  const box = useRef<HTMLDivElement>(null), half = useRef(0), bent = useRef(0), own = TIERS.indexOf(reached);
  useSignalEffect(() => {
    const m = moment.value, bands = [...(box.current?.children ?? [])] as HTMLElement[], snapped = m ? m.snapped : own, landed = m ? m.landed : own >= 0;
    if (!m && falling && !calm()) return;
    half.current ||= (bands[0]?.clientWidth ?? 0) / 2;
    const bend = m && m.band >= 0 ? Math.atan2(m.stretch * SCALE, half.current) : 0;
    for (const [i, el] of bands.entries()) {
      if (i < snapped && !el.classList.contains("snapped")) { el.style.setProperty("--bend", bent.current + "rad"); el.classList.add("snapped", "lit"); } // its halves fly back from where they are
      if (i !== (m ? m.band : own)) continue;
      el.classList.add("lit"); el.classList.toggle("own", landed);
      bent.current = bend;
      for (const [k, side] of [1, -1].entries()) (el.children[k] as HTMLElement).style.transform = bend ? `rotate(${side * bend}rad) scaleX(${1 / Math.cos(bend)})` : "";
    }
  });
  return (
    <div ref={box}>
      {TIERS.map((p) => <div key={p} class="tierline" style={{ top: (from + p) * SCALE, "--tier": `var(--t${p})` }}><i /><i /><span>{tiers[p].name}</span><b>{p}</b></div>)}
    </div>
  );
}

/** Fifteen rays around the tag, fading out on the way. */
const RAYS = Array.from({ length: 15 }, (_, i) => { const at = (deg: number) => `${(330 * Math.cos((deg * Math.PI) / 180)).toFixed(1)} ${(330 * Math.sin((deg * Math.PI) / 180)).toFixed(1)}`; return `M0 0L${at(i * 24 - 4.5)}L${at(i * 24 + 4.5)}Z`; }).join("");
const SPARKS: Record<number, number> = { 10: 0, 15: 3, 30: 6, 60: 10, 85: 14, 100: 18 };
const THUD: Record<number, number> = { 10: 2, 15: 2, 30: 3, 60: 5, 85: 7, 100: 9 }; // pixels
const BUZZ: Record<number, number | number[]> = { 10: 20, 15: 20, 30: 30, 60: [30, 50, 40], 85: [40, 50, 40, 50, 60], 100: [50, 50, 50, 50, 50, 50, 160] };

/** buddy: the player's own one holds on to the tag. A shark needs no ride: it swims next to every answer. */
export function Drop({ got, from, buddy, onLanded }: { got: Got; from: number; buddy: number; onLanded: () => void }) {
  const box = useRef<HTMLDivElement>(null), shark = useRef<SVGSVGElement>(null), swing = useRef<HTMLDivElement>(null), tag = useRef<HTMLDivElement>(null), rush = useRef<HTMLDivElement>(null);
  useEffect(() => {
    stopCamera(); camera.value = from;
    if (calm()) { // reduced motion: no fall, just a quick fade
      camera.value = from + got.pts; box.current?.classList.add("landed", "quick"); play("land", got.pts);
      const t = setTimeout(onLanded, 700);
      return () => clearTimeout(t);
    }
    const f = fall(got.pts), start = performance.now(), air = wind();
    let frame = 0, last = start, pace = 0, snapped = 0, landed = false;
    play("drop");
    const step = (t: number) => {
      const ms = Math.max(0, t - start), m = f.at(ms), s = ms / 1000, tight = Math.max(-0.5, Math.min(1, m.stretch / 3));
      batch(() => { camera.value = from + m.depth; moment.value = m; });
      while (snapped < m.snapped) { play("pass", snapped); buzz(8); snapped++; }
      if (m.landed && !landed) {
        landed = true; box.current?.classList.add("landed"); air.stop(); play("land", got.pts); buzz(BUZZ[got.pts] ?? 20);
        const px = THUD[got.pts] ?? 2;
        box.current?.closest(".play")?.animate([{ translate: `0 ${px}px` }, { translate: `0 ${-px * 0.6}px` }, { translate: `0 ${px * 0.3}px` }, { translate: "0 0" }], { duration: 340, easing: "ease-out" });
      } else if (!landed) air.blow(m.speed);
      // The tag gets longer in the fall, flatter on a band, and trembles while a deep one makes up its mind.
      if (swing.current) swing.current.style.translate = `${Math.sin(ms / 8) * m.strain ** 2 * m.band * 0.5}px ${m.below * SCALE}px`;
      if (tag.current) tag.current.style.scale = `${1 - 0.05 * m.speed + 0.07 * tight} ${1 + 0.08 * m.speed - 0.11 * tight}`;
      // What rushes past, and the shark, follow the speed a little later, so that a snapping band doesn't make them jump.
      pace += (m.speed - pace) * (1 - Math.exp((last - t) / 110)); last = t;
      if (rush.current) { rush.current.style.opacity = String(pace); rush.current.style.transform = `translate3d(0, ${-((m.depth * SCALE * 1.8) % 480)}px, 0)`; }
      const arrive = 1 - Math.min(1, s / 0.8), sway = Math.sin(s * 3.1);
      if (shark.current) shark.current.style.transform = `translate(${-arrive * 120 + sway * 10}px, ${-arrive * 260 - pace * 46 + Math.cos(s * 2.3) * 8}px) rotate(${landed ? sway * 5 : 20 + sway * 6 + arrive * 25}deg)`;
      if (ms >= f.endsAt) return onLanded();
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => { cancelAnimationFrame(frame); air.stop(); moment.value = null; };
  }, []);
  const sparks = SPARKS[got.pts] ?? 0, name = BUDDIES[buddy];
  return (
    <div class="drop" ref={box} role="status" aria-label={`${got.typed} is falling`} style={{ "--tier": `var(--t${got.pts})` }}>
      {!calm() && <><div class="rush" ref={rush} /><svg class="diver" ref={shark} viewBox="-4 -4 124 104" width="112" aria-hidden="true"><SharkBody /></svg></>}
      <div class="swing" ref={swing}>
        {got.pts >= 85 && <svg class="rays" viewBox="-330 -330 660 660" width="660" height="660" aria-hidden="true"><radialGradient id="fade" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="330"><stop offset=".17" stop-color="currentColor" /><stop offset=".96" stop-color="currentColor" stop-opacity="0" /></radialGradient><path d={RAYS} fill="url(#fade)" /></svg>}
        <svg class="string" viewBox="0 0 40 60" width="40" height="60" aria-hidden="true"><path d="M20 0C6 22 34 34 20 58" /></svg>
        <div class="tag" ref={tag}>{name && name !== "shark" && <span class="rider"><Art id={name} size={46} /></span>}<span>{got.typed}</span></div>
        {Array.from({ length: sparks }, (_, i) => <span key={i} class="burst" style={{ "--turn": `${(i * 360) / sparks + 12}deg`, "--far": `${90 + ((i * 37) % 60)}px`, "--late": `${(i % 4) * 40}ms` }}><Art id="sparkle" size={i % 3 ? 14 : 22} /></span>)}
      </div>
      {got.pts === 100 && <span class="confetti">{Array.from({ length: 30 }, (_, i) => <i key={i} style={{ left: `${(i * 61) % 100}%`, background: `var(--t${[15, 30, 60, 85, 100][i % 5]})`, "--late": `${(i * 47) % 620}ms`, "--spin": `${(i % 2 ? 1 : -1) * (300 + ((i * 83) % 400))}deg`, "--drift": `${((i * 29) % 70) - 35}px` }} />)}</span>}
    </div>
  );
}
