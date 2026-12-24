/**
 * The drop. The answer falls on a swing tag, past a dashed line for each tier, and stops at its own.
 * Every drop starts at the same speed, so nobody can tell how deep it will go until it slows down.
 */
import { useSignalEffect } from "@preact/signals";
import { useEffect, useRef } from "preact/hooks";
import type { Got } from "../../shared/protocol.ts";
import type { Settings } from "../../shared/settings.ts";
import { Art, SharkBody } from "./art.tsx";
import { camera, SCALE, stopCamera } from "./bag.tsx";
import { play, wind } from "./sound.ts";
import { calm } from "./theme.ts";

const TIERS = [10, 15, 30, 60, 85, 100];
const HOOK = 420, SETTLE = 480; // milliseconds: the tag is hung up, and swings to a stop
const SPEED = 46, BRAKE = 95, GRAVITY = 210; // centimetres and seconds

/** The tier lines below a starting depth. They live in the bag, so they scroll past with it. */
export function TierLines({ from, reached, tiers }: { from: number; reached: number; tiers: Settings["tiers"] }) {
  const box = useRef<HTMLDivElement>(null), lit = useRef(-1);
  useSignalEffect(() => {
    const fallen = camera.value - from, passed = TIERS.filter((at) => at <= reached && fallen >= at - 0.3).length;
    if (passed === lit.current || !box.current) return; // most frames change nothing here
    lit.current = passed;
    [...box.current.children].forEach((el, i) => el.classList.toggle("lit", i < passed));
  });
  return (
    <div ref={box}>
      {TIERS.map((p) => <div key={p} class={p === reached ? "tierline own" : "tierline"} style={{ top: (from + p) * SCALE, "--tier": `var(--t${p})` }}><span>{tiers[p].name}</span><b>{p}</b></div>)}
    </div>
  );
}

export function Drop({ got, from, onLanded }: { got: Got; from: number; onLanded: () => void }) {
  const shark = useRef<SVGSVGElement>(null), tag = useRef<HTMLDivElement>(null);
  useEffect(() => {
    stopCamera(); camera.value = from;
    if (calm()) { // reduced motion: no fall, just a quick fade
      camera.value = from + got.pts; tag.current?.classList.add("landed", "quick"); play("land", got.pts);
      const t = setTimeout(onLanded, 700);
      return () => clearTimeout(t);
    }
    const goal = from + got.pts, start = performance.now();
    let frame = 0, last = start, speed = 0, landed = 0, passed = 0;
    play("drop");
    const air = wind();
    const step = (t: number) => {
      const dt = Math.min(0.12, (t - last) / 1000); last = t;
      const left = goal - camera.value;
      if (t - start > HOOK && !landed) {
        speed = Math.min(speed + GRAVITY * dt, SPEED, Math.sqrt(2 * BRAKE * Math.max(0, left)) + 0.6);
        camera.value = left < 0.08 ? goal : Math.min(goal, camera.value + speed * dt);
        while (passed < TIERS.length && TIERS[passed] <= got.pts && camera.value - from >= TIERS[passed] - 0.3) { play("pass", passed); passed++; }
        if (camera.value === goal) { landed = t; speed = 0; tag.current?.classList.add("landed"); air.stop(); play("land", got.pts); }
        else air.blow(speed / SPEED);
      }
      // The shark dives in from above, keeps pace, and drifts a little.
      const s = (t - start) / 1000, arrive = 1 - Math.min(1, s / 0.9), sway = Math.sin(s * 3.1);
      if (shark.current) shark.current.style.transform = `translate(${-arrive * 120 + sway * 10}px, ${-arrive * 260 - speed * 0.9 + Math.cos(s * 2.3) * 8}px) rotate(${landed ? sway * 5 : 24 + sway * 7 + arrive * 25}deg)`;
      if (landed && t - landed > SETTLE) return onLanded();
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => { cancelAnimationFrame(frame); air.stop(); };
  }, []);
  const sparks = { 10: 0, 15: 3, 30: 5, 60: 8, 85: 12, 100: 18 }[got.pts] ?? 0;
  return (
    <div class="drop" role="status" aria-label={`${got.typed} is falling`}>
      {!calm() && <svg class="diver" ref={shark} viewBox="-4 -4 124 104" width="112" aria-hidden="true"><SharkBody /></svg>}
      <div class="swing" ref={tag} style={{ "--tier": `var(--t${got.pts})` }}>
        <svg class="string" viewBox="0 0 40 60" width="40" height="60" aria-hidden="true"><path d="M20 0C6 22 34 34 20 58" /></svg>
        <div class="tag"><span>{got.typed}</span></div>
        {Array.from({ length: sparks }, (_, i) => <span key={i} class="burst" style={{ "--turn": `${(i * 360) / sparks + 12}deg`, "--far": `${90 + ((i * 37) % 60)}px`, "--late": `${(i % 4) * 40}ms` }}><Art id="sparkle" size={i % 3 ? 14 : 22} /></span>)}
      </div>
    </div>
  );
}
