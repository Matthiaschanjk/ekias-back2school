/**
 * Every sound in the game, made on the spot from tones and noise, so there is nothing to download.
 * Phones are silent until their player turns the sound on, because 100 of them share one room. The projector plays the big moments.
 */
import { signal } from "@preact/signals";

/** Where a sound goes, and when it starts. The same code can play it live or draw it for a check. */
export type Kit = { audio: BaseAudioContext; out: AudioNode; at: number };
type Tone = { wave?: OscillatorType; from: number; to?: number; late?: number; long: number; loud: number; soft?: number };

/** Semitones above C5. */
const note = (n: number) => 523.25 * 2 ** (n / 12);
const SCALE = [0, 2, 4, 7, 9, 12]; // five notes that sound right together in any order, and the next C

function tone({ audio, out, at }: Kit, { wave = "sine", from, to = from, late = 0, long, loud, soft = 0.004 }: Tone) {
  const t = at + late, o = audio.createOscillator(), g = audio.createGain();
  o.type = wave; o.frequency.setValueAtTime(from, t); if (to !== from) o.frequency.exponentialRampToValueAtTime(to, t + long);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(loud, t + soft); g.gain.exponentialRampToValueAtTime(0.0008, t + long);
  o.connect(g).connect(out); o.start(t); o.stop(t + long + 0.02);
}
/** A wooden bar, like a xylophone's: a round tone with a short knock on top. */
function bar(k: Kit, n: number, late = 0, loud = 0.42, long = 0.5) {
  tone(k, { from: note(n), late, long, loud }); tone(k, { from: note(n) * 4, late, long: long * 0.2, loud: loud * 0.32 });
}
const noises = new WeakMap<BaseAudioContext, AudioBuffer>();
function noise(audio: BaseAudioContext) {
  let b = noises.get(audio);
  if (!b) { b = audio.createBuffer(1, audio.sampleRate, audio.sampleRate); const d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; noises.set(audio, b); }
  const s = audio.createBufferSource(); s.buffer = b; s.loop = true;
  return s;
}
/** Air: paper, wind, cymbals and drums, depending on the pitch it is filtered to. */
function hiss({ audio, out, at }: Kit, { from, to = from, late = 0, long, loud, soft = 0.01, narrow = 0.9 }: Tone & { narrow?: number }) {
  const t = at + late, s = noise(audio), f = audio.createBiquadFilter(), g = audio.createGain();
  f.type = "bandpass"; f.Q.value = narrow; f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + long);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(loud, t + soft); g.gain.exponentialRampToValueAtTime(0.0008, t + long);
  s.connect(f).connect(g).connect(out); s.start(t, Math.random()); s.stop(t + long + 0.02);
}
/** A toy trumpet: bright at first, then rounder. bend: how far it slides, in semitones. */
function horn({ audio, out, at }: Kit, n: number, late: number, long: number, loud = 0.16, bend = 0) {
  const t = at + late, f = audio.createBiquadFilter(), g = audio.createGain();
  f.type = "lowpass"; f.Q.value = 1.2; f.frequency.setValueAtTime(700, t); f.frequency.linearRampToValueAtTime(3_200, t + 0.04); f.frequency.exponentialRampToValueAtTime(1_100, t + long);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(loud, t + 0.02); g.gain.setValueAtTime(loud, t + long * 0.65); g.gain.linearRampToValueAtTime(0, t + long);
  for (const off of [-4, 5]) { const o = audio.createOscillator(); o.type = "sawtooth"; o.detune.value = off; o.frequency.setValueAtTime(note(n), t); if (bend) o.frequency.linearRampToValueAtTime(note(n + bend), t + long); o.connect(f); o.start(t); o.stop(t + long + 0.02); }
  f.connect(g).connect(out);
}
const thud = (k: Kit, late = 0, loud = 0.6) => { tone(k, { from: 210, to: 62, late, long: 0.2, loud }); hiss(k, { from: 420, to: 160, late, long: 0.1, loud: loud * 0.7, soft: 0.002 }); };
const sparkle = (k: Kit, late: number, many: number) => { for (let i = 0; i < many; i++) bar(k, 24 + SCALE[(i * 7 + 3) % 5] - Math.floor(i / 5) * 5, late + i * 0.055, 0.13, 0.32); };
const roll = (k: Kit, long: number) => { for (let t = 0; t < long; t += 0.042) hiss(k, { from: 900, to: 500, late: t, long: 0.08, loud: 0.35 + 0.95 * (t / long) ** 2, soft: 0.002 }); };
const chord = (k: Kit, notes: number[], late: number, long: number, loud = 0.3) => notes.forEach((n, i) => bar(k, n, late + i * 0.018, loud, long));
/** Ta-ta-ta-taa. */
const fanfare = (k: Kit, late: number, long: number) => { for (const i of [0, 1, 2]) horn(k, -5, late + i * 0.13, 0.11, 0.26); for (const n of [0, 4, 7]) horn(k, n, late + 0.39, long, 0.12); hiss(k, { from: 7_000, to: 4_000, late: late + 0.39, long: 0.9, loud: 0.16, narrow: 0.5 }); };

