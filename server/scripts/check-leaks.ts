/**
 * npm run check:leaks   Looks for answers in everything git would publish, and in the built site.
 * Common answers such as "Pen" turn up in any text, so it looks for the 6,000 rare, long ones and for every question. One of them in a file means trouble.
 */
import { execSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import type { Question } from "../src/game-rules.ts";

const NEVER = /(^|\/)(question-bank.*|questions\.json|ekias-back2school-prompt\.md|\.dev\.vars.*|private\/.*)$/;
const bank: Question[] = JSON.parse(readFileSync("server/questions.json", "utf8"));
const rare = [...new Set(bank.flatMap((q) => [...q.tiers[85], ...q.tiers[100]].flat()).filter((n) => n.length >= 12).map((n) => n.toLowerCase()))];
const secrets = existsSync(".dev.vars") ? [...readFileSync(".dev.vars", "utf8").matchAll(/^\w+=(.+)$/gm)].map((m) => m[1].trim().toLowerCase()) : [];
const tracked = execSync("git ls-files --cached --others --exclude-standard").toString().trim().split("\n");
const built = existsSync("site/dist") ? (readdirSync("site/dist", { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => `${f.parentPath}/${f.name}`.replaceAll("\\", "/"))) : [];

const found: string[] = tracked.filter((f) => NEVER.test(f)).map((f) => `${f} must never be published`);
for (const file of [...tracked, ...built]) {
  if (file === "package-lock.json") continue;
  const text = readFileSync(file, "utf8").toLowerCase();
  for (const name of rare) if (text.includes(name)) found.push(`${file} contains the answer "${name}"`);
  for (const q of bank) if (text.includes(q.text.toLowerCase())) found.push(`${file} contains the question "${q.text}"`);
  if (secrets.some((s) => text.includes(s))) found.push(`${file} contains a PIN`);
}
console.log(`Looked for ${rare.length.toLocaleString("en")} rare answers, ${bank.length} questions and ${secrets.length} PINs in ${tracked.length} files for GitHub and ${built.length} files of the built site.`);
for (const f of found) console.log("FAIL  " + f);
if (!found.length) console.log("PASS  no questions, answers, PINs or private files");
process.exit(found.length ? 1 : 0);
