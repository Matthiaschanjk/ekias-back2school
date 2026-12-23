/** Everyone's results as a CSV file, for Excel or Google Sheets. */
import type { ResultLine } from "../../../shared/protocol.ts";

/** A cell that starts with one of these would run as a formula, and players choose their own names. */
const cell = (v: string | number) => {
  const s = typeof v === "string" && /^[=+\-@\t\r]/.test(v) ? "'" + v : String(v);
  return /[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
};

export function resultsFile(lines: ResultLine[]): string {
  const rounds = Math.max(0, ...lines.map((l) => l.rounds.length)), longest = Array.from({ length: rounds }, (_, r) => Math.max(0, ...lines.map((l) => l.rounds[r]?.length ?? 0)));
  const head = ["Rank", "Name", "Buddy", "Total points", "Answering time (seconds)", ...longest.flatMap((n, r) => [`Round ${r + 1}`, ...Array.from({ length: n }, (_, q) => `R${r + 1} Q${q + 1}`)])];
  const body = lines.map((l, i) => [i + 1, l.name, l.buddy, l.total, (l.ms / 1000).toFixed(1), ...longest.flatMap((n, r) => {
    const got = l.rounds[r];
    return [got ? got.reduce((s, g) => s + g.pts, 0) : "", ...Array.from({ length: n }, (_, q) => (got?.[q] ? `${got[q].typed || "no answer"} (${got[q].pts})` : ""))];
  })]);
  return [head, ...body].map((row) => row.map(cell).join(",") + "\r\n").join("");
}
