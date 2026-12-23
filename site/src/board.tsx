/** The leaderboard: on phones, on the projector and on the host page. */
import { useLayoutEffect, useRef, useState } from "preact/hooks";
import { compareRows, scoreIn, type Mode } from "../../shared/board.ts";
import type { Row } from "../../shared/protocol.ts";
import { Buddy, nameClass, Num, Squares } from "./bits.tsx";

type Props = { rows: Row[]; of: number; mode: Mode; me?: string; height?: number; first?: number; onPick?: (row: Row) => void };

const Line = ({ row, rank, of, mode, mine, onPick }: { row: Row; rank: number; of: number; mode: Mode; mine: boolean; onPick?: (row: Row) => void }) => {
  const inside = <><b class="rank">{rank}</b><Buddy b={row.b} /><span class="who"><span class={nameClass(row.n)}>{row.n}</span><Squares q={row.q} of={of} /></span><b class="points"><Num n={scoreIn(mode, row)} /></b></>;
  return onPick ? <button type="button" class={mine ? "line mine" : "line"} onClick={() => onPick(row)}>{inside}</button> : <div class={mine ? "line mine" : "line"}>{inside}</div>;
};

export function Board({ rows, of, mode, me, height = 58, first, onPick }: Props) {
  const list = [...rows].sort(compareRows(mode)), shown = first ? list.slice(0, first) : list, mine = list.findIndex((r) => r.id === me);
  const box = useRef<HTMLDivElement>(null), [away, setAway] = useState(false);
  const look = () => { const el = box.current; if (el) setAway(mine >= 0 && ((mine + 1) * height > el.scrollTop + el.clientHeight + 4 || (mine + 0.5) * height < el.scrollTop)); };
  useLayoutEffect(look);
  return (
    <div class="board">
      <div class="rows" ref={box} onScroll={look}>
        {/* Every row has a fixed place and slides there when the order changes. */}
        <ol style={{ height: shown.length * height }}>
          {shown.map((r, i) => ({ r, i })).sort((a, b) => (a.r.id < b.r.id ? -1 : 1)).map(({ r, i }) => (
            <li key={r.id} style={{ height, transform: `translateY(${i * height}px)` }}><Line row={r} rank={i + 1} of={of} mode={mode} mine={r.id === me} onPick={onPick} /></li>
          ))}
        </ol>
      </div>
      {away && !first && list[mine] && <div class="pinned" style={{ height }}><Line row={list[mine]} rank={mine + 1} of={of} mode={mode} mine onPick={onPick} /></div>}
    </div>
  );
}

export function Counts({ rows }: { rows: Row[] }) {
  const finished = rows.filter((r) => r.f).length, playing = rows.filter((r) => !r.f && r.q.length).length;
  return <p class="counts">{finished || playing ? <><b><Num n={playing} /></b> playing, <b><Num n={finished} /></b> finished</> : <><b><Num n={rows.length} /></b> in the room</>}</p>;
}
export const ModeSwitch = ({ mode, set }: { mode: Mode; set: (m: Mode) => void }) => (
  <div class="switch" role="group" aria-label="Which score to show">
    {(["round", "overall"] as const).map((m) => <button key={m} type="button" aria-pressed={mode === m} onClick={() => set(m)}>{m === "round" ? "This round" : "Overall"}</button>)}
  </div>
);
