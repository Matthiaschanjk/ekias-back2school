/** The leaderboard: on phones, on the projector and on the host page. */
import { useLayoutEffect, useRef, useState } from "preact/hooks";
import { compareRows, scoreIn, type Mode } from "../../shared/board.ts";
import type { Row } from "../../shared/protocol.ts";
import { Buddy, nameClass, Num, Squares } from "./bits.tsx";

type Props = { rows: Row[]; of: number; mode: Mode; me?: string; first?: number; onPick?: (row: Row) => void };
const ROW = 58; // pixels, on phones; the projector sets its own in CSS

const Line = ({ row, rank, of, mode, mine, onPick }: { row: Row; rank: number; of: number; mode: Mode; mine: boolean; onPick?: (row: Row) => void }) => {
  const score = scoreIn(mode, row), look = `line${mine ? " mine" : ""}${rank === 1 && score ? " first" : ""}`;
  const inside = <><b class="rank">{rank}</b><Buddy b={row.b} /><span class="who"><span class={nameClass(row.n)}>{row.n}</span><Squares q={row.q} of={of} /></span><b class="points" key={score}><Num n={score} /></b></>;
  return onPick ? <button type="button" class={look} onClick={() => onPick(row)}>{inside}</button> : <div class={look}>{inside}</div>;
};

/** Whoever has just moved up slides over the others, not under them. */
function useClimbers(ids: string[]) {
  const last = useRef({ key: "", ids: [] as string[], up: new Set<string>() }), key = ids.join();
  if (last.current.key !== key) { const was = new Map(last.current.ids.map((id, i) => [id, i])); last.current = { key, ids, up: new Set(ids.filter((id, i) => i < (was.get(id) ?? 0))) }; }
  return last.current.up;
}

/** first: show only the best so many. As many again wait out of sight below them, so that a row that drops out or climbs in slides past the edge. */
export function Board({ rows, of, mode, me, first, onPick }: Props) {
  const list = [...rows].sort(compareRows(mode)), shown = first ? list.slice(0, first * 2) : list, mine = list.findIndex((r) => r.id === me);
  const box = useRef<HTMLDivElement>(null), [away, setAway] = useState(false), up = useClimbers(list.map((r) => r.id));
  const look = () => { const el = box.current; if (el) setAway(mine >= 0 && ((mine + 1) * ROW > el.scrollTop + el.clientHeight + 4 || (mine + 0.5) * ROW < el.scrollTop)); };
  useLayoutEffect(look);
  return (
    <div class="board">
      <div class="rows" ref={box} onScroll={look}>
        {/* Every row has a fixed place and slides there when the order changes. */}
        <ol style={first ? undefined : { height: shown.length * ROW }}>
          {shown.map((r, i) => ({ r, i })).sort((a, b) => (a.r.id < b.r.id ? -1 : 1)).map(({ r, i }) => (
            <li key={r.id} style={{ height: first ? undefined : ROW, transform: `translateY(${i * 100}%)`, zIndex: up.has(r.id) ? 1 : undefined, "--rank": i }} aria-hidden={first && i >= first ? "true" : undefined}><Line row={r} rank={i + 1} of={of} mode={mode} mine={r.id === me} onPick={onPick} /></li>
          ))}
        </ol>
      </div>
      {away && !first && list[mine] && <div class="pinned"><Line row={list[mine]} rank={mine + 1} of={of} mode={mode} mine onPick={onPick} /></div>}
    </div>
  );
}

/** over: the round has ended, so whoever hasn't finished has left. */
export function Counts({ rows, over = false }: { rows: Row[]; over?: boolean }) {
  const finished = rows.filter((r) => r.f).length, playing = rows.filter((r) => !r.f && r.q.length).length;
  return <p class="counts">{over ? <><b><Num n={finished} /></b> finished</> : finished || playing ? <><b><Num n={playing} /></b> playing, <b><Num n={finished} /></b> finished</> : <><b><Num n={rows.length} /></b> in the room</>}</p>;
}
export const ModeSwitch = ({ mode, set }: { mode: Mode; set: (m: Mode) => void }) => (
  <div class="switch" role="group" aria-label="Which score to show">
    {(["round", "overall"] as const).map((m) => <button key={m} type="button" aria-pressed={mode === m} onClick={() => set(m)}>{m === "round" ? "This round" : "Overall"}</button>)}
  </div>
);
