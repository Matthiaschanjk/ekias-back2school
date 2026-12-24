/** The host page: sign in, run the game, edit the questions, change the settings. */
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { compareRows, totalScore } from "../../../shared/board.ts";
import type { Best, DrawnQuestion, Reject, ResultLine, Row } from "../../../shared/protocol.ts";
import type { BankQuestion } from "../../../shared/bank-csv.ts";
import { DEFAULTS } from "../../../shared/settings.ts";
import { Art } from "../art.tsx";
import { stayAwake } from "../awake.ts";
import { Buddy, plural, Squares } from "../bits.tsx";
import { joinLink } from "../qr.tsx";
import { story } from "../story.ts";
import { applyTheme } from "../theme.ts";
import { Desk, savedPass } from "./desk.ts";
import { download, Sure, today } from "./parts.tsx";
import { Questions } from "./questions.tsx";
import { resultsFile } from "./results-file.ts";
import { SettingsForm } from "./settings-form.tsx";
import "./host.css";

const POINTS = [10, 15, 30, 60, 85, 100];

export function Host({ code }: { code: string }) {
  const [desk, setDesk] = useState(() => (savedPass(code) ? new Desk(code) : null));
  useLayoutEffect(() => applyTheme(DEFAULTS), []); // the host page keeps the same colours whatever the game wears
  useEffect(() => { document.title = `Host: ${code}`; }, [code]);
  useEffect(() => () => desk?.watch.link.stop(), [desk]);
  if (desk?.state.value === "in" && desk.desk.value) return <Office desk={desk} />;
  return <SignIn code={code} busy={desk?.state.value === "signing-in"} lost={desk?.watch.link.state.value === "lost"} error={desk?.error.value ?? ""} go={(room, pin) => { if (room !== code) location.hash = `#/host/${room}`; setDesk(new Desk(room, pin)); }} />;
}

function SignIn({ code, busy, lost, error, go }: { code: string; busy: boolean; lost: boolean; error: string; go: (room: string, pin: string) => void }) {
  const [room, setRoom] = useState(code), [pin, setPin] = useState(""), fine = /^[A-Z0-9]{2,12}$/.test(room) && !["HOST", "SCREEN"].includes(room);
  return (
    <div class="host signin"><form class="card" onSubmit={(e) => { e.preventDefault(); if (fine && pin) go(room, pin); }}>
      <img src={import.meta.env.BASE_URL + "logo.webp"} width="150" height="150" alt="EKIAS in EKEA" />
      <h1>Host</h1>
      <label>Room<input value={room} onInput={(e) => setRoom(e.currentTarget.value.toUpperCase().trim())} maxLength={12} autocomplete="off" spellcheck={false} /></label>
      <label>PIN<input type="password" value={pin} onInput={(e) => setPin(e.currentTarget.value)} autocomplete="current-password" autofocus /></label>
      {(lost || error) && <p class="bad" role="alert">{lost ? "Can't reach the game. Check the connection." : error}</p>}
      <button class="btn main" disabled={!fine || !pin || (busy && !lost)}>{busy && !lost ? "Opening…" : "Open the room"}</button>
      <p class="hint">Use the room TEST for rehearsals, so they don't use up questions for the event.</p>
    </form></div>
  );
}

const TABS = { run: "Run the game", questions: "Questions", settings: "Settings" };
function Office({ desk }: { desk: Desk }) {
  const [tab, setTab] = useState<keyof typeof TABS>("run"), line = desk.watch.link.state.value;
  return (
    <div class="host">
      <header class="top"><b>Room {desk.code}</b>
        <nav>{Object.entries(TABS).map(([id, name]) => <button key={id} type="button" aria-pressed={tab === id} onClick={() => setTab(id as keyof typeof TABS)}>{name}</button>)}</nav>
        <span class="links"><a href={`#/screen/${desk.code}`} target="_blank">Projector</a><button type="button" onClick={() => { void navigator.clipboard.writeText(joinLink(desk.code)); desk.say("Player link copied"); }}>Copy player link</button><button type="button" onClick={() => desk.signOut()}>Sign out</button></span>
      </header>
      {line !== "on" && <p class="offline" role="alert">Not connected. Trying again. The game goes on without this page.</p>}
      {tab === "run" ? <Run desk={desk} /> : tab === "questions" ? <Questions desk={desk} /> : <SettingsForm desk={desk} />}
      {desk.said.value && <p class={desk.said.value.bad ? "said bad" : "said"} role="status">{desk.said.value.text}</p>}
    </div>
  );
}

