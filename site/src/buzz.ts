import { calm } from "./theme.ts";

/** A short buzz in the hand: feedback that doesn't add to the noise in a full hall. Android only; iPhones don't offer it to websites. */
export function buzz(pattern: number | number[]) { if (!calm()) try { navigator.vibrate?.(pattern); } catch { /* not allowed, so it stays still */ } }
