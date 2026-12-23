/** Everything the host can restyle or reword. The defaults come from the brief. */

export const TIERS = [0, 10, 15, 30, 60, 85, 100] as const;
export type TierText = { name: string; line: string; color: string };
export type ColorName = "blue" | "yellow" | "navy" | "deep" | "peach" | "cyan" | "cream";
export type Settings = {
  title: string;
  seconds: number;
  perRound: number;
  colors: Record<ColorName, string>;
  tiers: Record<string, TierText>;
};

export const DEFAULTS: Settings = {
  title: "EKIAS in EKEA: Back 2 School",
  seconds: 25,
  perRound: 7,
  colors: { blue: "#0058A3", yellow: "#FFDB00", navy: "#092541", deep: "#023467", peach: "#FFDD96", cyan: "#03C0FE", cream: "#FFF8E7" },
  tiers: {
    10: { name: "Freshie", color: "#A9BDD0", line: "The first thing everyone thought of." },
    15: { name: "Copied Homework", color: "#FF9F45", line: "Felt clever. So did half the block." },
    30: { name: "Class Average", color: "#03C0FE", line: "Right in the middle of the curve." },
    60: { name: "Dean's Lister", color: "#3DDC97", line: "Now that's revision." },
    85: { name: "First Class", color: "#C9A6FF", line: "Did you swallow the textbook?" },
    100: { name: "Bell Curve God", color: "#FFDB00", line: "You ruined the curve for everyone." },
    0: { name: "Blank Script", color: "#8697AA", line: "Time's up. Pens down." },
  },
};

export const LIMITS = { seconds: [5, 120], perRound: [1, 20], title: 60, tierName: 24, tierLine: 90 } as const;

/** Takes whatever the host page sent and returns valid settings, keeping the old value where the new one isn't usable. */
export function cleanSettings(input: unknown, old: Settings = DEFAULTS): Settings {
  const from = (input ?? {}) as Partial<Settings>;
  const text = (v: unknown, max: number, or: string) => (typeof v === "string" && v.trim() ? [...v.replace(/\s+/g, " ").trim()].slice(0, max).join("") : or);
  const whole = (v: unknown, [min, max]: readonly [number, number], or: number) => (Number.isFinite(Number(v)) && v !== "" && v !== null ? Math.min(max, Math.max(min, Math.round(Number(v)))) : or);
  const color = (v: unknown, or: string) => (typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v) ? v.toUpperCase() : or);
  return {
    title: text(from.title, LIMITS.title, old.title),
    seconds: whole(from.seconds ?? old.seconds, LIMITS.seconds, old.seconds),
    perRound: whole(from.perRound ?? old.perRound, LIMITS.perRound, old.perRound),
    colors: Object.fromEntries(Object.entries(old.colors).map(([k, v]) => [k, color(from.colors?.[k as ColorName], v)])) as Settings["colors"],
    tiers: Object.fromEntries(TIERS.map((p) => {
      const was = old.tiers[p], now = from.tiers?.[p];
      return [String(p), { name: text(now?.name, LIMITS.tierName, was.name), line: text(now?.line, LIMITS.tierLine, was.line), color: color(now?.color, was.color) }];
    })),
  };
}

/** The deepest a round can go, in points and in centimetres. */
export const bottom = (perRound: number) => perRound * 100;

const BANDS: [number, string][] = [[0, "Still at orientation"], [150, "Passed, barely"], [250, "Solid B plus"], [350, "Dean's List material"], [450, "Ruined the curve"]];
/** Score bands, scaled when a round isn't 7 questions long. Scores move in steps of 5, so the edges do too. */
export function bands(max: number) {
  const edge = (points: number) => Math.round((points * max) / 700 / 5) * 5;
  return BANDS.map(([from, name], i) => ({ name, from: edge(from), to: i + 1 < BANDS.length ? edge(BANDS[i + 1][0]) - 1 : max }));
}