function Run({ desk }: { desk: Desk }) {
  const room = desk.watch.room.value!, rows = desk.watch.rows.value, d = desk.desk.value!, phase = room.phase, running = phase === "countdown" || phase === "open";
  const finished = rows.filter((r) => r.f).length, playing = rows.filter((r) => !r.f && r.q.length).length;
  const answers = phase === "closed" ? desk.watch.best.value : [], at = room.reveal ?? -1, showing = answers[at], quiet = useRef(0);
  /** These buttons move when the page changes. A second tap in the same place mustn't press the one that is there now. */
  const once = (what: () => unknown) => () => { if (performance.now() < quiet.current) return; quiet.current = performance.now() + 600; void what(); };
  useEffect(() => stayAwake(), [phase, at]);
  return (
    <main class="run">
      <section class="card control">
        <h2>{phase === "lobby" ? "The lobby is open" : phase === "podium" ? "The podium is showing" : running ? `Round ${room.round} is running` : `Round ${room.round} is over`}</h2>
        <p>{running ? <><b>{playing}</b> playing, <b>{finished}</b> finished, <b>{d.online}</b> of {d.joined} connected</> : <><b>{d.joined}</b> joined, <b>{d.online}</b> connected right now</>}</p>
        {running ? <Sure class="large" ask="End it for everyone?" onYes={() => void desk.do({ do: "end" })}>End round</Sure>
          : <div class="steps">
            {showing ? <Showing item={showing} at={at} of={answers.length} go={(i) => once(() => desk.do({ do: "reveal", i }))} />
              : answers.some((x) => x.of !== 0) && <button type="button" class="btn blue large" onClick={once(() => desk.do({ do: "reveal", i: 0 }))}>Reveal the answers</button>}
            <button type="button" class={showing ? "btn" : "btn main large"} disabled={!d.next} onClick={once(() => desk.do({ do: "start" }))}>{phase === "lobby" ? "Start round" : "Next round"}</button>
          </div>}
        <div class="row">
          {phase === "closed" && <button type="button" class="btn" onClick={() => void desk.do({ do: "podium" })}>Show the podium</button>}
          {!running && <Sure ask="Clear all players and scores?" onYes={() => void desk.do({ do: "new-game" }, "New game. Everyone is back at the start.")}>New game</Sure>}
          <button type="button" class="btn" disabled={!room.round} onClick={async () => { const r = await desk.do<ResultLine[]>({ do: "results" }); if (r) download(`ekias-results-${today()}.csv`, resultsFile(r.data)); }}>Download results</button>
        </div>
        <div class="row">
          <button type="button" class={room.locked ? "btn on" : "btn"} onClick={() => void desk.do({ do: "lock", on: !room.locked })}>{room.locked ? "Unlock the room" : "Lock the room"}</button>
          <button type="button" class={room.veiled ? "btn on" : "btn"} onClick={() => void desk.do({ do: "veil", on: !room.veiled })}>{room.veiled ? "Show names on the projector" : "Hide names on the projector"}</button>
        </div>
        {room.locked && <p class="note">The room is locked. Nobody new can join, but everyone who is in can still come back.</p>}
        {room.veiled && <p class="note">The projector shows no names. The phones still do.</p>}
      </section>
      <NextRound desk={desk} />
      <Rejects desk={desk} />
      <Players desk={desk} rows={rows} of={room.settings.perRound} />
    </main>
  );
}

/** What the projector is showing, for the host to read out, and the way on. */
const Showing = ({ item, at, of, go }: { item: Best; at: number; of: number; go: (i: number) => () => void }) => (
  <div class="showing">
    <p><small>On the projector: question {at + 1} of {of}</small><b>{item.text}</b></p>
    <ul>
      {Object.values(story(item)).map((tag) => tag && <li key={tag.title}>{tag.title}: <b>{tag.name}</b> for {tag.pts}, {tag.note}</li>)}
      {item.deep && item.blank > 0 && <li>{item.blank} had no answer</li>}
    </ul>
    <div class="row">
      <button type="button" class="btn main" onClick={go(at + 1 < of ? at + 1 : -1)}>{at + 1 < of ? "Next question" : "Finish"}</button>
      <button type="button" class="btn" disabled={!at} onClick={go(at - 1)}>Back</button>
      {at + 1 < of && <button type="button" class="btn" onClick={go(-1)}>Stop</button>}
    </div>
  </div>
);

function NextRound({ desk }: { desk: Desk }) {
  const [shown, show] = useState(false), [list, setList] = useState<DrawnQuestion[]>([]), d = desk.desk.value!;
  useEffect(() => { if (shown) void desk.do<DrawnQuestion[]>({ do: "drawn" }).then((r) => r && setList(r.data)); }, [shown, d]);
  return (
    <section class="card">
      <h2>Questions for the next round</h2>
      <p>{plural(d.next, "question is", "questions are")} drawn. <b>{d.unused}</b> of {d.total} unused.</p>
      {shown && <ol class="drawn">{list.map((q) => <li key={q.id}><span><small>{q.category}{q.pinned && ", pinned"}{q.used && ", used before"}</small>{q.text}</span><button type="button" class="btn small" onClick={() => void desk.do({ do: "swap", id: q.id })}>Swap</button></li>)}</ol>}
      <div class="row">
        <button type="button" class="btn" aria-expanded={shown} onClick={() => show(!shown)}>{shown ? "Hide questions" : "Show questions"}</button>
        <button type="button" class="btn" onClick={() => void desk.do({ do: "redraw" }, "Drawn again")}>Draw all {d.next} again</button>
        <Sure ask="Forget what was played?" onYes={() => void desk.do({ do: "unuse" }, "All questions are unused")}>Mark all as unused</Sure>
      </div>
    </section>
  );
}

