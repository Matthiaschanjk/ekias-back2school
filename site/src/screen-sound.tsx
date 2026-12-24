/** The projector's sounds. The page itself only calls useScreenSounds() and shows <SoundHint />. */
import { useEffect, useRef, useState } from "preact/hooks";
import type { Phase, Row } from "../../shared/protocol.ts";
import { cheers } from "./cheers.ts";
import { keptSound, play, setSound, soundOn, soundWaits } from "./sound.ts";

/** The big moments, for the whole room: names popping in, somebody's 100, a new leader, the end of a round and the podium. */
export function useScreenSounds(phase: Phase, rows: Row[] | null) {
  const before = useRef<{ phase: Phase; rows: Row[] } | null>(null), pops = useRef(0);
  useEffect(() => {
    const was = before.current;
    before.current = rows && { phase, rows };
    if (!was || !rows) return;
    const { joined, hundreds, leader } = cheers(was.rows, rows);
    for (let i = 0; i < Math.min(joined, 8); i++) setTimeout(() => play("pop", pops.current++), i * 90);
    if (phase === "open" && hundreds) play("gold"); else if (phase === "open" && leader) play("leader");
    if (phase === "closed" && was.phase === "open") play("over");
    if (phase === "podium" && was.phase !== "podium") play("podium");
  }, [phase, rows]);
}
/** Browsers keep a page silent until someone clicks on it. After that, every click turns the sound on or off. */
export function SoundHint() {
  const [shown, show] = useState(true), quiet = !soundOn.value || soundWaits.value;
  useEffect(() => {
    soundOn.value = true;
    let first = true;
    const click = () => { if (first) { first = false; setSound(true, false); } else setSound(!soundOn.value, false); show(true); };
    addEventListener("click", click);
    return () => { removeEventListener("click", click); keptSound(); };
  }, []);
  useEffect(() => { if (!shown) return; const t = setTimeout(() => show(false), quiet ? 30_000 : 2_500); return () => clearTimeout(t); }, [shown, quiet]);
  return shown ? <p class="hint-sound">{quiet ? "Click anywhere to turn the sound on" : "Sound is on"}</p> : null;
}
