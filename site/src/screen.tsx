/** The projector. One thing at a time, big enough to read from the back of a hall, and nothing to press. */
import { useEffect, useLayoutEffect, useMemo, useState } from "preact/hooks";
import { roundScore } from "../../shared/board.ts";
import type { Best, Row } from "../../shared/protocol.ts";
import { bottom, DEFAULTS } from "../../shared/settings.ts";
import { Art } from "./art.tsx";
import { Num, useLeft } from "./bits.tsx";
import { Board } from "./board.tsx";
import { Curve } from "./curve.tsx";
import { Stickers } from "./play.tsx";
import { Podium } from "./podium.tsx";
import { Address, joinLink, Qr } from "./qr.tsx";
import { SoundHint, useScreenSounds } from "./screen-sound.tsx";
import { play } from "./sound.ts";
import { applyTheme } from "./theme.ts";
import { Watcher } from "./watch.ts";
import "./screen.css";

const DIVE = 900; // milliseconds before the first question, the same as on the phones, so that the whole room falls into the bag together

export function Screen({ code }: { code: string }) {
  const { room, rows, best, starts, closed, link } = useMemo(() => new Watcher(code, () => ({ t: "hello", as: "screen" })), [code]);
  const info = room.value, phase = info?.phase ?? "lobby", settings = info?.settings ?? DEFAULTS, list = rows.value;
  useLayoutEffect(() => applyTheme(settings), [settings]);
  useEffect(() => () => link.stop(), [link]);
  useScreenSounds(phase, info ? list : null);
  const diving = usePast(phase === "countdown" ? starts.value - DIVE : 0), inside = phase === "open" || phase === "closed" || diving;
  const turn = useTurns(phase === "closed" ? ["round", ...(best.value.length ? ["best" as const] : []), ...(info!.round > 1 ? ["overall" as const] : [])] : ["round"]);
  const logo = <img class="badge" src={import.meta.env.BASE_URL + "logo.webp"} width="640" height="640" alt="" />;
  return (
    <div class={`screen show-${phase} turn-${turn} ${inside ? "inside" : "above"}`}>
      {(info || closed.value) && <Scene />}
      {phase === "countdown" ? <Big until={starts.value} round={info!.round} />
        : phase === "podium" ? <>{logo}<Podium rows={list} /></>
        : phase === "lobby" ? <>
          <JoinTag code={code} />
          <section class="crowd">
            <header>{logo}<div><h1 class="title">{settings.title}</h1><p class="code">Room <b>{code}</b></p></div></header>
            <Address code={code} />
            {closed.value ? <h2>Waiting for the host to open the room</h2> : <p class="heads"><b><Num n={list.length} /></b> in the room</p>}
            {list.length || closed.value ? <Stickers rows={list} /> : <p class="empty">Names pop up here</p>}
          </section></>
        : <>
          {turn !== "best" && <section class="join">{logo}<JoinTag code={code} /></section>}
          {turn === "best" ? <Rarest key="best" round={info!.round} items={best.value} />
            : <section class="race" key={turn}><h1>{turn === "overall" ? `After ${info!.round} rounds: top 10` : `Round ${info!.round}: ${phase === "closed" ? "the final top 10" : "top 10"}`}</h1><Board rows={list} of={settings.perRound} mode={turn} first={10} /></section>}
          {turn !== "best" && <Scores rows={list} max={bottom(settings.perRound)} over={phase === "closed"} />}</>}
      <SoundHint />
      {link.state.value !== "on" && <p class="cut">{link.state.value === "lost" ? "Can't reach the game. Trying again…" : "Connecting…"}</p>}
    </div>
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
const TEETH = "M0 0" + "l5 8l5 -8".repeat(20);
const JoinTag = ({ code }: { code: string }) => (
  <article class="join-tag">
    <svg class="cord" viewBox="0 0 40 60" aria-hidden="true"><path d="M20 60C4 42 36 20 20 0" /></svg>
    <h2>Scan to join</h2>
    <Qr text={joinLink(code)} />
    <Address code={code} />
    <svg class="teeth" viewBox="0 0 200 8" preserveAspectRatio="none" aria-hidden="true"><path d={TEETH} /></svg>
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
  const worst = items.map((x, i) => ({ i, pts: x.deep?.pts ?? 0 })).sort((a, b) => b.pts - a.pts).slice(7).map((x) => x.i), shown = items.filter((_, i) => !worst.includes(i));
  return (
    <section class="rarest">
      <h1>Round {round}: the rarest answers</h1>
      <ol style={{ "--rows": Math.max(5, shown.length) }}>{shown.map(({ text, deep }, i) => (
        <li key={text} style={{ "--i": i }}><Art id={"t" + (deep?.pts ?? 0)} /><p>{text}</p><b>{deep ? deep.name : "Nobody knew one"}</b>{deep && <><span>{deep.who[0]}{deep.n > 1 && ` +${deep.n - 1}`}</span><em>{deep.pts}</em></>}</li>
      ))}</ol>
    </section>
  );
}

function Big({ until, round }: { until: number; round: number }) {
  const n = Math.min(3, Math.ceil(useLeft(until) / 1000));
  useEffect(() => play(n ? "count" : "go"), [n]);
  return <div class="countdown"><p>Round {round}</p><b key={n}>{n || "Go"}</b></div>;
}

/** After a round the list takes turns with the rarest answers and, from the second round on, the standings so far. */
const TURNS = { round: 12_000, best: 16_000, overall: 12_000 };
function useTurns(names: (keyof typeof TURNS)[]) {
  const [at, set] = useState(0), now = names[at % names.length];
  useEffect(() => { if (names.length < 2) { set(0); return; } const t = setTimeout(() => set((n) => n + 1), TURNS[now]); return () => clearTimeout(t); }, [at, names.join()]);
  return now;
}
/** Turns true at a moment on this computer's own clock. 0 is never. */
function usePast(moment: number) {
  const [past, set] = useState(false);
  useEffect(() => { set(false); if (!moment) return; const t = setTimeout(() => set(true), Math.max(0, moment - performance.now())); return () => clearTimeout(t); }, [moment]);
  return past;
}
