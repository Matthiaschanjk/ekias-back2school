import { encode } from "uqr";

/** The link players open. #/EKEA can be left out when people type it, because that is the room you get without one. */
export const joinLink = (code: string) => `${location.origin}${import.meta.env.BASE_URL}#/${code}`;
export const shortLink = (code: string) => (location.host + import.meta.env.BASE_URL).replace(/\/$/, "") + (code === "EKEA" ? "" : `/#/${code}`);

export function Qr({ text }: { text: string }) {
  const { data, size } = encode(text, { ecc: "M", border: 3 });
  const squares = data.flatMap((row, y) => row.map((dark, x) => (dark ? `M${x} ${y}h1v1h-1z` : ""))).join("");
  return <svg class="qr" viewBox={`0 0 ${size} ${size}`} shape-rendering="crispEdges" role="img" aria-label={`QR code for ${text}`}><path d={`M0 0h${size}v${size}h-${size}z`} fill="#fff" /><path d={squares} fill="#000" /></svg>;
}
