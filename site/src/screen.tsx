/** The projector. One thing at a time, big enough to read from the back of a hall, and nothing to press. */
import { useContext, useEffect, useLayoutEffect, useMemo, useState } from "preact/hooks";
import { roundScore } from "../../shared/board.ts";
import type { Best, Row, Team } from "../../shared/protocol.ts";
import { bottom, DEFAULTS } from "../../shared/settings.ts";
import { Art } from "./art.tsx";
import { stayAwake } from "./awake.ts";
import { Buddy, Num, place, plural, teamName, useLeft, Veiled } from "./bits.tsx";
import { Board } from "./board.tsx";
import { Curve } from "./curve.tsx";
import { Stickers } from "./play.tsx";
import { Podium } from "./podium.tsx";
import { Address, joinLink, Qr } from "./qr.tsx";
import { SoundHint, useScreenSounds } from "./screen-sound.tsx";
import { play } from "./sound.ts";
import { story, type Tag } from "./story.ts";
import { applyTheme, calm } from "./theme.ts";
import { Watcher } from "./watch.ts";
import "./screen.css";

const DIVE = 900; // milliseconds before the first question, the same as on the phones, so that the whole room falls into the bag together

export function Screen({ code }: { code: string }) {
  const { room, rows, best, teams, starts, closed, link } = useMemo(() => new Watcher(code, () => ({ t: "hello", as: "screen" })), [code]);
  const info = room.value, phase = info?.phase ?? "lobby", settings = info?.settings ?? DEFAULTS, list = rows.value, contest = teams.value.length > 1;
  useLayoutEffect(() => applyTheme(settings), [settings]);
  useEffect(() => () => link.stop(), [link]);
  useEffect(() => stayAwake(Infinity), []);
  useScreenSounds(phase, info ? list : null);
  const diving = usePast(phase === "countdown" ? starts.value - DIVE : 0), inside = phase === "open" || phase === "closed" || diving;
  const asked = phase === "closed" ? info!.reveal ?? -1 : -1, answers = best.value[asked]; // the question the host is going through
  const turn = useTurns(phase === "closed" ? ["round", ...(best.value.some((x) => x.of !== 0) ? ["best" as const] : []), ...(contest ? ["teams" as const] : []), ...(info!.round > 1 ? ["overall" as const] : [])] : ["round"], !!answers);
  const shown = answers ? "reveal" : turn, whole = shown === "best" || shown === "teams" || shown === "reveal"; // these get the whole picture
  const logo = <img class="badge" src={import.meta.env.BASE_URL + "logo.webp"} width="640" height="640" alt="" />;
  return (
    <Veiled.Provider value={!!info?.veiled}><div class={`screen show-${phase} turn-${shown} ${whole ? "whole " : ""}${inside ? "inside" : "above"}`}>
      {(info || closed.value) && <Scene />}
      {phase === "countdown" ? <Big until={starts.value} round={info!.round} />
        : phase === "podium" ? <>{logo}<Podium rows={list} />{contest && <BestTeam team={teams.value[0]} />}</>
        : phase === "lobby" ? <>
          <JoinTag code={code} locked={info?.locked} />
          <section class="crowd">
            <header>{logo}<div><h1 class="title">{settings.title}</h1><p class="code">Room <b>{code}</b></p></div></header>
            {!info?.locked && <Address code={code} />}
            {closed.value ? <h2>Waiting for the host to open the room</h2> : <p class="heads"><b><Num n={list.length} /></b> in the room</p>}
            {list.length || closed.value ? <Stickers rows={list} /> : <p class="empty">Names pop up here</p>}
          </section></>
        : <>
          {!whole && <section class="join">{logo}<JoinTag code={code} locked={info?.locked} /></section>}
          {answers ? <Reveal key={"q" + asked} i={asked} of={best.value.length} item={answers} />
            : turn === "best" ? <Rarest key="best" round={info!.round} items={best.value} />
            : turn === "teams" ? <Teams key="teams" teams={teams.value} rounds={info!.round} />
            : <section class="race" key={turn}><h1>{turn === "overall" ? `After ${info!.round} rounds: top 10` : `Round ${info!.round}: ${phase === "closed" ? "the final top 10" : "top 10"}`}</h1><Board rows={list} of={settings.perRound} mode={turn} first={10} /></section>}
          {!whole && <Scores rows={list} max={bottom(settings.perRound)} over={phase === "closed"} />}</>}
      <SoundHint />
      {link.state.value !== "on" && <p class="cut">{link.state.value === "lost" ? "Can't reach the game. Trying again…" : "Connecting…"}</p>}
    </div></Veiled.Provider>
  );
}

