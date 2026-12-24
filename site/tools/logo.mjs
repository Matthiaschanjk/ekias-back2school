// node site/tools/logo.mjs   Turns the original logo into the files the site uses: transparent corners, WebP, and page icons.
import sharp from "sharp";
const from = "Logo Bear.png", { data, info } = await sharp(from).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
const { width: w, height: h } = info, at = (x, y) => (y * w + x) * 4;
// The paper-white outside the badge, found by spreading inwards from the edges until the dark outline.
const pale = (i) => Math.min(data[i], data[i + 1], data[i + 2]) > 205 && Math.max(data[i], data[i + 1], data[i + 2]) - Math.min(data[i], data[i + 1], data[i + 2]) < 14;
const out = new Uint8Array(w * h), todo = [];
for (let i = 0; i < w; i++) todo.push([i, 0], [i, h - 1], [0, i], [w - 1, i]);
while (todo.length) { const [x, y] = todo.pop(); if (x < 0 || y < 0 || x >= w || y >= h || out[y * w + x] || !pale(at(x, y))) continue; out[y * w + x] = 1; todo.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]); }
const near = (x, y) => { for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (out[Math.min(h - 1, Math.max(0, y + dy)) * w + Math.min(w - 1, Math.max(0, x + dx))]) return true; return false; };
for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
  const i = at(x, y);
  if (out[y * w + x]) data[i + 3] = 0;
  else if (near(x, y)) { // the soft edge: how much of the white is mixed into the dark outline
    const light = (data[i] + data[i + 1] + data[i + 2]) / 3, a = Math.min(1, Math.max(0, (246 - light) / (246 - 45)));
    data[i + 3] = Math.round(255 * a); if (a > 0) for (let k = 0; k < 3; k++) data[i + k] = Math.min(255, Math.max(0, Math.round((data[i + k] - 246 * (1 - a)) / a)));
  }
}
// The artwork is cropped a little too tightly, which cuts the badge's outline flat on all four sides. A navy disc behind it, on a slightly larger canvas, makes the circle whole again.
const middle = 319.6, radius = 322.7, more = 8, size = w + 2 * more;
for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { // pale leftovers on and outside the outline would show up as specks
  const i = at(x, y);
  if (Math.hypot(x - middle, y - middle) > radius - 4 && Math.min(data[i], data[i + 1], data[i + 2]) > 70) data[i + 3] = 0;
}
const disc = Buffer.from(`<svg width="${size}" height="${size}"><circle cx="${middle + more}" cy="${middle + more}" r="${radius + 3}" fill="#0A1E3E"/></svg>`);
const badge = await sharp(disc).composite([{ input: await sharp(data, { raw: { width: w, height: h, channels: 4 } }).png().toBuffer(), left: more, top: more }]).png().toBuffer();
const clean = () => sharp(badge);
await clean().webp({ quality: 84, alphaQuality: 90, effort: 6 }).toFile("site/public/logo.webp");
await clean().resize(64, 64).png({ compressionLevel: 9, palette: true }).toFile("site/public/icon-64.png");
await clean().resize(192, 192).png({ compressionLevel: 9, palette: true }).toFile("site/public/icon-192.png");
await clean().resize(164, 164).extend({ top: 8, bottom: 8, left: 8, right: 8, background: "#FFDD96" }).flatten({ background: "#FFDD96" }).png({ palette: true }).toFile("site/public/icon-apple.png"); // iPhones fill see-through corners with black
