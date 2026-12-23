/** Title, timer, length of a round, colours, and the names and lines of the tiers. */
import { useState } from "preact/hooks";
import { DEFAULTS, LIMITS, TIERS, type ColorName, type Settings } from "../../../shared/settings.ts";
import { Art } from "../art.tsx";
import type { Desk } from "./desk.ts";
import { Sure } from "./parts.tsx";

const WHERE: Record<ColorName, string> = { blue: "Bag lining", yellow: "Buttons and big numbers", navy: "Outlines and text", deep: "Panels", peach: "Room above the bag", cyan: "Bell curve", cream: "Cards and tags" };

export function SettingsForm({ desk }: { desk: Desk }) {
  const [s, set] = useState<Settings>(() => structuredClone(desk.desk.value!.settings)), saved = JSON.stringify(s) === JSON.stringify(desk.desk.value!.settings);
  const tier = (p: number, change: Partial<Settings["tiers"][string]>) => set({ ...s, tiers: { ...s.tiers, [p]: { ...s.tiers[p], ...change } } });
  const send = async (next: Settings) => { if (await desk.do({ do: "settings", settings: next }, "Saved. It applies from the next round.")) set(next); };
  return (
    <main class="settings"><form onSubmit={(e) => { e.preventDefault(); void send(s); }}>
      <section class="card fields">
        <label class="wide">Game title<input value={s.title} maxLength={LIMITS.title} onInput={(e) => set({ ...s, title: e.currentTarget.value })} /></label>
        <label>Seconds per question<input type="number" min={LIMITS.seconds[0]} max={LIMITS.seconds[1]} value={s.seconds} onInput={(e) => set({ ...s, seconds: Number(e.currentTarget.value) })} /></label>
        <label>Questions per round<input type="number" min={LIMITS.perRound[0]} max={LIMITS.perRound[1]} value={s.perRound} onInput={(e) => set({ ...s, perRound: Number(e.currentTarget.value) })} /></label>
      </section>
      <section class="card"><h2>Tiers</h2><div class="tiertable">{TIERS.toReversed().map((p) => (
        <div key={p}><Art id={"t" + p} size={34} /><b>{p}</b>
          <input type="color" value={s.tiers[p].color} aria-label={`Colour for ${p}`} onInput={(e) => tier(p, { color: e.currentTarget.value.toUpperCase() })} />
          <input value={s.tiers[p].name} maxLength={LIMITS.tierName} aria-label={`Name for ${p}`} onInput={(e) => tier(p, { name: e.currentTarget.value })} />
          <input value={s.tiers[p].line} maxLength={LIMITS.tierLine} aria-label={`Line for ${p}`} onInput={(e) => tier(p, { line: e.currentTarget.value })} /></div>))}</div>
      </section>
      <section class="card"><h2>Colours</h2><div class="swatches">{(Object.keys(WHERE) as ColorName[]).map((c) => <label key={c}><input type="color" value={s.colors[c]} onInput={(e) => set({ ...s, colors: { ...s.colors, [c]: e.currentTarget.value.toUpperCase() } })} />{WHERE[c]}</label>)}</div></section>
      <div class="row savebar"><button class="btn main" disabled={saved}>{saved ? "Saved" : "Save"}</button><Sure ask="Go back to the originals?" onYes={() => void send(structuredClone(DEFAULTS))}>Restore the original settings</Sure><p class="hint">Changes apply from the next round.</p></div>
    </form></main>
  );
}
