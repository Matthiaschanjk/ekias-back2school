/** After a round: the score, the bell curve, the bag, the bands, and what everyone could have said. */
import { useEffect, useRef, useState } from "preact/hooks";
import type { ComponentChildren } from "preact";
import { betterThan, compareRows, placeOf, roundScore } from "../../shared/board.ts";
import type { Best, Got, RecapItem, Row, Team } from "../../shared/protocol.ts";
import { bands, bottom, type Settings } from "../../shared/settings.ts";
import { Art } from "./art.tsx";
import { Buddy, Num, place, plural, teamName } from "./bits.tsx";
import { Curve } from "./curve.tsx";
import type { Player } from "./player.ts";
import { whoWent } from "./story.ts";
import { calm } from "./theme.ts";

const EMOJI: Record<number, string> = { 0: "⬛", 10: "⬜", 15: "🟧", 30: "🟦", 60: "🟩", 85: "🟪", 100: "🟨" };
const BLANK: Got = { typed: "", name: "", pts: 0, ms: 0 };

/** Runs up to a number instead of showing it at once. Also when the host adds points later. */
function useCount(to: number, ms = 1_200) {
  const [shown, show] = useState(calm() ? to : 0), at = useRef(shown);
  useEffect(() => {
    if (calm()) { show(to); return; }
    const start = performance.now(), from = at.current;
    let frame = 0;
    const step = (t: number) => {
      const p = Math.min(1, Math.max(0, t - start) / ms);
      show((at.current = Math.round(from + (to - from) * (1 - (1 - p) ** 3))));
      if (p < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [to]);
  return shown;
}
const names = new Intl.ListFormat("en-GB");

export function Results({ player, settings }: { player: Player; settings: Settings }) {
  const max = bottom(settings.perRound), rows = [...player.rows.value.values()], id = player.me.value?.id, round = player.room.value?.round ?? 1;
  const got = player.got.value, mine = got.reduce((s, g) => s + g.pts, 0), recap = player.recap.value;
  const others = rows.filter((r) => r.f && r.id !== id).map(roundScore), scores = [...others, mine], better = betterThan(mine, scores);
  const open = recap?.open ?? true, waiting = open ? rows.filter((r) => !r.f && r.q.length) : [], shown = useCount(mine), best = player.best.value, row = rows.find((r) => r.id === id);
  const overall = round > 1 && row ? `${place(placeOf("overall", row, rows))} of ${rows.length} overall` : "", standing = better === null ? "First one out of the exam hall" : others.every((s) => s < mine) ? "Better than everyone else" : `Better than ${better}% of the room`;
  const [question, show] = useState<number | null>(null), [copied, setCopied] = useState(false);
  const copy = async () => {
    const squares = Array.from({ length: settings.perRound }, (_, i) => EMOJI[got[i]?.pts ?? 0]).join("");
    const text = `${settings.title}\nRound ${round}: ${mine} points, ${mine} cm deep\n${squares}\n${standing}`;
    try { await navigator.clipboard.writeText(text); }
    catch { const t = document.createElement("textarea"); t.value = text; document.body.append(t); t.select(); document.execCommand("copy"); t.remove(); }
    setCopied(true); setTimeout(() => setCopied(false), 2_500);
  };
  return (
    <div class="results">
      <header class="final"><p>Round {round}</p><h1><Num n={shown} /></h1><p>points, and {mine} cm deep</p></header>

      <section class="panel"><Curve scores={scores} mine={shown} max={max} /><h2 class="standing">{standing}</h2>{overall && <p class="soft">{overall}</p>}{waiting.length > 0 && <p class="soft">{waiting.length > 3 ? `${waiting.length} players are still in the bag` : `Waiting for ${names.format(waiting.sort(compareRows("round")).map((r) => r.n))}`}</p>}</section>

      <section class="panel"><h2>Your bag</h2><Lines got={Array.from({ length: settings.perRound }, (_, i) => got[i] ?? BLANK)} settings={settings} /></section>

      <section class="panel"><h2>Where you landed</h2>
        <ol class="bands">{bands(max).reverse().map((b) => <li key={b.name} class={mine >= b.from && mine <= b.to ? "mine" : ""} aria-current={mine >= b.from && mine <= b.to ? "true" : undefined}><span>{b.name}</span><b>{b.to === max ? `${b.from} and up` : `${b.from} to ${b.to}`}</b></li>)}</ol>
      </section>

      <Teams teams={player.teams.value} rows={rows} mine={player.me.value?.buddy} round={round} />

      <section class="panel"><h2>The questions</h2>
        <p class="soft">{open ? "The accepted answers unlock when the round is over." : "Tap a question to see every accepted answer."}</p>
        <ol class="recap">{recap?.items.map((x, i) => <li key={i}><button type="button" disabled={open} onClick={() => show(i)}><Said item={x} settings={settings} best={open ? undefined : best[i]} />{open && <Lock />}</button></li>)}</ol>
      </section>

      <button type="button" class="go big" onClick={copy}>{copied ? "Copied" : "Copy result"}</button>
      <p class="soft end">{open ? "You can watch the others on the Leaderboard." : "Waiting for the next round"}</p>
      {question !== null && recap && <Answers player={player} i={question} item={recap.items[question]} settings={settings} close={() => show(null)} />}
    </div>
  );
}

const Lock = () => <svg class="lock" viewBox="0 0 24 24" width="20" height="20" role="img" aria-label="Locked"><path d="M7 11V8a5 5 0 0 1 10 0v3" fill="none" stroke="currentColor" stroke-width="2.500" /><rect x="5" y="11" width="14" height="10" rx="2.500" fill="currentColor" /></svg>;

/** The teams, the leader first. Until the round is over they stand in line without a score, so the page doesn't jump when the scores arrive. */
function Teams({ teams, rows, mine, round }: { teams: Team[]; rows: Row[]; mine?: number; round: number }) {
  const list: { b: number; total?: number }[] = teams.length ? teams : [...new Set(rows.map((r) => r.b))].sort().map((b) => ({ b }));
  return (
    <section class="panel"><h2>Teams</h2>
      <ol class="bands teamlist">{list.map(({ b, total }, i) => <li key={b} class={b === mine ? "mine" : ""} aria-current={b === mine ? "true" : undefined}><i>{total === undefined ? "" : i + 1}</i><Buddy b={b} size={34} /><span>{teamName(b)}{b === mine && ", your team"}</span><b>{total ?? "–"}</b></li>)}</ol>
      <p class="soft">{teams.length ? `Points per player on average${round > 1 ? ", all rounds added up" : ""}.` : "The team scores come when the round is over."}</p>
    </section>
  );
}

/** Who went deepest on a question. */
function Deepest({ deep, mine }: { deep: NonNullable<Best["deep"]>; mine: number }) {
  if (mine >= deep.pts) return <small class="record">Nobody went deeper</small>;
  return <small class="record">Deepest: <b>{deep.name}</b> for {deep.pts}, by {whoWent(deep)}</small>;
}
/** One question with what someone answered. best: what the whole room made of it. */
export function Said({ item: x, settings, best }: { item: RecapItem; settings: Settings; best?: Best }) {
  return (
    <span class="said-line">
      <Art id={"t" + x.pts} size={34} label={settings.tiers[x.pts].name} />
      <span><small>{x.text}</small><b>{x.typed || "No answer"}</b>{x.same !== undefined && <small>{x.same ? plural(x.same, "other player", "other players") + " said this too" : "Nobody else said this"}</small>}{best?.deep && <Deepest deep={best.deep} mine={x.pts} />}</span>
      <em>{x.pts}</em>
    </span>
  );
}

/** Seven lines hanging into the bag, each as long as its points. */
function Lines({ got, settings }: { got: Got[]; settings: Settings }) {
  const box = useRef<HTMLDivElement>(null), [seen, see] = useState(false); // they come down once somebody has scrolled to them
  useEffect(() => { const watch = new IntersectionObserver(([e]) => { if (e.isIntersecting) { see(true); watch.disconnect(); } }, { threshold: 0.35 }); watch.observe(box.current!); return () => watch.disconnect(); }, []);
  return (
    <div ref={box} class={`lines${got.length > 12 ? " many" : ""}${seen ? "" : " waiting"}`} role="img" aria-label={got.map((g, i) => `Question ${i + 1}: ${g.pts}`).join(", ")}>
      {got.map((g, i) => <span key={i} style={{ "--long": g.pts * 1.5 + "px", "--tier": `var(--t${g.pts})`, "--i": i }}>{g.pts ? <><i /><Art id={"t" + g.pts} size={36} /><b title={settings.tiers[g.pts].name}>{g.pts}</b></> : <u />}</span>)}
    </div>
  );
}

function Dialog({ title, close, children }: { title: string; close: () => void; children: ComponentChildren }) {
  const box = useRef<HTMLDialogElement>(null);
  useEffect(() => { box.current?.showModal(); }, []);
  return <dialog ref={box} class="sheet" onClose={close} onClick={(e) => { if (e.target === box.current) box.current?.close(); }}><div class="inner"><header><h2>{title}</h2><button type="button" class="shut" aria-label="Close" onClick={() => box.current?.close()}>×</button></header>{children}</div></dialog>;
}

const FIRST = 40; // some questions have over 2,000 answers
function Answers({ player, i, item, settings, close }: { player: Player; i: number; item: RecapItem; settings: Settings; close: () => void }) {
  const [tiers, setTiers] = useState<Record<string, string[]> | null>(null), [find, setFind] = useState("");
  useEffect(() => { void player.ask({ t: "answers", i }).then((m) => setTiers(m.tiers ?? {})); }, [i]);
  const plain = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N}+#]/gu, ""), want = plain(find);
  const total = tiers ? Object.values(tiers).flat().length : 0;
  return (
    <Dialog title={item.text} close={close}>
      <input class="find" type="search" value={find} onInput={(e) => setFind(e.currentTarget.value)} placeholder={tiers ? `Search ${total.toLocaleString("en")} answers` : "Loading"} aria-label="Search the accepted answers" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck={false} />
      <div class="scroll">
        {tiers && [100, 85, 60, 30, 15, 10].map((p) => {
          const all = tiers[p] ?? [], match = want ? all.filter((a) => plain(a).includes(want)) : all;
          return match.length > 0 && <section key={p} class="tier" style={{ "--tier": `var(--t${p})` }}><h3><Art id={"t" + p} size={28} />{settings.tiers[p].name}<b>{p}</b></h3><p>{match.slice(0, FIRST).map((a) => <span key={a} class={a === item.name ? "own" : ""}>{a}</span>)}</p>{match.length > FIRST && <small>and {(match.length - FIRST).toLocaleString("en")} more. Search to find them.</small>}</section>;
        })}
        {tiers && want && !Object.values(tiers).flat().some((a) => plain(a).includes(want)) && <p class="soft">Nothing on the list matches "{find}".</p>}
      </div>
    </Dialog>
  );
}

/** Tapping a player after the round shows their answers. */
export function Sheet({ player, row, close }: { player: Player; row: Row; close: () => void }) {
  const [items, setItems] = useState<RecapItem[] | null | undefined>(undefined), settings = player.room.value!.settings;
  useEffect(() => { void player.ask({ t: "player", id: row.id }).then((m) => setItems(m.items)); }, [row.id]);
  return <Dialog title={`${row.n}, ${roundScore(row)} points`} close={close}><div class="scroll">{items === undefined ? <p class="soft">Loading</p> : items ? <ol class="recap">{items.map((x, i) => <li key={i}><Said item={{ ...x, same: undefined }} settings={settings} /></li>)}</ol> : <p class="soft">{row.n} didn't play this round.</p>}</div></Dialog>;
}
