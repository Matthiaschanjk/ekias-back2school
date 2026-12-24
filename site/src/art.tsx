/** The characters and icons, redrawn as simple shapes from the hall's own logo. Each is drawn once and reused, so 150 rows stay light. */
import type { JSX } from "preact";

const INK = "#092541", FUR = "#A65E26", DARK_FUR = "#7C4217", MUZZLE = "#CC8B4E", SHARK = "#1D6CB8", BELLY = "#FFF0DC", YELLOW = "#FFDB00", PAPER = "#FFF8E7";
const line = { stroke: INK, "stroke-width": 5, "stroke-linejoin": "round", "stroke-linecap": "round" } as const;
const thin = { ...line, "stroke-width": 3.5, fill: "none" } as const;

const Eye = ({ x, y, r = 4.4 }: { x: number; y: number; r?: number }) => (
  <><ellipse cx={x} cy={y} rx={r} ry={r * 1.25} fill={INK} /><circle cx={x + r * 0.3} cy={y - r * 0.5} r={r * 0.36} fill="#fff" /></>
);
const BearHead = () => (
  <>
    <circle cx="21" cy="30" r="14" fill={FUR} {...line} /><circle cx="79" cy="30" r="14" fill={FUR} {...line} />
    <circle cx="22" cy="31" r="6.5" fill={DARK_FUR} /><circle cx="78" cy="31" r="6.5" fill={DARK_FUR} />
    <ellipse cx="50" cy="56" rx="38" ry="34" fill={FUR} {...line} />
    <ellipse cx="50" cy="69" rx="19" ry="14.5" fill={MUZZLE} />
    <Eye x={32} y={53} /><Eye x={68} y={53} />
    <ellipse cx="50" cy="61.5" rx="7.5" ry="5.2" fill={INK} /><ellipse cx="48" cy="59.8" rx="2.6" ry="1.3" fill="#fff" opacity=".65" />
    <path d="M50 66v5M41 71q4.5 6 9 0q4.5 6 9 0" {...thin} />
  </>
);
/** Swims to the right. The tail is a group of its own, so it can wag. */
export const SharkBody = () => (
  <>
    <g class="tail"><path d="M20 58Q8 52 3 36Q16 38 26 50Q30 56 27 62Q18 76 5 80Q8 66 20 58Z" fill={SHARK} {...line} /></g>
    <path d="M46 32Q43 13 55 9Q66 16 72 31Z" fill={SHARK} {...line} />
    <path d="M18 57C27 36 52 26 78 29C102 32 115 45 112 60C108 77 84 84 60 82C40 80 25 72 18 57Z" fill={SHARK} />
    <path d="M112 52C99 49 90 60 77 70C70 76 62 80 54 81.500C84 86 109 78 112 60Z" fill={BELLY} />
    <path d="M18 57C27 36 52 26 78 29C102 32 115 45 112 60C108 77 84 84 60 82C40 80 25 72 18 57Z" fill="none" {...line} />
    <path d="M58 72Q42 76 37 92Q60 95 71 77Z" fill={SHARK} {...line} />
    <path d="M58 48q-4 6 0 13M66 48q-4 6 0 13" {...thin} />
    <Eye x={82} y={51} r={4.6} /><path d="M91 64q8 5 16-3" {...thin} />
  </>
);
const Bun = () => (
  <>
    <ellipse cx="50" cy="80" rx="45" ry="14" fill={PAPER} {...line} />
    <path d="M17 78Q14 70 24 70Q50 62 76 70Q87 70 84 78Q78 88 66 85Q58 91 48 86Q36 91 30 85Q19 87 17 78Z" fill="#6B3410" />
    <path d="M58 32L64 5" {...line} stroke-width="8" /><path d="M58 32L64 5" stroke="#E8B877" stroke-width="3" />
    <path d="M65 6L93 13L89 32L61 26Z" fill={YELLOW} {...line} />
    <circle cx="50" cy="55" r="29" fill={FUR} {...line} />
    <path d="M33 38l4 2M48 33l4 1M66 46l3 3M30 62l3 3M61 71l4-1M44 76l3 1" stroke={DARK_FUR} stroke-width="3" stroke-linecap="round" />
    <Eye x={41} y={54} r={4} /><Eye x={61} y={54} r={4} /><path d="M45 64q6 6 12 0" {...thin} />
    <g fill="#4FA83D" stroke={INK} stroke-width="3"><circle cx="21" cy="76" r="5.5" /><circle cx="31" cy="83" r="5.5" /><circle cx="78" cy="78" r="5.5" /></g>
  </>
);
const Lamp = () => (
  <>
    <path d="M52 42L86 78Q70 90 44 72Z" fill="#FFF3B0" opacity=".9" />
    <path d="M28 84V46L55 25" {...line} stroke-width="12" fill="none" /><path d="M28 84V46L55 25" fill="none" stroke="#1B4F85" stroke-width="5" stroke-linejoin="round" />
    <circle cx="28" cy="46" r="7" fill="#1B4F85" {...line} stroke-width="4" />
    <ellipse cx="29" cy="86" rx="23" ry="9" fill="#1B4F85" {...line} />
    <circle cx="69" cy="47" r="10" fill={YELLOW} {...line} stroke-width="4" />
    <path d="M55 13Q66 7 72 18Q90 23 91 42Q74 40 53 62Q45 43 54 30Q48 20 55 13Z" fill="#1B4F85" {...line} />
    <path d="M64 27Q75 28 81 34" stroke="#5E93C7" stroke-width="4" stroke-linecap="round" fill="none" />
  </>
);
const sheet = (x: number, y: number) => `M${x} ${y}h38l14 14v52h-52z`;