/** Behind everything: the room, and the bag below it. During a round the picture hangs inside the bag. */
const Scene = () => (
  <div class="scene" aria-hidden="true">
    <div class="lining" />
    <svg class="edge" viewBox="0 0 100 80" preserveAspectRatio="none"><path d="M-2 -40V-4Q50 34 102 -4V-40Z" fill="var(--peach)" /><path class="band" d="M-2 -4Q50 34 102 -4V40Q50 78 -2 40Z" /><path class="stitch" d="M-2 28Q50 66 102 28" /></svg>
    {[[8, 22], [15, 66], [28, 38], [92, 58], [80, 24], [96, 10]].map(([x, y], i) => <span key={i} class={i % 2 ? "spark dark" : "spark"} style={{ left: x + "%", top: y + "%" }}><Art id="sparkle" /></span>)}
  </div>
);

/** The way in, on a swing tag like the one on the bear's bag. */
const Teeth = ({ n = 20 }) => <svg class="teeth" viewBox={`0 0 ${n * 10} 8`} preserveAspectRatio="none" aria-hidden="true"><path d={"M0 0" + "l5 8l5 -8".repeat(n)} /></svg>;
const JoinTag = ({ code, locked }: { code: string; locked?: boolean }) => (
  <article class="join-tag">
    <svg class="cord" viewBox="0 0 40 60" aria-hidden="true"><path d="M20 60C4 42 36 20 20 0" /></svg>
    <h2>{locked ? "Room locked" : "Scan to join"}</h2>
    {locked ? <><Art id="padlock" /><p class="address">Nobody new can join right now</p></> : <><Qr text={joinLink(code)} /><Address code={code} /></>}
    <Teeth />
  </article>
);

/** The bell curve, and how far the room has got. */
function Scores({ rows, max, over }: { rows: Row[]; max: number; over: boolean }) {
  const finished = rows.filter((r) => r.f).map(roundScore), playing = rows.filter((r) => r.f || r.q.length).length;
  return (
    <section class="scores">
      <h2>Bell curve</h2>
      <Curve scores={finished} max={max} big />
      <p class="done">{over ? <><b><Num n={finished.length} /></b> finished</> : <><b><Num n={finished.length} /></b> of {playing} finished</>}</p>
      {!over && <span class="meter"><i style={{ transform: `scaleX(${playing ? finished.length / playing : 0})` }} /></span>}
    </section>
  );
}

/** After a round: the rarest answer to each question, and who thought of it. A long round shows its seven best. */
function Rarest({ round, items }: { round: number; items: Best[] }) {
  const veiled = useContext(Veiled), worst = items.map((x, i) => ({ i, pts: x.deep?.pts ?? 0 })).sort((a, b) => b.pts - a.pts).slice(7).map((x) => x.i), shown = items.filter((_, i) => !worst.includes(i));
  return (
    <section class="rarest">
      <h1>Round {round}: the rarest answers</h1>
      <ol style={{ "--rows": Math.max(5, shown.length) }}>{shown.map(({ text, deep }, i) => (
        <li key={text} style={{ "--i": i }}><Art id={"t" + (deep?.pts ?? 0)} /><p>{text}</p><b>{deep ? deep.name : "Nobody knew one"}</b>{deep && <><span>{veiled ? plural(deep.n, "player") : <>{deep.who[0]}{deep.n > 1 && ` +${deep.n - 1}`}</>}</span><em>{deep.pts}</em></>}</li>
      ))}</ol>
    </section>
  );
}

