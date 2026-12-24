import { encode } from "uqr";
import { Fragment } from "preact";

/** The link players open. #/EKEA can be left out when people type it, because that is the room you get without one. */
export const joinLink = (code: string) => `${location.origin}${import.meta.env.BASE_URL}#/${code}`;
export const shortLink = (code: string) => (location.host + import.meta.env.BASE_URL).replace(/\/$/, "") + (code === "EKEA" ? "" : `/#/${code}`);

/** The address as people type it. It only breaks before a dot or after a slash, never at the hyphen, which would look like a split word. */
export const Address = ({ code }: { code: string }) => <p class="address">{shortLink(code).match(/^[^./]+\/?|\.[^/]*\/|[^/]+\/?/g)!.map((part, i) => <Fragment key={i}>{i > 0 && <wbr />}<span>{part}</span></Fragment>)}</p>;

export function Qr({ text }: { text: string }) {
  const { data, size } = encode(text, { ecc: "M", border: 0 }); // the card it sits on leaves the light margin that cameras need
  const squares = data.flatMap((row, y) => row.map((dark, x) => (dark ? `M${x} ${y}h1v1h-1z` : ""))).join("");
  return <svg class="qr" viewBox={`0 0 ${size} ${size}`} shape-rendering="crispEdges" role="img" aria-label={`QR code for ${text}`}><path d={squares} fill="#000" /></svg>;
}
