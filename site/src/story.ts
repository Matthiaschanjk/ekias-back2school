/** What there is to say about one question once a round is over, in the same words on the projector, the host page and the phones. */
import type { Best } from "../../shared/protocol.ts";
import { plural } from "./bits.tsx";

const names = new Intl.ListFormat("en-GB");
/** "Sam, Priya, Jun Hao and 4 others" */
export const whoWent = ({ who, n }: NonNullable<Best["deep"]>, most = 3) => names.format(n > most ? [...who.slice(0, most), plural(n - most, "other")] : who);

export type Tag = { title: string; name: string; pts: number; note: string };
/** The most common answer and the rarest. It's a single one when both are the same, and nothing at all when nobody knew one. hidden: count people instead of naming them. */
export function story({ top, deep, of, blank }: Best, hidden = false): { common?: Tag; rare?: Tag } {
  const players = plural(of, "player"), both = top?.name === deep?.name;
  if (!deep) return { common: { title: "The most common answer", name: "Nothing at all", pts: 0, note: `${blank} of ${players}` } };
  const title = !both ? "The most common answer" : top?.n === of - blank ? "Everyone who knew one said" : "The most common answer, and the rarest";
  return { common: top && { title, name: top.name, pts: top.pts, note: `${top.n} of ${players}` },
    rare: both ? undefined : { title: "The rarest answer", name: deep.name, pts: deep.pts, note: hidden ? plural(deep.n, "player") : `by ${whoWent(deep, 2)}` } };
}
