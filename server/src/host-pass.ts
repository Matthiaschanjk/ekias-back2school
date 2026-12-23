/**
 * The host types the PIN once. After that their browser holds a pass for that one room, so a refresh doesn't ask again.
 * The pass is made from the PIN, so changing the PIN cancels every pass, and nothing has to be stored.
 */
const bytes = (s: string) => new TextEncoder().encode(s);

export async function hostPass(pin: string, code: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", bytes(pin), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signed = new Uint8Array(await crypto.subtle.sign("HMAC", key, bytes(`EKIAS host pass for ${code}`)));
  return Array.from(signed, (b) => b.toString(16).padStart(2, "0")).join("");
}
export const isHostPass = async (pass: string, pin: string, code: string) => sameText(pass, await hostPass(pin, code));

/** Compares every character, so the time it takes says nothing about how much was right. */
export function sameText(a: string, b: string): boolean {
  const x = bytes(a), y = bytes(b);
  let different = x.length ^ y.length;
  for (let i = 0; i < y.length; i++) different |= (x[i] ?? 0) ^ y[i];
  return different === 0;
}
