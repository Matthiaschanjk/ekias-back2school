/** The game on a phone. Player decides what to show; this draws it. */
import { useComputed, untracked } from "@preact/signals";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import type { Mode } from "../../shared/board.ts";
import { BUDDIES, NAME_MAX, GUESS_MAX, TIME, type Row } from "../../shared/protocol.ts";
import { bottom, DEFAULTS, type Settings } from "../../shared/settings.ts";
import { Art } from "./art.tsx";
import { awake, stayAwake } from "./awake.ts";
import { Bag, camera, inTheRoom, lookAt, Tape } from "./bag.tsx";
import { Buddy, Name, Num, place, plural, Squares, teamName, useLeft } from "./bits.tsx";
import { Board, Counts, ModeSwitch } from "./board.tsx";
import { buzz } from "./buzz.ts";
import { Drop, TierLines } from "./drop.tsx";
import { HowTo } from "./howto.tsx";
import { Link } from "./link.ts";
import { Player, type Stage } from "./player.ts";
import { Results, Sheet } from "./results.tsx";
import { play as sound, setSound, soundOn, type Sound } from "./sound.ts";
import { applyTheme } from "./theme.ts";
import { Podium } from "./podium.tsx";

type At<K extends Stage["is"]> = Extract<Stage, { is: K }>;

