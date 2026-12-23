/**
 * The question bank as a CSV file: read, write, check and compare.
 * Used by the import command on this computer and by the host page. Holds no answers itself.
 */
import type { Question } from "../server/src/game-rules.ts";

export const POINTS = [10, 15, 30, 60, 85, 100] as const;
export type BankQuestion = Question & { on: boolean };
export type Problem = { row: number; id?: string; stop: boolean; text: string };

const COLUMNS = ["id", "category", "question", "ignore_words", ...POINTS.map(String)];
const BOM = "\uFEFF";

/** Rows of cells, with the line each row has in a spreadsheet (the header is row 1). */
export function parseCsv(text: string): { row: number; cells: string[] }[] {
  const s = text.replace(/^\uFEFF/, "");
  const out: { row: number; cells: string[] }[] = [];
  let cells: string[] = [], cell = "", quoted = false, row = 1;
  const endRow = () => {
    cells.push(cell);
    if (cells.some((c) => c.trim())) out.push({ row, cells });
    cells = []; cell = ""; row++;
  };
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (s[i + 1] === '"') { cell += '"'; i++; }
      else quoted = false;
    } else if (c === '"' && !cell) quoted = true;
    else if (c === ",") { cells.push(cell); cell = ""; }
    else if (c === "\n") endRow();
    else if (c !== "\r") cell += c;
  }
  if (cell || cells.length) endRow();
  return out;
}

const tidy = (s: string) => s.replace(/\s+/g, " ").trim();

/** "Doormat | welcome mat; Gutter" becomes [["Doormat", "welcome mat"], ["Gutter"]]. The editor's one-per-line text works too. */
export function parseAnswers(text: string): string[][] {
  return text.split(/[;\n]/).map((a) => a.split("|").map(tidy).filter(Boolean)).filter((a) => a.length);
}
export const formatAnswers = (answers: string[][] = [], between = "; ") => answers.map((a) => a.join(" | ")).join(between);
export const parseIgnore = (text: string) => text.split(/[;\n]/).map(tidy).filter(Boolean);

