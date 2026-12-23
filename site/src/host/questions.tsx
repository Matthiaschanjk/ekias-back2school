/** The question bank: find, switch, pin, edit, add, delete, and move it in and out as a CSV file. */
import { useEffect, useRef, useState } from "preact/hooks";
import { buildIndex, check } from "../../../server/src/game-rules.ts";
import { clashes, cleanQuestion, compareBanks, formatAnswers, newId, parseAnswers, parseIgnore, POINTS, readBank, writeBank, type BankQuestion, type Problem } from "../../../shared/bank-csv.ts";
import type { BankLine } from "../../../shared/protocol.ts";
import { Art } from "../art.tsx";
import { plural } from "../bits.tsx";
import type { Desk } from "./desk.ts";
import { download, Sure, today, Window } from "./parts.tsx";

const breathe = () => new Promise((r) => setTimeout(r));

export function Questions({ desk }: { desk: Desk }) {
  const [lines, setLines] = useState<BankLine[] | null>(null), [find, setFind] = useState(""), [open, setOpen] = useState<BankQuestion | null>(null), [plan, setPlan] = useState<Plan | null>(null), [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null), d = desk.desk.value!, want = find.trim().toLowerCase();
  const load = async () => { const r = await desk.do<BankLine[]>({ do: "bank" }); if (r) setLines(r.data); };
  useEffect(() => { void load(); }, [d.unused, d.total]);
  const act = async (action: Parameters<Desk["do"]>[0]) => { await desk.do(action); await load(); };
  const edit = async (id: string) => { const r = await desk.do<BankQuestion | null>({ do: "question", id }); if (r?.data) setOpen(r.data); };
  const read = async (chosen: File) => {
    setBusy(true);
    const now = await desk.do<BankQuestion[]>({ do: "export" });
    if (now) setPlan(await makePlan(await chosen.text(), now.data));
    setBusy(false);
  };
  const shown = (lines ?? []).filter((q) => !want || `${q.id} ${q.category} ${q.text}`.toLowerCase().includes(want)), groups = [...Map.groupBy(shown, (q) => q.category)];
  return (
    <main class="bank">
      <div class="card tools">
        <input type="search" value={find} onInput={(e) => setFind(e.currentTarget.value)} placeholder={lines ? `Search ${lines.length} questions` : "Loading"} aria-label="Search the questions" />
        <button type="button" class="btn main" onClick={() => setOpen({ id: "", category: "", text: "", ignore: [], tiers: {}, on: true })}>Add a question</button>
        <button type="button" class="btn" onClick={async () => { const r = await desk.do<BankQuestion[]>({ do: "export" }); if (r) download(`ekias-questions-${today()}.csv`, writeBank(r.data)); }}>Download as CSV</button>
        <button type="button" class="btn" disabled={busy} onClick={() => file.current?.click()}>{busy ? "Checking the file…" : "Import a CSV"}</button>
        <input ref={file} type="file" accept=".csv,text/csv" hidden onChange={(e) => { const f = e.currentTarget.files?.[0]; e.currentTarget.value = ""; if (f) void read(f); }} />
        <p class="hint">Changes apply from the next round. Questions that are off are never drawn. A pinned question comes up in the next round.</p>
      </div>
      {groups.map(([category, list]) => (
        <details key={category} open class="card"><summary><h2>{category}</h2><span>{plural(list.length, "question")}, {list.filter((q) => q.on && !q.used).length} unused</span></summary>
          <ul>{list.map((q) => (
            <li key={q.id} class={q.on ? "" : "off"}>
              <span><b>{q.text}</b><small>{q.id}, {q.answers.toLocaleString("en")} answers, {q.used ? "used" : "unused"}</small></span>
              <label class="toggle"><input type="checkbox" checked={q.pinned} disabled={!q.on} onChange={(e) => void act({ do: "pin", id: q.id, on: e.currentTarget.checked })} />Pin</label>
              <label class="toggle"><input type="checkbox" checked={q.on} onChange={(e) => void act({ do: "switch", id: q.id, on: e.currentTarget.checked })} />On</label>
              <button type="button" class="btn small" onClick={() => void edit(q.id)}>Edit</button>
            </li>))}</ul>
        </details>))}
      {lines && !shown.length && <p class="card">No question matches "{find}".</p>}
      {open && <Editor desk={desk} question={open} lines={lines ?? []} close={() => { setOpen(null); void load(); }} />}
      {plan && <Preview desk={desk} plan={plan} close={() => { setPlan(null); void load(); }} />}
    </main>
  );
}