/** What the round's answers and the teams hang from. The rarer the answer and the better the team, the deeper. */
const Rail = () => <div class="rail" aria-hidden="true" />;
/** One answer on its tag. The longest word and the whole length decide how big it can be written. */
const Hanging = ({ kind, tag: { title, name, pts, note } }: { kind: "common" | "rare"; tag: Tag }) => (
  <div class={"hang " + kind}><i />
    <article class={name.length > 28 ? "answer tiny" : name.length > 16 ? "answer long" : "answer"} style={{ "--tier": `var(--t${pts})`, "--word": Math.max(...name.split(/[\s-]+/).map((w) => w.length)) }}>
      <h2>{title}</h2><b>{name}</b><p><Art id={"t" + pts} /><em>{pts}</em><span class={note.length > 20 ? "wide" : ""}>{note}</span></p><Teeth />
    </article>
  </div>
);
/** The host goes through the answers with the room, one question at a time: first what most people said, then who went deepest. */
const RARE = 3_000; // milliseconds until the second tag has come down, the same as in screen.css
function Reveal({ i, of, item }: { i: number; of: number; item: Best }) {
  const { category, text, deep, blank } = item, { common, rare } = story(item, useContext(Veiled));
  useEffect(() => {
    const at = (ms: number, what: () => void) => setTimeout(what, calm() ? 0 : ms), sounds = [at(0, () => play("question")), at(900, () => { if (common) play("pass", 1); })];
    if (rare) sounds.push(at(RARE - 900, () => play("drop")), at(RARE, () => play("land", rare.pts)));
    return () => sounds.forEach(clearTimeout);
  }, []);
  return (
    <section class="reveal">
      <header><p>Question {i + 1} of {of}: {category}</p><h1 class={text.length > 40 ? "long" : ""}>{text}</h1></header>
      <Rail />
      <div class={common && rare ? "strings" : "strings one"}>
        {common && <Hanging kind="common" tag={common} />}{rare && <Hanging kind="rare" tag={rare} />}
        {deep && blank > 0 && <p class="blank"><Art id="t0" />{blank} had no answer</p>}
      </div>
    </section>
  );
}

/** The teams side by side, always in the same places. How deep one hangs shows how it is doing, and small differences stay small. */
function Teams({ teams, rounds }: { teams: Team[]; rounds: number }) {
  const best = teams[0].total, spread = Math.max(best - teams.at(-1)!.total, best / 4, 1), order = teams.toSorted((x, y) => x.b - y.b);
  return (
    <section class="teams">
      <header><h1>{rounds > 1 ? `Teams after ${rounds} rounds` : "Team scores"}</h1><p>Points per player on average</p></header>
      <Rail />
      <ol>{order.map((t, i) => { const at = teams.indexOf(t); return (
        <li key={t.b} class={at ? "" : "leads"} style={{ "--i": i, "--deep": 1 - (best - t.total) / spread }}><i /><Buddy b={t.b} /><b>{t.total}</b><span>{place(at + 1)}: {teamName(t.b)}</span>{rounds > 1 && <small>{t.n ? `+${t.round} this round` : "nobody this round"}</small>}</li>); })}</ol>
    </section>
  );
}
const BestTeam = ({ team }: { team: Team }) => <article class="best-team"><i /><div class="answer"><h2>Best team</h2><Buddy b={team.b} /><b>{teamName(team.b)}</b><span>{team.total} a player</span><Teeth n={9} /></div></article>;

function Big({ until, round }: { until: number; round: number }) {
  const n = Math.min(3, Math.ceil(useLeft(until) / 1000));
  useEffect(() => play(n ? "count" : "go"), [n]);
  return <div class="countdown"><p>Round {round}</p><b key={n}>{n || "Go"}</b></div>;
}

/** After a round the list takes turns with the rarest answers, the teams and, from the second round on, the standings so far. */
const TURNS = { round: 12_000, best: 16_000, teams: 12_000, overall: 12_000 };
function useTurns(names: (keyof typeof TURNS)[], paused: boolean) {
  const [at, set] = useState(0), now = names[at % names.length];
  useEffect(() => {
    if (paused) { set(Math.max(0, names.indexOf("teams"))); return; } // once the host has gone through the answers, the teams come next
    if (names.length < 2) { set(0); return; }
    const t = setTimeout(() => set((n) => n + 1), TURNS[now]);
    return () => clearTimeout(t);
  }, [at, names.join(), paused]);
  return now;
}
/** Turns true at a moment on this computer's own clock. 0 is never. */
function usePast(moment: number) {
  const [past, set] = useState(false);
  useEffect(() => { set(false); if (!moment) return; const t = setTimeout(() => set(true), Math.max(0, moment - performance.now())); return () => clearTimeout(t); }, [moment]);
  return past;
}
