/** The projector: how to join, the top 10, and the bell curve. Nothing to press, and big enough to read from the back of a hall. */
import { useEffect, useLayoutEffect, useMemo } from "preact/hooks";
import { roundScore } from "../../shared/board.ts";
import { bottom, DEFAULTS } from "../../shared/settings.ts";
import { useLeft } from "./bits.tsx";
import { Board, Counts } from "./board.tsx";
import { Curve } from "./curve.tsx";
import { Stickers } from "./play.tsx";
import { Podium } from "./podium.tsx";
import { joinLink, Qr, shortLink } from "./qr.tsx";
import { SoundHint, useScreenSounds } from "./screen-sound.tsx";
import { play } from "./sound.ts";
import { applyTheme } from "./theme.ts";
import { Watcher } from "./watch.ts";

export function Screen({ code }: { code: string }) {
  const { room, rows, starts, closed, link } = useMemo(() => new Watcher(code, () => ({ t: "hello", as: "screen" })), [code]);
  const info = room.value, phase = info?.phase ?? "lobby", settings = info?.settings ?? DEFAULTS, list = rows.value;
  useLayoutEffect(() => applyTheme(settings), [settings]);
  useEffect(() => () => link.stop(), [link]);
  useScreenSounds(phase, info ? list : null);
  const finished = list.filter((r) => r.f).map(roundScore), max = bottom(settings.perRound), height = Math.max(46, (innerHeight - innerWidth * 0.075) / 10);
  const average = finished.length ? Math.round(finished.reduce((a, b) => a + b, 0) / finished.length) : 0;
  return (
    <div class="screen">
      <section class="how">
        <img src={import.meta.env.BASE_URL + "logo.webp"} width="640" height="640" alt="" />
        <h1 class="title">{settings.title}</h1>
        <Qr text={joinLink(code)} />
        <p class="address">{shortLink(code).split(/\/(.*)/).filter(Boolean).map((part, i) => <span key={part}>{i ? part : part + "/"}</span>)}</p>
        <p class="code">Room <b>{code}</b></p>
      </section>
      <section class="middle">
        {phase === "podium" ? <Podium rows={list} size={Math.round(innerWidth * 0.062)} />
          : phase === "countdown" ? <Big until={starts.value} round={info!.round} />
          : closed.value ? <h1>Waiting for the host to open the room</h1>
          : phase === "lobby" ? <><h1>{list.length ? <><b>{list.length}</b> in the room</> : "Scan the code to join"}</h1><Stickers rows={list} slots={27} /></>
          : <><h1>Round {info!.round}: top 10</h1><Board rows={list} of={settings.perRound} mode="round" height={height} first={10} /></>}
      </section>
      <section class="side-curve">
        <h1>Bell curve</h1>
        <Curve scores={finished} max={max} height={Math.round(innerHeight * 0.52)} big />
        {finished.length ? <p>The average is <b>{average}</b> of {max}</p> : <p>The curve grows as people finish.</p>}
        <Counts rows={list} />
      </section>
      <SoundHint />
      {link.state.value !== "on" && <p class="cut">{link.state.value === "lost" ? "Can't reach the game. Trying again…" : "Connecting…"}</p>}
    </div>
  );
}
function Big({ until, round }: { until: number; round: number }) {
  const n = Math.min(3, Math.ceil(useLeft(until) / 1000));
  useEffect(() => play(n ? "count" : "go"), [n]);
  return <div class="countdown"><p>Round {round}</p><b key={n}>{n || "Go"}</b></div>;
}