function Rejects({ desk }: { desk: Desk }) {
  const [most, setMost] = useState(30), { rejects: list, rejected } = desk.desk.value!;
  return (
    <section class="card rejects">
      <h2>Rejected answers</h2>
      <p class="hint">Press a tier to accept one. Everyone who typed it and got nothing for that question gets the points, and it's saved to the bank.</p>
      {!list.length && <p>None waiting.</p>}
      <ul>{list.slice(0, most).map((r) => <Rejected key={r.round + r.id + r.text} r={r} desk={desk} />)}</ul>
      {list.length > most && <button type="button" class="btn" onClick={() => setMost(most + 50)}>Show more, {rejected - most} left</button>}
    </section>
  );
}
function Rejected({ r, desk }: { r: Reject; desk: Desk }) {
  const [same, setSame] = useState(false), [find, setFind] = useState(""), [names, setNames] = useState<string[]>([]);
  const { round, id, text } = r, want = find.trim().toLowerCase(), found = want ? names.filter((n) => n.toLowerCase().includes(want)).sort((a, b) => a.length - b.length).slice(0, 8) : [];
  useEffect(() => { if (same && !names.length) void desk.do<BankQuestion>({ do: "question", id }).then((x) => x?.data && setNames(Object.values(x.data.tiers).flat().map((a) => a[0]))); }, [same]);
  return (
    <li>
      <p><b>{text}</b><small>{plural(r.people, "person", "people")}, round {round}: {r.question}</small></p>
      <div class="tiers">
        {POINTS.map((p) => <button key={p} type="button" class="tierbtn" style={{ "--tier": `var(--t${p})` }} aria-label={`Accept for ${p} points`} onClick={() => void desk.do({ do: "accept", round, id, text, points: p }, `"${text}" now counts for ${p}`)}><Art id={"t" + p} size={24} />{p}</button>)}
        <button type="button" class="btn small" aria-expanded={same} onClick={() => setSame(!same)}>Same as…</button>
        <button type="button" class="btn small" aria-label={`Dismiss ${text}`} onClick={() => void desk.do({ do: "dismiss", round, id, text })}>Dismiss</button>
      </div>
      {same && <div class="same"><input value={find} onInput={(e) => setFind(e.currentTarget.value)} placeholder="Type an answer that is already accepted" aria-label={`${text} is another spelling of`} autofocus />{found.map((n) => <button key={n} type="button" class="btn small" onClick={() => void desk.do({ do: "alias", round, id, text, answer: n }, `"${text}" now counts as ${n}`)}>{n}</button>)}{want && names.length > 0 && !found.length && <p class="hint">No accepted answer matches that.</p>}</div>}
    </li>
  );
}

function Players({ desk, rows, of }: { desk: Desk; rows: Row[]; of: number }) {
  const [find, setFind] = useState(""), [editing, edit] = useState(""), [name, setName] = useState(""), want = find.trim().toLowerCase();
  const list = rows.toSorted(compareRows("overall")).filter((r) => r.n.toLowerCase().includes(want));
  return (
    <section class="card players">
      <h2>Players</h2>
      {rows.length > 8 && <input value={find} onInput={(e) => setFind(e.currentTarget.value)} placeholder={`Find one of ${rows.length} players`} aria-label="Find a player" />}
      {!rows.length && <p>Nobody has joined yet.</p>}
      <ul>{list.map((r) => <li key={r.id}>
        <Buddy b={r.b} size={32} />
        {editing === r.id ? <form onSubmit={(e) => { e.preventDefault(); void desk.do({ do: "rename", id: r.id, name }); edit(""); }}><input value={name} onInput={(e) => setName(e.currentTarget.value)} maxLength={16} aria-label={`New name for ${r.n}`} autofocus /><button class="btn small">Save</button></form>
          : <><span class="who"><b>{r.n}</b><Squares q={r.q} of={of} /></span><b class="total">{totalScore(r)}</b><button type="button" class="btn small" onClick={() => { setName(r.n); edit(r.id); }}>Rename</button><Sure class="small" ask="Sure?" onYes={() => void desk.do({ do: "remove", id: r.id }, `${r.n} is out`)}>Remove</Sure></>}
      </li>)}</ul>
    </section>
  );
}