const DRAWINGS: Record<string, [box: string, drawing: () => JSX.Element]> = {
  bear: ["0 0 100 100", BearHead],
  shark: ["-1 -4 118 104", SharkBody],
  meatball: ["0 0 100 100", Bun],
  lamp: ["0 0 100 100", Lamp],
  // Tier icons, by points.
  t10: ["0 0 100 100", () => (
    <g transform="rotate(-40 50 50)">
      <path d="M22 34h12v32h-12q-9 0-9-9v-14q0-9 9-9z" fill="#FF8E9E" {...line} />
      <path d="M34 34h9v32h-9z" fill="#C5D3E0" {...line} /><path d="M43 34h22v32h-22z" fill={YELLOW} {...line} />
      <path d="M43 45h22M43 56h22" stroke={INK} stroke-width="2.5" opacity=".45" />
      <path d="M65 34L90 50L65 66Z" fill="#F3CFA0" {...line} /><path d="M81 44.500L90 50L81 55.500Z" fill={INK} />
    </g>)],
  t15: ["0 0 100 100", () => (
    <>
      <path d={sheet(35, 13)} fill="#FF9F45" {...line} transform="rotate(7 60 50)" /><path d={sheet(15, 19)} fill="#fff" {...line} />
      <path d="M53 19v14h14" fill="#FFD9B3" {...line} />
      <path d="M25 42h22M25 53h32M25 64h26M25 75h32" stroke="#8697AA" stroke-width="5" stroke-linecap="round" />
      <path d="M59 40v30" stroke="#092541" stroke-width="6" opacity=".14" />
    </>)],
  t30: ["0 0 100 100", () => (
    <>
      <path d="M24 12h52q8 0 8 8v60q0 8-8 8h-52z" fill="#03C0FE" {...line} /><path d="M24 12h12v76h-12z" fill="#0087C9" {...line} />
      <path d="M46 28h28v18h-28z" fill={PAPER} {...line} stroke-width="4" /><path d="M52 37h16" stroke={INK} stroke-width="3" stroke-linecap="round" />
      <path d="M15 24h16M15 41h16M15 59h16M15 76h16" {...line} />
    </>)],
  t60: ["0 0 100 100", () => (
    <>
      <path d="M34 58L22 92L38 85L47 96L54 64ZM66 58L78 92L62 85L53 96L46 64Z" fill="#23A86F" {...line} />
      <path d="M50 6L59 13L71 11L76 22L87 27L85 39L92 49L85 58L87 70" fill="none" />
      <path d="M50 5l9 7 11-2 5 10 11 5-1 12 6 10-6 10 1 11-11 5-5 10-11-2-9 7-9-7-11 2-5-10-11-5 1-11-6-10 6-10-1-12 11-5 5-10 11 2z" fill="#3DDC97" {...line} transform="translate(0 -2) scale(1 .92)" />
      <circle cx="50" cy="42" r="21" fill={PAPER} {...line} stroke-width="4" />
      <path d="M50 28l4.300 9 9.700 1.200-7.200 6.700 1.900 9.700-8.700-4.800-8.700 4.800 1.900-9.700-7.200-6.700 9.700-1.200z" fill={YELLOW} {...line} stroke-width="3" />
    </>)],
  t85: ["0 0 100 100", () => (
    <>
      <path d="M20 24h54q-6 8-6 18v24q0 8 6 12h-54q-7-5-7-12t7-10v-22q-6-2-6-5t6-5z" fill={PAPER} {...line} transform="translate(4 0)" />
      <path d="M78 24q8 0 8 9t-8 9h-6v-9q0-9 6-9zM24 56q-9 1-9 11t9 11h54q8 0 8-9h-50q0-13-12-13z" fill="#EAD9B8" {...line} />
      <path d="M36 36h26M36 47h20" stroke="#8697AA" stroke-width="5" stroke-linecap="round" />
      <path d="M58 60l-6 26 9-5 6 9 5-28z" fill="#8F6BD6" {...line} /><circle cx="63" cy="58" r="10.500" fill="#C9A6FF" {...line} />
    </>)],
  t100: ["-3 -5 106 106", () => (
    <>
      <g transform="translate(9 20) scale(.82)"><BearHead /></g>
      <path d="M24 25v15q26 12 52 0v-15z" fill="#0058A3" {...line} />
      <path d="M50 2L96 20L50 38L4 20Z" fill="#0058A3" {...line} />
      <path d="M50 20L86 27v17" {...thin} stroke={YELLOW} stroke-width="4.5" /><path d="M81 43h10l2 14h-14z" fill={YELLOW} {...line} stroke-width="3.5" />
    </>)],
  t0: ["0 0 100 100", () => (
    <>
      <path d="M20 10h42l18 18v62h-60z" fill="#fff" {...line} /><path d="M62 10v18h18" fill="#D5DEE7" {...line} />
      <path d="M31 27h18" stroke="#8697AA" stroke-width="5" stroke-linecap="round" />
      <path d="M31 46h38M31 60h38M31 74h38" stroke="#8697AA" stroke-width="4" stroke-linecap="round" stroke-dasharray="1 9" />
    </>)],
  padlock: ["0 0 100 100", () => (
    <>
      <path d="M29 50V33a21 21 0 0 1 42 0v17" fill="none" {...line} stroke-width="19" /><path d="M29 50V33a21 21 0 0 1 42 0v17" fill="none" stroke="#C5D3E0" stroke-width="9" />
      <rect x="14" y="44" width="72" height="50" rx="11" fill={YELLOW} {...line} /><path d="M23 56v26" stroke="#fff" stroke-width="5" stroke-linecap="round" opacity=".7" />
      <path d="M50 60a7.500 7.500 0 0 1 4 13.800l2.500 9.200h-13l2.500-9.200a7.500 7.500 0 0 1 4-13.800z" fill={INK} />
    </>)],
  sparkle: ["0 0 100 100", () => <path d="M50 4Q54 46 96 50Q54 54 50 96Q46 54 4 50Q46 46 50 4Z" fill="currentColor" />],
};

/** Put this on the page once. */
export const Drawings = () => (
  <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden="true">
    {Object.entries(DRAWINGS).map(([id, [viewBox, Drawing]]) => <symbol key={id} id={"art-" + id} viewBox={viewBox}><Drawing /></symbol>)}
  </svg>
);
export const Art = ({ id, size, class: name = "", label }: { id: string; size?: number | string; class?: string; label?: string }) => (
  <svg class={`art ${name}`} width={size} height={size} role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : "true"}><use href={"#art-" + id} /></svg>
);
