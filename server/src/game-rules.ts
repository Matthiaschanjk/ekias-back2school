/**
 * Answer checking and question drawing for "EKIAS in EKEA: Back 2 School".
 * Tested against every answer in question-bank.csv. Runs on the server only. Needs TypeScript lib ES2024 (Map.groupBy).
 *
 * buildIndex(question)            prepare one question when it is drawn
 * check(typed, index)             "accepted", "did-you-mean" or "not-on-list"
 * drawRound(bank, used, 7, pins)  the questions for the next round
 */
export type Question = { id: string; category: string; text: string; ignore: string[]; tiers: Record<string, string[][]> };

const SPECIAL: Record<string, string> = { ø: "o", đ: "d", ł: "l", ß: "ss", æ: "ae", œ: "oe", ı: "i", þ: "th", ð: "d" };
const words = (s: string) =>
  s.trim().toLowerCase().replace(/[øđłßæœıþð]/g, (c) => SPECIAL[c]).normalize("NFKD").replace(/\p{M}/gu, "")
    .replace(/&/g, " and ").replace(/['’ʻʼ‘`.]/g, "").replace(/[^a-z0-9+#]+/g, " ").split(" ").filter(Boolean);
/** Same result for singular and plural: cookie/cookies, berry/berries, knife/knives, tomato/tomatoes, box/boxes. */
function singular(w: string) {
  if (w.length <= 2) return w;
  if (/(ss|sh|ch|x|z)es$/.test(w)) return w.slice(0, -2);
  if (/s$/.test(w) && !/(ss|us|is)$/.test(w)) w = w.slice(0, -1);
  return w.length <= 3 ? w : w.replace(/ie$/, "y").replace(/oe$/, "o").replace(/[vf]e$/, "f");
}
const hasLead = (w: string[]) => w.length > 1 && ["a", "an", "the", "my", "some"].includes(w[0]);
/** These two separate answers in the CSV, so they can't be typed into it as symbols. */
const SEPARATORS: Record<string, string> = { ";": "semicolon", "|": "vertical bar" };

/** Strictest first: as typed, plurals removed, ignore words removed, both removed, then the same words in any order. */
function spellings(w: string[], ignore: Set<string>) {
  const kept = w.filter((x) => !ignore.has(singular(x)));
  const d = kept.length ? kept : w;
  return [w.join(""), w.map(singular).join(""), d.join(""), d.map(singular).join(""), d.map(singular).sort().join("")];
}

type Hit = { answer: string; points: number; name: string };

/** Build once per question in play. A stricter spelling always beats a looser one. */
export function buildIndex(q: Question) {
  const ignore = new Set([...q.ignore, "and"].map(singular));
  const names = [10, 15, 30, 60, 85, 100].flatMap((points) =>
    (q.tiers[points] ?? []).flatMap((all) => all.map((name) => ({ answer: all[0], points, name, w: words(name) }))));
  const index = new Map<string, Hit>();
  for (const cut of [0, 1]) // second pass: "The Resistance" can also be typed as "resistance"
    for (let level = 0; level < 5; level++)
      for (const { w, ...hit } of names) {
        if (cut && !hasLead(w)) continue;
        const key = w.length ? spellings(w.slice(cut), ignore)[level] : hit.name.trim(); // symbols such as "?" stay as they are
        if (!index.has(key)) index.set(key, hit);
      }
  const starts = new Map<string, Hit | null>(); // first words of a name; null when several answers start that way
  for (const { w, ...hit } of names) {
    const x = (hasLead(w) ? w.slice(1) : w).map(singular);
    for (let n = 1; n < x.length; n++) {
      const key = x.slice(0, n).join("");
      const old = starts.get(key);
      starts.set(key, old === undefined || old?.answer === hit.answer ? old ?? hit : null);
    }
  }
  return { index, ignore, starts };
}

export function check(typed: string, { index, ignore, starts }: ReturnType<typeof buildIndex>) {
  typed = SEPARATORS[typed.trim()] ?? typed;
  const w = words(typed);
  const find = (x: string[]) =>
    [...spellings(x, ignore), ...(hasLead(x) ? spellings(x.slice(1), ignore) : [])].map((k) => index.get(k)).find(Boolean);
  const hit = w.length ? find(w) : index.get(typed.trim());
  if (hit) return { result: "accepted" as const, answer: hit.answer, points: hit.points };
  const key = w.map(singular).join("");
  const guess = nearMiss(key, index) ?? part(w, find) ?? (key.length > 3 ? starts.get(key) : null);
  return guess ? { result: "did-you-mean" as const, text: guess.name } : { result: "not-on-list" as const };
}

/** One letter off for 4 to 7 letters, up to two for longer words. */
function nearMiss(key: string, index: Map<string, Hit>) {
  let best: Hit | undefined;
  let limit = key.length > 7 ? 2 : key.length > 3 ? 1 : 0;
  if (limit) for (const [k, hit] of index) {
    const d = distance(key, k, limit);
    if (d <= limit) { best = hit; limit = d - 1; }
    if (limit < 1) break;
  }
  return best;
}

/** "dirty socks" gives "socks": the longest run of typed words that is an answer by itself. */
function part(w: string[], find: (x: string[]) => Hit | undefined) {
  for (let n = w.length - 1; n > 0; n--)
    for (let i = w.length - n; i >= 0; i--) {
      const x = w.slice(i, i + n);
      const hit = x.join("").length > 2 ? find(x) : undefined;
      if (hit) return hit;
    }
}

function distance(a: string, b: string, max: number) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    if (Math.min(...row) > max) return max + 1;
    prev = row;
  }
  return prev[b.length];
}

const pick = <T,>(a: T[]) => a[Math.floor((crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32) * a.length)];

/**
 * used: every question id played so far, oldest first. pinned: ids the host wants in this round.
 * Nothing repeats until every question has been used. After that, the ones played longest ago come back first.
 */
export function drawRound(bank: Question[], used: string[], size = 7, pinned: string[] = []) {
  const lastUsed = new Map(used.map((id, i) => [id, i]));
  const picks = bank.filter((q) => pinned.includes(q.id)).slice(0, size);
  while (picks.length < Math.min(size, bank.length)) {
    const left = bank.filter((q) => !picks.includes(q));
    const fresh = left.filter((q) => !lastUsed.has(q.id));
    const pool = Map.groupBy(fresh.length ? fresh : left, (q) => q.category);
    // Next comes the category with the fewest questions in this round, then the one with the most left.
    const rank = (c: string) => picks.filter((p) => p.category === c).length * 10_000 - pool.get(c)!.length;
    const best = Math.min(...[...pool.keys()].map(rank));
    const group = pool.get(pick([...pool.keys()].filter((c) => rank(c) === best)))!;
    picks.push(pick(fresh.length ? group : group.sort((a, b) => lastUsed.get(a.id)! - lastUsed.get(b.id)!).slice(0, 5)));
  }
  for (let i = picks.length - 1; i > 0; i--) { const j = pick([...Array(i + 1).keys()]); [picks[i], picks[j]] = [picks[j], picks[i]]; }
  return picks;
}
