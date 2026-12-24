import { beforeEach, expect, test, vi } from "vitest";

/** Just enough of a browser for sound.ts: it counts what is played and whether it still reaches the speaker. */
let kept: Record<string, string>, played: { reaches: () => boolean }[], phone: { type: string }, tap: () => void;
class Fake {
  to: Fake | null = null; gain = value(); frequency = value(); detune = value(); Q = value(); threshold = value(); ratio = value(); attack = value(); release = value();
  connect(to: Fake) { this.to = to; return to; }
  disconnect() { this.to = null; }
  start() { played.push({ reaches: () => { let at: Fake | null = this; while (at && at !== speaker) at = at.to; return !!at; } }); }
  stop() {}
  getChannelData() { return new Float32Array(1); }
}
const speaker = new Fake();
function value() { return { value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {}, setTargetAtTime() {} }; }
class FakeAudio {
  state = "suspended"; currentTime = 0; sampleRate = 1; destination = speaker;
  resume() { this.state = "running"; return Promise.resolve(); }
  createOscillator() { return new Fake(); } createGain() { return new Fake(); } createDynamicsCompressor() { return new Fake(); } createBiquadFilter() { return new Fake(); } createBufferSource() { return new Fake(); } createBuffer() { return new Fake(); }
}
const open = async () => { vi.resetModules(); return import("../src/sound.ts"); };
beforeEach(() => {
  kept = {}; played = []; phone = { type: "auto" };
  vi.stubGlobal("addEventListener", (what: string, f: () => void) => { if (what === "click") tap = f; }); vi.stubGlobal("AudioContext", FakeAudio); vi.stubGlobal("navigator", { audioSession: phone });
  vi.stubGlobal("localStorage", { getItem: (k: string) => kept[k] ?? null, setItem: (k: string, v: string) => { kept[k] = v; } });
});

test("a phone is silent until its player turns the sound on, and remembers that", async () => {
  const s = await open();
  s.play("question"); expect([s.soundOn.value, played.length]).toEqual([false, 0]);
  s.setSound(true); await vi.waitFor(() => expect(played.length).toBeGreaterThan(0));
  expect((await open()).soundOn.value).toBe(true);
});

test("an iPhone switched to silent is only overruled while the sound is on", async () => {
  const s = await open(); expect(phone.type).toBe("auto");
  s.setSound(true); expect(phone.type).toBe("playback");
  s.setSound(false); expect(phone.type).toBe("auto");
  kept["ekias:sound"] = "on"; await open(); tap(); expect(phone.type).toBe("playback"); // after a reload only the first tap wakes the sound
});

test("the projector's sound doesn't become this device's choice", async () => {
  const s = await open(); s.soundOn.value = true; s.setSound(true, false); // the projector page, and a click on it
  s.keptSound(); expect([s.soundOn.value, phone.type]).toEqual([false, "auto"]);
  s.setSound(true); s.setSound(false, false); s.keptSound(); expect(s.soundOn.value).toBe(true);
});

test("turning the sound off stops at once what is still playing, and it can be turned on again", async () => {
  const s = await open(); s.setSound(true); await vi.waitFor(() => expect(played.length).toBeGreaterThan(0));
  s.play("podium"); const before = [...played]; expect(before.every((x) => x.reaches())).toBe(true);
  s.setSound(false); expect(before.some((x) => x.reaches())).toBe(false);
  s.setSound(true); await vi.waitFor(() => expect(played.length).toBeGreaterThan(before.length)); expect(played.at(-1)!.reaches()).toBe(true); expect(before.some((x) => x.reaches())).toBe(false);
});

test("the climb after an answer has one step more than the places gained, and six at most", async () => {
  const s = await open(), out = new Fake() as unknown as AudioNode, audio = new FakeAudio() as unknown as BaseAudioContext;
  const steps = (places: number) => { played = []; s.SOUNDS.up({ audio, out, at: 0 }, places); return played.length / 2; }; // a note is two tones
  expect([1, 2, 5, 40].map(steps)).toEqual([2, 3, 6, 6]);
});
