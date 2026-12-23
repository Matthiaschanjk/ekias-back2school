/**
 * npm run import            question-bank.csv  ->  server/questions.json
 * npm run import -- other.csv
 * The result seeds a room the first time it opens. Neither file is ever committed.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { buildIndex, check } from "../src/game-rules.ts";
import { clashes, readBank } from "../../shared/bank-csv.ts";

const from = process.argv[2] ?? "question-bank.csv", to = "server/questions.json";
const { questions, rows, problems } = readBank(readFileSync(from, "utf8"));
for (const q of questions) for (const text of clashes(q, { buildIndex, check })) problems.push({ row: rows.get(q.id)!, id: q.id, stop: false, text });

for (const p of problems) console.log(`${p.stop ? "STOP" : "note"}  row ${p.row}${p.id ? ` (${p.id})` : ""}: ${p.text}`);
if (problems.some((p) => p.stop)) {
  console.error(`\nNothing was written. Fix the rows marked STOP in ${from} and run this again.`);
  process.exit(1);
}
writeFileSync(to, "[\n" + questions.map((q) => JSON.stringify(q)).join(",\n") + "\n]\n");
const answers = questions.flatMap((q) => Object.values(q.tiers).flat());
const categories = Map.groupBy(questions, (q) => q.category);
console.log(`${to}: ${questions.length} questions, ${answers.length.toLocaleString("en")} answers, ${answers.flat().length.toLocaleString("en")} names and spellings.`);
for (const [name, list] of categories) console.log(`  ${name}: ${list.length}`);
