/** After the last round: the top three overall. They come up in turn, third place first, in time with the drum roll and the fanfare in sound.ts. */
import { compareRows, totalScore } from "../../shared/board.ts";
import type { Row, Team } from "../../shared/protocol.ts";
import { Art } from "./art.tsx";
import { Buddy, Name, place, teamName } from "./bits.tsx";

/** Clear of the title, the logo and the faces, on phones and on the projector. In percent. */
const GLINTS = [[5, 47], [20, 36], [33, 29], [42, 41], [58, 30], [68, 38], [80, 30], [94, 44]];

export function Podium({ rows, me, team }: { rows: Row[]; me?: string; team?: Team }) {
  const list = [...rows].sort(compareRows("overall")), mine = list.findIndex((r) => r.id === me);
  return (
    <div class="podium">
      <h1>Top of the class</h1>
      {mine > 2 && <p class="own">You came {place(mine + 1)} of {list.length}, with {totalScore(list[mine])} points</p>}
      {team && <p class="winners">{list[mine]?.b === team.b ? `Your team wins: ${teamName(team.b)}` : `${teamName(team.b)} is the best team`}, with {team.total} points a player</p>}
      <ol>{[1, 0, 2].map((i) => list[i] && <li key={i} class={"place p" + (i + 1)}><Buddy b={list[i].b} /><Name n={list[i].n} /><div class="step"><b>{i + 1}</b><span>{totalScore(list[i])}</span></div></li>)}</ol>
      {GLINTS.map(([x, y], i) => <span key={i} class="glint" style={{ left: x + "%", top: y + "%", "--late": i * 0.08 + "s", "--big": 0.65 + (i % 3) * 0.35 }}><Art id="sparkle" /></span>)}
    </div>
  );
}