export function Play({ code }: { code: string }) {
  const player = useMemo(() => new Player(code, (hello, hear) => new Link(code, hello, hear)), [code]);
  const stage = player.stage.value, room = player.room.value, settings = room?.settings ?? DEFAULTS, me = player.me.value;
  const got = player.got.value, depth = got.reduce((s, g) => s + g.pts, 0), max = bottom(settings.perRound);
  const [tab, setTab] = useState<"play" | "board">("play"), [mode, setMode] = useState<Mode>("round"), [opened, setOpened] = useState<Row | null>(null);
  const box = useRef<HTMLInputElement>(null), wide = useWide();
  const line = (player.link as Link).state.value;
  const inRound = stage.is === "question" || stage.is === "drop" || stage.is === "card";

  useLayoutEffect(() => applyTheme(settings), [settings]);
  useEffect(() => () => player.link.stop(), [player]);
  useEffect(() => {
    if (stage.is === "countdown") { // everyone is let into the bag as the last second runs out
      setTab("play"); setMode("round"); setOpened(null);
      const t = setTimeout(() => lookAt(0, 900), Math.max(0, stage.until - performance.now() - 900));
      return () => clearTimeout(t);
    }
    if (inRound || stage.is === "results") { if (stage.is !== "drop") lookAt(depth, 500); }
    else { lookAt(inTheRoom(), 900); if (stage.is === "podium") setMode("overall"); } // back up into the room
  }, [stage.is, "i" in stage ? stage.i : -1]);
  useEffect(() => { // the keyboard closing makes the page taller, and the rim belongs at the bottom of it
    if (inRound || stage.is === "results" || stage.is === "countdown") return;
    const settle = () => lookAt(inTheRoom());
    window.visualViewport?.addEventListener("resize", settle);
    return () => window.visualViewport?.removeEventListener("resize", settle);
  }, [stage.is]);
  useEffect(() => { if (stage.is === "question" && matchMedia("(pointer: fine)").matches) box.current?.focus(); if (stage.is === "drop") box.current?.blur(); }, [stage]);
  // What you hear follows what you see. Coming back to the same question after a dropped connection is silent.
  const heard = useRef(""), now = stage.is + ("i" in stage ? stage.i : "");
  useEffect(() => stayAwake(), [now]);
  useEffect(() => {
    if (heard.current === now) return;
    const first = !heard.current; heard.current = now;
    if (first) return;
    if (stage.is === "lobby") sound("join");
    if (stage.is === "question") sound("question");
    if (stage.is === "card" && !stage.got.pts) sound("miss");
    if (stage.is === "results") sound("results");
    if (stage.is === "podium") sound("podium");
  }, [now]);
  const reply = player.reply.value, notice = player.notice.value;
  useEffect(() => { if (reply?.is === "no" || reply?.is === "hint") { sound(reply.is); buzz(reply.is === "no" ? [35, 45, 35] : 25); } }, [reply]);
  useEffect(() => { if (notice) sound("notice"); }, [notice]);

  if (stage.is === "start" || stage.is === "door" || stage.is === "elsewhere" || (line === "lost" && !me))
    return <div class="game"><section class="play"><Bag max={max} /><Outside stage={stage} lost={line === "lost"} retry={() => (player.link as Link).open()} here={() => player.playHere()} /></section></div>;

  return (
    <div class={"game at-" + stage.is}>
      {stage.is !== "join" && <Tabs tab={tab} set={setTab} stage={stage} most={settings.seconds} />}
      <section class={tab === "play" ? "play" : "play away"}>
        <Bag max={max}>{(stage.is === "drop" || stage.is === "card") && <TierLines key={stage.i} from={depth - stage.got.pts} reached={stage.got.pts} tiers={settings.tiers} falling={stage.is === "drop"} />}</Bag>
        {inRound && <Tape max={max} />}
        {inRound && <Hud player={player} live={stage.is !== "drop"} q={[...got.slice(0, stage.is === "question" ? got.length : stage.i + (stage.is === "card" ? 1 : 0)).map((g) => g.pts), ...(stage.is === "card" ? [] : [-1])]} i={stage.i} of={settings.perRound} />}
        <main>
          {stage.is === "join" && <Join player={player} note={stage.note} title={settings.title} />}
          {stage.is === "lobby" && <Lobby player={player} me={me!.id} settings={settings} between={room?.phase === "closed"} />}
          {stage.is === "countdown" && <Countdown until={stage.until} round={room!.round} settings={settings} />}
          {stage.is === "question" && <Ask {...stage} />}
          {stage.is === "card" && <Card key={stage.i} player={player} stage={stage} settings={settings} last={stage.i === settings.perRound - 1 || room?.phase !== "open"} next={() => { box.current?.focus({ preventScroll: true }); player.next(); }} />}
          {stage.is === "results" && <Results player={player} settings={settings} />}
          {stage.is === "podium" && <Winners player={player} me={me!.id} />}
        </main>
        {stage.is === "drop" && <Drop key={stage.i} got={stage.got} from={depth - stage.got.pts} buddy={me!.buddy} onLanded={() => player.landed()} />}
        {inRound && <AnswerBar player={player} box={box} stage={stage} seconds={settings.seconds} />}
      </section>
      {(tab === "board" || wide) && stage.is !== "join" && <Side player={player} of={settings.perRound} mode={mode} setMode={setMode} onPick={room?.phase === "closed" || room?.phase === "podium" ? setOpened : undefined} />}
      {opened && <Sheet player={player} row={opened} close={() => setOpened(null)} />}
      {line !== "on" && <div class={line === "lost" ? "cut lost" : "cut"} role="alert">{line === "lost" ? <><p>Can't reach the game. Try switching to mobile data.</p><button type="button" class="go" onClick={() => (player.link as Link).open()}>Retry</button></> : <p>Reconnecting…</p>}</div>}
      {player.notice.value && <p class="notice" role="status">{player.notice.value}</p>}
    </div>
  );
}

/** Drawn only while it can be seen: with 150 players it changes every second, and the drop needs the phone's full attention. */
function Side({ player, of, mode, setMode, onPick }: { player: Player; of: number; mode: Mode; setMode: (m: Mode) => void; onPick?: (r: Row) => void }) {
  const rows = [...player.rows.value.values()];
  return <aside class="side" aria-label="Leaderboard"><Counts rows={rows} over={player.room.value?.phase === "closed" || player.room.value?.phase === "podium"} /><ModeSwitch mode={mode} set={setMode} /><Board rows={rows} of={of} mode={mode} me={player.me.value?.id} onPick={onPick} /></aside>;
}
const Winners = ({ player, me }: { player: Player; me: string }) => <Podium rows={[...player.rows.value.values()]} me={me} team={player.teams.value.length > 1 ? player.teams.value[0] : undefined} />;
function useWide() {
  const query = useMemo(() => matchMedia("(min-width: 900px) and (min-height: 500px)"), []), [wide, set] = useState(query.matches);
  useEffect(() => { const see = () => set(query.matches); query.addEventListener("change", see); return () => query.removeEventListener("change", see); }, []);
  return wide;
}

function Tabs({ tab, set, stage, most }: { tab: "play" | "board"; set: (t: "play" | "board") => void; stage: Stage; most: number }) {
  const left = useLeft(stage.is === "question" ? stage.ends : 0), seconds = stage.is === "question" ? Math.ceil(left / 1000) : 0;
  return (
    <nav class="tabs" role="tablist">
      <button type="button" role="tab" aria-selected={tab === "play"} onClick={() => set("play")}>Play{seconds > 0 && <span class={seconds <= 5 ? "secs hurry" : "secs"}><Num n={Math.min(seconds, most)} /></span>}</button>
      <button type="button" role="tab" aria-selected={tab === "board"} onClick={() => set("board")}>Leaderboard</button>
      <button type="button" class="sound" aria-pressed={soundOn.value} aria-label={soundOn.value ? "Turn sound off" : "Turn sound on"} onClick={() => setSound(!soundOn.value)}>
        <Speaker on={soundOn.value} />
      </button>
    </nav>
  );
}
const Speaker = ({ on }: { on: boolean }) => <svg class="speaker" viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9z" fill="currentColor" />{on ? <path d="M16 8.500q3 3.500 0 7M18.500 6q5 6 0 12" /> : <path d="M16.500 9.500l5 5M21.500 9.500l-5 5" />}</svg>;
/** Asked before anyone joins, because the speaker in the corner is easy to miss. */
const SoundChoice = () => (
  <div class="choice" role="group" aria-labelledby="choice"><span id="choice">Sound effects</span>
    <div class="switch">{[false, true].map((on) => <button key={String(on)} type="button" aria-pressed={soundOn.value === on} onClick={() => setSound(on)}><Speaker on={on} />{on ? "On" : "Off"}</button>)}</div>
  </div>
);

/** One point is one centimetre, so the counter runs with the camera. The depth itself is on the tape. */
function Points() { const n = useComputed(() => Math.max(0, Math.round(camera.value))); return <Num n={n.value} />; }
/** The player's place in this round. It stands still during the drop, which needs the phone's full attention. */
function Place({ player, live }: { player: Player; live: boolean }) {
  const kept = useRef<ReturnType<Player["place"]>>(null);
  if (live) kept.current = player.got.value.length ? player.place() : null;
  return <p><b>{kept.current ? place(kept.current.at) : "–"}</b><span>{kept.current ? `of ${kept.current.of}` : "place"}</span></p>;
}
const Hud = ({ player, live, q, i, of }: { player: Player; live: boolean; q: number[]; i: number; of: number }) => (
  <div class="hud">
    <Place player={player} live={live} />
    <div><Squares q={q} of={of} /><span>Question {i + 1} of {of}</span></div>
    <p><b><Points /></b><span>points</span></p>
  </div>
);

function Outside({ stage, lost, retry, here }: { stage: Stage; lost: boolean; retry: () => void; here: () => void }) {
  return (
    <main><div class="panel center">
      <img src={import.meta.env.BASE_URL + "logo.webp"} width="150" height="150" alt="EKIAS in EKEA" />
      {lost ? <><p>Can't reach the game. Try switching to mobile data.</p><button type="button" class="go" onClick={retry}>Retry</button></>
        : stage.is === "elsewhere" ? <><p>You're playing in another tab.</p><button type="button" class="go" onClick={here}>Play here instead</button></>
        : stage.is === "door" ? <p>{stage.why === "full" ? "This room is full." : stage.why === "locked" ? "The host has locked the room, so nobody new can join right now. Keep this page open: it lets you in when the room is unlocked." : "This room isn't open yet. Keep this page open: it lets you in as soon as the host is ready."}</p>
        : <p>Finding the room…</p>}
    </div></main>
  );
}

function Join({ player, note, title }: { player: Player; note?: string; title: string }) {
  const [name, setName] = useState(player.name.value), [buddy, setBuddy] = useState(player.buddy.value), box = useRef<HTMLInputElement>(null);
  return (
    <form class="join" onSubmit={(e) => { e.preventDefault(); if (name.trim()) player.join(name.trim(), buddy); else box.current?.focus(); }}>
      <img src={import.meta.env.BASE_URL + "logo.webp"} width="640" height="640" alt="" />
      <h1 class="title">{title}</h1>
      {note && <p class="note" role="status">{note}</p>}
      <label class="field"><span>Your name</span><input ref={box} value={name} onInput={(e) => setName(e.currentTarget.value)} maxLength={NAME_MAX} autocomplete="off" autocorrect="off" spellcheck={false} enterkeyhint="go" placeholder="Up to 16 letters" /></label>
      <fieldset><legend>Your buddy is your team</legend>
        {BUDDIES.map((b, i) => <label key={b} class={buddy === i ? "chosen" : ""}><input type="radio" name="buddy" checked={buddy === i} onChange={() => { setBuddy(i); sound("tap"); }} /><Buddy b={i} size={58} /><span>{teamName(i)}</span></label>)}
      </fieldset>
      <SoundChoice />
      <button class="go big">Jump in</button>
    </form>
  );
}

const tilt = (id: string) => ((parseInt(id.slice(0, 4), 36) || 0) % 9) - 4;
/** As many names as fit. Each newcomer takes the next place, so the names that are already up never move. */
export function Stickers({ rows, me }: { rows: Row[]; me?: string }) {
  const box = useRef<HTMLUListElement>(null), [slots, setSlots] = useState(12);
  useLayoutEffect(() => { // the size of a place is up to the CSS
    const el = box.current!, look = () => {
      const s = getComputedStyle(el), gap = parseFloat(s.rowGap), free = el.clientHeight - parseFloat(s.paddingTop) - parseFloat(s.paddingBottom);
      setSlots(Math.max(2, s.gridTemplateColumns.split(" ").length * Math.floor((free + gap) / (parseFloat(s.gridAutoRows) + gap))));
    }, watch = new ResizeObserver(look);
    look(); watch.observe(el);
    return () => watch.disconnect();
  }, []);
  const order = useRef<string[]>([]), here = new Map(rows.map((r) => [r.id, r])), mine = me ? here.get(me) : undefined, first = mine ? 1 : 0;
  for (const r of rows) if (r.id !== me && !order.current.includes(r.id)) order.current.push(r.id);
  const places: (Row | undefined)[] = Array(slots).fill(undefined);
  places[0] = mine; // your own never makes way
  order.current.forEach((id, i) => { const r = here.get(id); if (r) places[first + (i % (slots - first))] = r; });
  return <ul class="stickers" ref={box}>{places.map((r, i) => <li key={i}>{r && <span key={r.id} class={r.id === me ? "sticker mine" : "sticker"} style={{ "--tilt": tilt(r.id) + "deg" }}><Buddy b={r.b} /><Name n={r.n} /></span>}</li>)}</ul>;
}
function Lobby({ player, me, settings, between }: { player: Player; me: string; settings: Settings; between: boolean }) {
  const rows = [...player.rows.value.values()], mine = rows.find((r) => r.id === me), [settled, settle] = useState(false);
  useEffect(() => { const t = setTimeout(() => settle(true), 2_000); return () => clearTimeout(t); }, []); // by then the phone has said whether it keeps its screen on
  return (
    <div class="lobby">
      <h1>{mine?.n ?? ""}, you're in</h1>
      <p class="count"><b><Num n={rows.length} /></b> in the room{mine && <>, <b><Num n={rows.filter((r) => r.b === mine.b).length} /></b> on team {teamName(mine.b)}</>}</p>
      <Stickers rows={rows} me={me} />
      <HowTo settings={settings} />
      <button type="button" class="hear" aria-pressed={soundOn.value} onClick={() => setSound(!soundOn.value)}>{soundOn.value ? "Sound is on" : "Turn sound on"}</button>
      <p class="wait">{between ? "Waiting for the next round" : "Waiting for the host"}{settled && !awake.value && ". Keep your screen on."}</p>
    </div>
  );
}

function Countdown({ until, round, settings }: { until: number; round: number; settings: Settings }) {
  const n = Math.min(3, Math.ceil(useLeft(until) / 1000));
  useEffect(() => sound(n ? "count" : "go"), [n]);
  return <div class="countdown" role="timer"><p>Round {round}</p><b key={n}>{n || "Go"}</b><p class="terms">{plural(settings.perRound, "question")}, {settings.seconds} seconds each</p></div>;
}

const Ask = ({ category, text }: At<"question">) => <article class="ask"><p class="category">{category}</p><h1 aria-live="polite">{text}</h1><p class="tip">Rarer answers go deeper</p></article>;

/** Stays on the page for the whole round. Tapping Next can then open the keyboard at once, which iPhones only allow during a tap. */
function AnswerBar({ player, box, stage, seconds }: { player: Player; box: { current: HTMLInputElement | null }; stage: At<"question" | "drop" | "card">; seconds: number }) {
  const on = stage.is === "question", reply = player.reply.value, tried = player.tried.value, sending = on && !!player.waiting.value;
  const ends = on ? stage.ends : 0, left = useLeft(ends), read = on ? Math.max(0, stage.opens - performance.now()) : 0, shown = Math.min(seconds, Math.ceil(left / 1000));
  // The bar and the ring fill up while the question can only be read, and then run down. Worked out once per question: giving a running animation a new delay makes it run faster.
  const clock = useMemo(() => { const starts = ends - seconds * 1000 - performance.now(); return { "--reads": TIME.read + "ms", "--reads-at": starts - TIME.read + "ms", "--runs": seconds * 1000 + "ms", "--runs-at": starts + "ms" }; }, [ends, seconds]);
  const hurry = on && !read && shown <= 5, news = useRef(0), nth = useMemo(() => ++news.current, [reply]); // the same mistake twice still shakes twice
  useEffect(() => { if (hurry && shown) sound("tick", shown); }, [hurry, shown]);
  return (
    <form class={on ? "bar" : "bar idle"} aria-hidden={!on} onSubmit={(e) => { e.preventDefault(); player.guess(); box.current?.focus(); }}>
      {!reply && tried.length > 0 && <p class="tried" aria-label={`Not on the list: ${tried.join(", ")}`}>{tried.slice(-4).map((t) => <s key={t}>{t}</s>)}</p>}
      {reply && <p class={"reply " + reply.is} role="status" key={nth}>
        {reply.is === "hint" ? <>Did you mean <b>{reply.text}</b>? Send again to confirm.</> : reply.is === "no" ? "Not on our list. Try again." : "Got it. Dropping it as soon as the clock starts."}
      </p>}
      <div class={hurry ? "drain hurry" : "drain"} key={"d" + ends}><i style={on ? clock : undefined} /></div>
      <div class={hurry ? "ring hurry" : "ring"} key={"r" + ends} role="timer" aria-label={`${shown} seconds left`}>
        <svg viewBox="0 0 44 44" aria-hidden="true"><circle cx="22" cy="22" r="18" /><circle cx="22" cy="22" r="18" class="run" style={on ? clock : undefined} pathLength={100} /></svg><b key={hurry ? shown : "calm"}><Num n={on && left <= 0 ? 0 : shown} /></b>
      </div>
      <input ref={box} value={player.draft.value} onInput={(e) => { player.draft.value = e.currentTarget.value; if (player.reply.value) player.reply.value = null; }} maxLength={GUESS_MAX} tabIndex={on ? 0 : -1}
        aria-label="Your answer" placeholder={on && left <= 0 ? "Time's up" : "Your answer"} autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck={false} enterkeyhint="send" />
      <button class={sending ? "go busy" : "go"} tabIndex={on ? 0 : -1} disabled={on && left <= 0} onMouseDown={(e) => e.preventDefault() /* keeps the keyboard open */}>Drop it<i class="dots" aria-hidden="true"><i /><i /><i /></i></button>
    </form>
  );
}

const plain = (s: string) => s.toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "").replace(/^(a|an|the|my|some) /, "").replace(/[^\p{L}\p{N}+#]/gu, "").replace(/s$/, "");
/** What an answer did to the player's place, against what everyone else had at that moment. Good news has a sound, and up says how many places it is about. */
function news(player: Player, i: number, pts: number): { text: string; cheer?: Sound; up?: number } {
  const now = player.place(i + 1), was = i ? player.place(i) : null; // everyone starts level, so the first answer moves nobody
  if (!now || now.of < 2) return { text: "" };
  if (pts && now.at === 1) return was?.at === 1 ? { text: "Still in the lead" } : { text: "You're in the lead!", cheer: "leader" };
  const up = pts && was ? was.at - now.at : 0;
  return up > 0 ? { text: `Up ${plural(up, "place")}, now ${place(now.at)} of ${now.of}`, cheer: "up", up } : { text: `${place(now.at)} of ${now.of} right now` };
}
function Card({ player, stage: { i, got, leaves }, settings, last, next }: { player: Player; stage: At<"drop" | "card">; settings: Settings; last: boolean; next: () => void }) {
  const tier = settings.tiers[got.pts], button = useRef<HTMLButtonElement>(null), leaving = !!player.waiting.value;
  const stays = useMemo(() => Math.max(0, leaves - performance.now()) + "ms", [leaves]), moved = useMemo(() => untracked(() => news(player, i, got.pts)), [got]);
  useEffect(() => { if (matchMedia("(pointer: fine)").matches) button.current?.focus({ preventScroll: true }); }, []);
  useEffect(() => { if (!moved.cheer) return; const t = setTimeout(() => sound(moved.cheer!, moved.up), 200); return () => clearTimeout(t); }, [moved]); // once the landing has mostly died away
  return (
    <article class={leaving ? "result leaving" : "result"} style={{ "--tier": `var(--t${got.pts})` }}>
      <span class="medal"><Art id={"t" + got.pts} size={76} /></span>
      <h1>{tier.name}</h1>
      {got.pts > 0 && <><p class="said">“{got.typed}”</p>{plain(got.typed) !== plain(got.name) && <p class="as">Counts as {got.name}</p>}<p class="gain">+{got.pts} points, {got.pts} cm deeper</p></>}
      <p class="quip">{tier.line}</p>
      {moved.text && <p class="moved">{moved.text}</p>}
      <button type="button" class="go big" ref={button} onClick={next} style={{ "--for": stays }}><i class="fill" /><span>{last ? "See my results" : "Next"}</span></button>
    </article>
  );
}
