/** A few short sounds, made on the spot so that there is nothing to download. Off unless the player turns them on: 100 phones share the room. */
import { signal } from "@preact/signals";

export const soundOn = signal(false);
let audio: AudioContext | undefined;
export function toggleSound() {
  soundOn.value = !soundOn.value;
  if (soundOn.value) { audio ??= new AudioContext(); void audio.resume(); play("pass", 3); }
}
function tone(from: number, to: number, seconds: number, loud = 0.12, type: OscillatorType = "triangle", late = 0) {
  if (!audio) return;
  const t = audio.currentTime + late, o = audio.createOscillator(), g = audio.createGain();
  o.type = type; o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(to, t + seconds);
  g.gain.setValueAtTime(loud, t); g.gain.exponentialRampToValueAtTime(0.001, t + seconds);
  o.connect(g).connect(audio.destination); o.start(t); o.stop(t + seconds);
}
/** drop: the tag lets go. pass: it crosses a tier line. land: it stops. miss: time's up. tick: the last seconds. */
export function play(what: "drop" | "pass" | "land" | "miss" | "tick", level = 0) {
  if (!soundOn.value) return;
  if (what === "drop") tone(520, 160, 0.35, 0.08, "sine");
  if (what === "pass") tone(300 + level * 90, 360 + level * 90, 0.09);
  if (what === "land") [0, 4, 7, 12].slice(0, level >= 85 ? 4 : level >= 30 ? 3 : 1).forEach((n, i) => { const f = 392 * 2 ** (n / 12); tone(f, f, 0.3, 0.1, "triangle", i * 0.08); });
  if (what === "miss") tone(220, 110, 0.4, 0.1, "sine");
  if (what === "tick") tone(880, 880, 0.05, 0.05, "square");
}