function Editor({ desk, question, lines, close }: { desk: Desk; question: BankQuestion; lines: BankLine[]; close: () => void }) {
  const isNew = !question.id;
  const [category, setCategory] = useState(question.category), [text, setText] = useState(question.text), [ignore, setIgnore] = useState(question.ignore.join("; "));
  const [tiers, setTiers] = useState<Record<string, string>>(() => Object.fromEntries(POINTS.map((p) => [String(p), formatAnswers(question.tiers[p], "\n")])));
  const [warnings, warn] = useState<string[]>([]), [error, setError] = useState(""), settings = desk.desk.value!.settings;
  const changed = () => { warn([]); setError(""); };
  const save = async () => {
    const id = question.id || newId(category.trim(), lines.map((q) => q.id), lines.filter((q) => q.category === category.trim()).map((q) => q.id));
    const q = cleanQuestion({ id, category, text, ignore: parseIgnore(ignore), tiers: Object.fromEntries(POINTS.map((p) => [String(p), parseAnswers(tiers[p])])), on: question.on });
    if (typeof q === "string") return setError(q);
    const found = clashes(q, { buildIndex, check });
    if (found.length && !warnings.length) return warn(found); // shown once; the second press saves
    if (await desk.do({ do: "save", question: q }, "Saved")) close();
  };
  return (
    <Window title={isNew ? "New question" : `Edit ${question.id}`} close={close} foot={<>
      {!isNew && <Sure ask="Delete it for good?" onYes={async () => { if (await desk.do({ do: "delete", id: question.id }, "Deleted")) close(); }}>Delete</Sure>}
      <span class="gap" />{error && <p class="bad" role="alert">{error}</p>}
      <button type="button" class="btn main" onClick={() => void save()}>{warnings.length ? "Save anyway" : "Save"}</button></>}>
      {warnings.length > 0 && <div class="bad" role="alert"><p>The same answer is listed twice, and the first one wins:</p><ul>{warnings.slice(0, 12).map((w) => <li key={w}>{w}</li>)}</ul>{warnings.length > 12 && <p>and {warnings.length - 12} more</p>}</div>}
      <div class="fields">
        <label>Category<input value={category} list="categories" onInput={(e) => { changed(); setCategory(e.currentTarget.value); }} /></label><datalist id="categories">{[...new Set(lines.map((q) => q.category))].map((c) => <option key={c} value={c} />)}</datalist>
        <label class="wide">Question<input value={text} onInput={(e) => { changed(); setText(e.currentTarget.value); }} placeholder="Name a type of mat" /></label>
        <label class="wide">Words that don't matter, with ; between them<input value={ignore} onInput={(e) => { changed(); setIgnore(e.currentTarget.value); }} placeholder={'mat   (then "door" and "door mat" both count)'} /></label>
      </div>
      <p class="hint">One answer per line. Other spellings of the same answer follow a bar: Doormat | welcome mat</p>
      <div class="tierfields">{POINTS.map((p) => <label key={p}><span><Art id={"t" + p} size={24} />{p}, {settings.tiers[p].name}<small>{parseAnswers(tiers[p]).length}</small></span><textarea rows={8} spellcheck={false} value={tiers[p]} onInput={(e) => { changed(); setTiers({ ...tiers, [p]: e.currentTarget.value }); }} /></label>)}</div>
    </Window>
  );
}

type Plan = ReturnType<typeof compareBanks> & { questions: BankQuestion[]; problems: Problem[]; same: number };
async function makePlan(text: string, now: BankQuestion[]): Promise<Plan> {
  const { questions, rows, problems } = readBank(text, now), change = compareBanks(now, questions), on = new Map(now.map((q) => [q.id, q.on]));
  for (const q of [...change.added, ...change.changed]) {
    for (const t of clashes(q, { buildIndex, check })) problems.push({ row: rows.get(q.id)!, id: q.id, stop: false, text: t });
    await breathe(); // keeps the page alive while a whole bank is checked
  }
  problems.sort((a, b) => Number(b.stop) - Number(a.stop) || a.row - b.row);
  return { ...change, questions: questions.map((q) => ({ ...q, on: on.get(q.id) ?? true })), problems, same: questions.length - change.added.length - change.changed.length };
}
function Preview({ desk, plan, close }: { desk: Desk; plan: Plan; close: () => void }) {
  const stop = plan.problems.some((p) => p.stop), nothing = !plan.added.length && !plan.changed.length && !plan.removed.length;
  const List = ({ title, list }: { title: string; list: { id: string; category: string; text: string }[] }) => (list.length ? <details open={list.length <= 12}><summary>{title}: {list.length}</summary><ul>{list.map((q) => <li key={q.id}><b>{q.id}</b> {q.text} <small>{q.category}</small></li>)}</ul></details> : null);
  return (
    <Window title="Before anything changes" close={close} foot={<><button type="button" class="btn" onClick={close}>Cancel</button><span class="gap" />
      <button type="button" class="btn main" disabled={stop || nothing} onClick={async () => { if (await desk.do({ do: "import", questions: plan.questions }, "Imported")) close(); }}>{stop ? "Fix the file first" : "Import"}</button></>}>
      <p>{nothing && !stop ? "This file is the same as the bank, so there is nothing to import." : <><b>{plan.added.length}</b> added, <b>{plan.changed.length}</b> changed, <b>{plan.removed.length}</b> removed, {plan.same} the same.</>}</p>
      {plan.problems.length > 0 && <div class={stop ? "bad" : "note"}><p>{stop ? "These rows have to be fixed first. The numbers are the ones your spreadsheet shows." : "Worth a look, but you can import anyway:"}</p><ul>{plan.problems.slice(0, 40).map((p, i) => <li key={i}><b>Row {p.row}</b>{p.id && ` (${p.id})`}: {p.text}</li>)}</ul>{plan.problems.length > 40 && <p>and {plan.problems.length - 40} more</p>}</div>}
      <List title="Added" list={plan.added} /><List title="Changed" list={plan.changed} /><List title="Removed" list={plan.removed} />
    </Window>
  );
}