export const SOUNDS = {
  tap: (k: Kit) => bar(k, 7, 0, 0.9, 0.12),
  join: (k: Kit) => { bar(k, 0, 0, 0.4, 0.3); bar(k, 7, 0.09, 0.42, 0.45); },
  /** The projector: one for each name that pops in, never twice the same note in a row. */
  pop: (k: Kit, n: number) => { tone(k, { from: 300, to: 760, long: 0.07, loud: 0.22 }); bar(k, SCALE[(n * 3) % 5], 0.03, 0.26, 0.25); },
  count: (k: Kit) => { bar(k, -5, 0, 0.5, 0.35); hiss(k, { from: 2_400, long: 0.04, loud: 0.12, soft: 0.002 }); },
  go: (k: Kit) => { chord(k, [0, 4, 7, 12], 0, 0.8, 0.3); hiss(k, { from: 500, to: 4_500, long: 0.4, loud: 0.16, soft: 0.2 }); },
  question: (k: Kit) => { hiss(k, { from: 3_200, to: 1_000, long: 0.22, loud: 0.3, soft: 0.04 }); bar(k, 12, 0.06, 0.16, 0.25); },
  no: (k: Kit) => { tone(k, { wave: "triangle", from: 415, to: 330, long: 0.13, loud: 0.62 }); tone(k, { wave: "triangle", from: 330, to: 247, late: 0.13, long: 0.24, loud: 0.62 }); },
  hint: (k: Kit) => { bar(k, 4, 0, 0.34, 0.16); bar(k, 9, 0.11, 0.38, 0.35); },
  /** The last five seconds. Even seconds tick, odd ones tock. */
  tick: (k: Kit, s: number) => { tone(k, { from: s % 2 ? 1_050 : 1_400, long: 0.07, loud: 0.95, soft: 0.001 }); hiss(k, { from: 3_000, long: 0.03, loud: 0.5, soft: 0.001 }); },
  drop: (k: Kit) => { bar(k, 14, 0, 0.2, 0.1); tone(k, { from: 1_100, to: 300, late: 0.38, long: 0.5, loud: 0.26, soft: 0.05 }); },
  /** Each tier line rings one step higher than the last. */
  pass: (k: Kit, line: number) => bar(k, SCALE[line] ?? 12, 0, 0.44, 0.35),
  land: (k: Kit, points: number) => {
    thud(k);
    if (points === 10) { tone(k, { wave: "triangle", from: 392, to: 330, late: 0.07, long: 0.14, loud: 0.5 }); tone(k, { wave: "triangle", from: 330, to: 262, late: 0.2, long: 0.2, loud: 0.45 }); }
    if (points === 15) { bar(k, 0, 0.09, 0.34, 0.25); bar(k, 0, 0.21, 0.28, 0.3); } // the same note twice: a copy
    if (points === 30) [0, 4, 7].forEach((n, i) => bar(k, n, 0.09 + i * 0.09, 0.36, 0.45));
    if (points === 60) { [0, 4, 7, 12].forEach((n, i) => bar(k, n, 0.09 + i * 0.08, 0.38, 0.55)); sparkle(k, 0.42, 5); }
    if (points === 85) { [-5, 0, 4, 7, 12].forEach((n, i) => bar(k, n, 0.09 + i * 0.07, 0.36, 0.6)); chord(k, [4, 7, 12, 16], 0.48, 0.9, 0.24); sparkle(k, 0.55, 9); }
    if (points === 100) { fanfare(k, 0.1, 1); chord(k, [12, 16, 19], 0.49, 1.3, 0.2); sparkle(k, 0.7, 20); }
  },
  /** Time's up: wah, wah, wah, waaah. */
  miss: (k: Kit) => { [-10, -11, -12].forEach((n, i) => horn(k, n, i * 0.24, 0.21, 0.24)); horn(k, -13, 0.72, 0.75, 0.26, -1.5); },
  results: (k: Kit) => { roll(k, 0.6); chord(k, [0, 4, 7, 12], 0.62, 1, 0.22); hiss(k, { from: 6_500, to: 3_500, late: 0.62, long: 0.7, loud: 0.14, narrow: 0.5 }); },
  notice: (k: Kit) => { bar(k, 9, 0, 0.34, 0.12); bar(k, 16, 0.08, 0.36, 0.5); },
  /** The projector: somebody got 100. */
  gold: (k: Kit) => { bar(k, 7, 0, 0.4, 0.3); bar(k, 12, 0.07, 0.44, 0.6); sparkle(k, 0.12, 12); },
  /** A better place after an answer: one step more than the places gained, six at most. */
  up: (k: Kit, places: number) => { for (let i = 0; i <= Math.min(places, 5); i++) bar(k, SCALE[i], i * 0.07, 0.34, 0.3); },
  /** A new name at the top on the projector, or on the phone of the one who got there. */
  leader: (k: Kit) => { bar(k, 4, 0, 0.36, 0.3); bar(k, 7, 0.12, 0.36, 0.3); bar(k, 12, 0.24, 0.42, 0.7); },
  /** The projector: the round is over. A school bell, more or less. */
  over: (k: Kit) => { for (const at of [0, 0.32, 0.64]) for (const [times, loud] of [[1, 0.26], [2.76, 0.16], [5.4, 0.08], [1.5, 0.12]]) tone(k, { from: 392 * times, late: at, long: at < 0.6 ? 0.6 : 1.9, loud, soft: 0.002 }); },
  podium: (k: Kit) => { roll(k, 1.1); fanfare(k, 1.15, 0.45); for (const [n, at, long] of [[4, 2.02, 0.14], [7, 2.18, 0.14]]) horn(k, n, at, long, 0.26); for (const n of [0, 4, 7, 12]) horn(k, n, 2.35, 1.3, 0.15); sparkle(k, 2.45, 20); },
} satisfies Record<string, (k: Kit, level: number) => void>;
export type Sound = keyof typeof SOUNDS;

