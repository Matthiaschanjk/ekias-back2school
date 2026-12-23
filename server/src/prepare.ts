/**
 * Makes one question ready to check answers against, with the rules in game-rules.ts exactly as they are.
 *
 * Looking for "did you mean" there compares a wrong guess with every name, up to 3,500 of them. That costs about
 * 4 ms, and 150 wrong guesses at once would keep everyone waiting for half a second. So this hands the rules only
 * the names that could possibly be close enough: two edits can change at most four of the letters a name contains.
 */
import { buildIndex, check, type Question } from "./game-rules.ts";

export type Checker = (typed: string) => ReturnType<typeof check>;
type Index = ReturnType<typeof buildIndex>["index"];

/** One bit for each letter that occurs. */
function letters(s: string) {
  let bits = 0;
  for (let i = 0; i < s.length; i++) bits |= 1 << (s.charCodeAt(i) & 31);
  return bits;
}
function count(bits: number) {
  let n = 0;
  for (; bits; n++) bits &= bits - 1;
  return n;
}

export function prepare(q: Question): Checker {
  const { index, ignore, starts } = buildIndex(q);
  const names = [...index], has = Int32Array.from(names, ([name]) => letters(name));
  let asked: number[] = [];
  // check() first looks up the exact spellings of a guess and only then goes through all names, in this order.
  const close = {
    get(key: string) { asked.push(letters(key)); return index.get(key); },
    *[Symbol.iterator]() {
      const wanted = [...new Set(asked)];
      for (let i = 0; i < names.length; i++) if (wanted.some((w) => count(w ^ has[i]) <= 4)) yield names[i];
    },
  } as unknown as Index;
  return (typed) => { asked = []; return check(typed, { index: close, ignore, starts }); };
}