export function writeBank(questions: Question[]): string {
  const quote = (s: string) => (/[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s);
  const rows = questions.map((q) => [q.id, q.category, q.text, q.ignore.join("; "), ...POINTS.map((p) => formatAnswers(q.tiers[p]))]);
  return BOM + [COLUMNS, ...rows].map((r) => r.map(quote).join(",") + "\r\n").join("");
}

/** A new id in the style of the others: the category's letters and the next free number, such as PC16. */
export function newId(category: string, taken: Iterable<string>, sameCategory: string[]): string {
  const ids = new Set(taken);
  const letters = (id: string) => /^([A-Za-z]+)\d+$/.exec(id)?.[1].toUpperCase();
  let prefix = sameCategory.map(letters).find(Boolean);
  if (!prefix) {
    const words = category.toUpperCase().replace(/[^A-Z0-9 ]/g, "").split(" ").filter(Boolean);
    const base = (words.length > 1 ? words[0][0] + words[1][0] : (words[0] ?? "Q").slice(0, 2)).replace(/\d/g, "") || "Q";
    const used = new Set([...ids].map(letters));
    prefix = base;
    for (let i = 0; used.has(prefix); i++) prefix = base + String.fromCharCode(65 + (i % 26)).repeat(1 + Math.floor(i / 26));
  }
  const numbers = [...ids].filter((id) => letters(id) === prefix).map((id) => Number(/\d+$/.exec(id)![0]));
  let n = Math.max(0, ...numbers) + 1;
  while (ids.has(prefix + String(n).padStart(2, "0"))) n++;
  return prefix + String(n).padStart(2, "0");
}

/** Read a bank file. A problem with stop: true means the file can't be imported until it is fixed. */
export function readBank(text: string, existing: Question[] = []): { questions: Question[]; rows: Map<string, number>; problems: Problem[] } {
  const problems: Problem[] = [], questions: Question[] = [], rows = new Map<string, number>();
  const [head, ...body] = parseCsv(text);
  if (text.includes("\uFFFD")) problems.push({ row: 1, stop: true, text: "Some letters can't be read. Save the file as \"CSV UTF-8\" and try again." });
  if (!head) return { questions, rows, problems: [...problems, { row: 1, stop: true, text: "The file is empty." }] };
  const names = head.cells.map((c) => c.trim().toLowerCase());
  const missing = COLUMNS.filter((c) => c !== "ignore_words" && !names.includes(c));
  if (missing.length) {
    const hint = names.length === 1 && head.cells[0].includes(";") ? " The columns seem to be separated by semicolons; they need commas." : "";
    return { questions, rows, problems: [...problems, { row: 1, stop: true, text: `Missing column${missing.length > 1 ? "s" : ""}: ${missing.join(", ")}.${hint}` }] };
  }
  const at = (cells: string[], column: string) => cells[names.indexOf(column)] ?? "";
  const fileIds = body.map((r) => tidy(at(r.cells, "id"))).filter(Boolean);
  const taken = new Set([...existing.map((q) => q.id), ...fileIds]);
  const texts = new Map<string, number>();

  for (const { row, cells } of body) {
    const say = (stop: boolean, message: string, id?: string) => problems.push({ row, id, stop, text: message });
    const category = tidy(at(cells, "category")), question = tidy(at(cells, "question"));
    let id = tidy(at(cells, "id"));
    if (!question) { say(true, "The question is blank.", id); continue; }
    if (!category) { say(true, "The category is blank.", id); continue; }
    if (cells.length > names.length && cells.slice(names.length).some((c) => c.trim())) say(true, "This row has more cells than the header. Is a comma missing its quotes?", id);
    if (rows.has(id)) { say(true, `The id ${id} is already used in row ${rows.get(id)}.`, id); continue; }
    if (!id) {
      const same = [...existing, ...questions].filter((q) => q.category === category).map((q) => q.id);
      id = newId(category, taken, same);
      taken.add(id);
    }
    const tiers = Object.fromEntries(POINTS.map((p) => [String(p), parseAnswers(at(cells, String(p)))]));
    const count = Object.values(tiers).flat().length;
    if (!count) { say(true, "There are no answers.", id); continue; }
    if (count < 10) say(false, `Only ${count} answer${count > 1 ? "s" : ""}. The game works best with a long list.`, id);
    const same = texts.get(question.toLowerCase());
    if (same) say(false, `The same question is in row ${same}.`, id);
    texts.set(question.toLowerCase(), row);
    rows.set(id, row);
    questions.push({ id, category, text: question, ignore: parseIgnore(at(cells, "ignore_words")), tiers });
  }
  return { questions, rows, problems };
}

const same = (a: Question, b: Question) =>
  a.category === b.category && a.text === b.text && a.ignore.join(";") === b.ignore.join(";")
  && POINTS.every((p) => formatAnswers(a.tiers[p]) === formatAnswers(b.tiers[p]));

/** What an import would do to the bank. */
export function compareBanks(before: Question[], after: Question[]) {
  const old = new Map(before.map((q) => [q.id, q])), now = new Set(after.map((q) => q.id));
  return {
    added: after.filter((q) => !old.has(q.id)),
    changed: after.filter((q) => old.has(q.id) && !same(old.get(q.id)!, q)),
    removed: before.filter((q) => !now.has(q.id)),
  };
}

type Rules = Pick<typeof import("../server/src/game-rules.ts"), "buildIndex" | "check">;

/** Every name has to come back as its own answer with its own points. Lists the ones that another answer takes. */
export function clashes(q: Question, { buildIndex, check }: Rules): string[] {
  const index = buildIndex(q), out: string[] = [];
  for (const points of POINTS) for (const all of q.tiers[points] ?? []) for (const name of all) {
    const r = check(name, index);
    if (r.result !== "accepted") out.push(`"${name}" (${points}) isn't recognised.`);
    else if (r.answer !== all[0] || r.points !== points) out.push(`"${name}" (${points}) counts as "${r.answer}" (${r.points}).`);
  }
  return out;
}

/** A question as the host page sent it, tidied up; or a sentence saying what is wrong with it. */
export function cleanQuestion(input: unknown): BankQuestion | string {
  const q = (input ?? {}) as Partial<Record<keyof BankQuestion, unknown>>;
  const text = (v: unknown, max: number) => (typeof v === "string" ? tidy(v.replace(/[;|]/g, " ")).slice(0, max) : "");
  const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
  const id = text(q.id, 20), category = text(q.category, 40), question = typeof q.text === "string" ? tidy(q.text).slice(0, 160) : "";
  if (!id) return "A question has no id.";
  if (!question) return `${id}: the question is blank.`;
  if (!category) return `${id}: the category is blank.`;
  const given = (q.tiers ?? {}) as Record<string, unknown>;
  const tiers = Object.fromEntries(POINTS.map((p) => [String(p), list(given[p]).map((all) => list(all).map((name) => text(name, 80)).filter(Boolean)).filter((all) => all.length)]));
  if (!Object.values(tiers).flat().length) return `${id}: there are no answers.`;
  return { id, category, text: question, ignore: list(q.ignore).map((w) => text(w, 40)).filter(Boolean), tiers, on: q.on !== false };
}