/** Everything runs through this, so that several sounds at once get no louder than one. */
export function mixer(audio: BaseAudioContext): AudioNode {
  const g = audio.createGain(), c = audio.createDynamicsCompressor();
  g.gain.value = 0.9; c.threshold.value = -16; c.ratio.value = 8; c.attack.value = 0.002; c.release.value = 0.16;
  g.connect(c).connect(audio.destination);
  return g;
}

// ---------------------------------------------------------------- on and off

const KEY = "ekias:sound";
const kept = () => { try { return localStorage.getItem(KEY) === "on"; } catch { return false; } };
export const soundOn = signal(kept());
/** Browsers only allow sound after the first tap or click on a page. Until then this is true. */
export const soundWaits = signal(true);
let audio: AudioContext | undefined, out: AudioNode | undefined;
/** An iPhone switched to silent mutes web pages, unless they ask for "playback" (iOS 17 and later). That can also pause the player's own music, so only while the sound is on. */
function session(type: "playback" | "auto") { const s = (navigator as { audioSession?: { type: string } }).audioSession; if (s) s.type = type; }

/** Has to run during a tap. Also brings the sound back after a phone call or a locked screen. */
function wake() {
  if (!soundOn.value) return;
  session("playback"); audio ??= new AudioContext(); out ??= mixer(audio);
  if (audio.state === "running") soundWaits.value = false;
  else void audio.resume().then(() => { soundWaits.value = false; });
}
for (const tap of ["click", "touchend", "keydown"]) addEventListener(tap, wake, { capture: true, passive: true });

/** Turns the sound on or off. keep: remember it on this phone. */
export function setSound(on: boolean, keep = true) {
  soundOn.value = on;
  if (keep) try { localStorage.setItem(KEY, on ? "on" : "off"); } catch { /* it just won't be remembered */ }
  if (!on) { out?.disconnect(); out = undefined; return session("auto"); } // at once, also in the middle of a fanfare
  wake(); void audio?.resume().then(() => play("join"));
}
/** Back to this device's own choice, after the projector page, which always starts with sound. */
export const keptSound = () => { if (kept()) soundOn.value = true; else setSound(false, false); };

const last = new Map<Sound, number>(), GAP: Partial<Record<Sound, number>> = { pop: 0.06, gold: 1.4, leader: 2.5, notice: 0.5 };
export function play(name: Sound, level = 0) {
  if (!soundOn.value || !audio || !out || audio.state !== "running") return; // never saves sounds up for later
  const at = audio.currentTime + 0.005;
  if (at - (last.get(name) ?? -9) < (GAP[name] ?? 0)) return;
  last.set(name, at);
  (SOUNDS[name] as (k: Kit, level: number) => void)({ audio, out, at }, level);
}

/** The wind while the tag falls. It rises and dies down with the speed, from 0 to 1. */
export function wind() {
  if (!soundOn.value || !audio || !out || audio.state !== "running") return { blow: () => {}, stop: () => {} };
  const a = audio, s = noise(a), f = a.createBiquadFilter(), g = a.createGain();
  f.type = "bandpass"; f.Q.value = 1.6; f.frequency.value = 320; g.gain.value = 0;
  s.connect(f).connect(g).connect(out); s.start();
  return {
    blow: (speed: number) => { g.gain.setTargetAtTime(0.2 * speed ** 1.5, a.currentTime, 0.05); f.frequency.setTargetAtTime(320 + 780 * speed, a.currentTime, 0.08); },
    stop: () => { g.gain.setTargetAtTime(0, a.currentTime, 0.04); s.stop(a.currentTime + 0.3); },
  };
}
