/** Every kind of slip a thumb makes: missing, extra, wrong and swapped letters, up to three of them. */
export function typos(name: string, random: () => number): string {
  let s = name;
  for (let n = 1 + Math.floor(random() * 3); n > 0; n--) {
    const i = Math.floor(random() * s.length), c = "abcdefghijklmnopqrstuvwxyz0 "[Math.floor(random() * 28)];
    s = [s.slice(0, i) + s.slice(i + 1), s.slice(0, i) + c + s.slice(i), s.slice(0, i) + c + s.slice(i + 1), s.slice(0, i) + (s[i + 1] ?? "") + (s[i] ?? "") + s.slice(i + 2)][Math.floor(random() * 4)];
  }
  return s;
}
