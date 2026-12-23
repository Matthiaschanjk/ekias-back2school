/** After the last round: the top three overall. */
import { compareRows, totalScore } from "../../shared/board.ts";
import type { Row } from "../../shared/protocol.ts";
import { Art } from "./art.tsx";
import { Buddy, place } from "./bits.tsx";

export function Podium({ rows, me, size = 74 }: { rows: Row[]; me?: string; size?: number }) {
  const list = [...rows].sort(compareRows("overall")), mine = list.findIndex((r) => r.id === me);
  return (
    <div class="podium">
      <h1>Top of the class</h1>
      {mine > 2 && <p class="own">You came {place(mine + 1)} of {list.length}, with {totalScore(list[mine])} points</p>}
      <ol>{[1, 0, 2].map((i) => list[i] && <li key={i} class={"place p" + (i + 1)}><Buddy b={list[i].b} size={i ? size : size * 1.25} /><b class="name">{list[i].n}</b><div class="step"><b>{i + 1}</b><span>{totalScore(list[i])}</span></div></li>)}</ol>
      {[...Array(9)].map((_, i) => <span key={i} class="glint" style={{ left: 6 + ((i * 37) % 88) + "%", top: 8 + ((i * 53) % 48) + "%", "--late": i * 0.35 + "s" }}><Art id="sparkle" size={14 + (i % 3) * 8} /></span>)}
    </div>
  );
}
