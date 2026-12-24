/**
 * npm run check:game             Plays a full game in real browsers: one host, a projector and three players. Pictures go to output/game/.
 * npm run check:game -- --live   The same on the published site.
 * Uses the room TEST and clears it. Locally it needs dev:server and dev:site running.
 */
import { mkdirSync, readFileSync, rmSync } from "node:fs";
import { chromium } from "playwright";

const live = process.argv.includes("--live"), SITE = live ? "https://matthiaschanjk.github.io/ekias-back2school/" : "http://localhost:5173/ekias-back2school/";
const PIN = /^TEST_PIN=(.+)$/m.exec(readFileSync(".dev.vars", "utf8"))[1].trim(), bank = new Map(JSON.parse(readFileSync("server/questions.json", "utf8")).map((q) => [q.category + q.text, q]));
const PHONE = { width: 375, height: 667 }, WIDE = { width: 1440, height: 900 }, DIR = "output/game";
const wait = (ms) => new Promise((r) => setTimeout(r, ms)), results = [], check = (ok, text) => results.push([!!ok, text]);
rmSync(DIR, { recursive: true, force: true }); mkdirSync(DIR, { recursive: true });

const browser = await chromium.launch(), trouble = [];
async function open(name, path, viewport, more = {}) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: viewport.width < 500 ? 2 : 1, permissions: live ? ["clipboard-read", "clipboard-write"] : [], ...more }), page = await context.newPage();
  page.on("pageerror", (e) => trouble.push(`${name}: ${e.message}`)); page.on("console", (m) => { if (m.type() === "error" && !/WebSocket/.test(m.text())) trouble.push(`${name}: ${m.text().slice(0, 160)}`); });
  await page.addInitScript(() => { const { start } = OscillatorNode.prototype; window.tones = 0; OscillatorNode.prototype.start = function (...at) { window.tones++; return start.apply(this, at); }; });
  let sockets = []; await page.routeWebSocket(/\/room\//, (ws) => { ws.connectToServer(); sockets.push(ws); });
  await page.goto(SITE + path);
  return { name, page, cut: () => { sockets.forEach((s) => s.close({ code: 3001, reason: "test" }).catch(() => {})); sockets = []; } };
}
/** Photographs a page, and looks for anything sticking out sideways or cut off. */
async function shot(who, what) {
  await who.page.screenshot({ path: `${DIR}/${what}-${who.name}.png` });
  const out = await who.page.evaluate(() => [...document.querySelectorAll("h1, h2, h3, p, button, input, .name, .tag, .ask, .result, .panel, .hud span, .counts")].filter((e) => {
    const r = e.getBoundingClientRect(), s = getComputedStyle(e);
    if (!r.width || s.visibility === "hidden" || e.closest("[aria-hidden=true], .away")) return false;
    return r.left < -1 || r.right > innerWidth + 1 || (e.scrollWidth > e.clientWidth + 2 && s.overflow !== "visible" && s.textOverflow !== "ellipsis" && e.tagName !== "INPUT");
  }).map((e) => `${e.tagName.toLowerCase()}.${e.className} "${(e.textContent ?? "").slice(0, 30)}"`).slice(0, 3));
  if (out.length) trouble.push(`${what}, ${who.name}: sticks out or is cut off: ${out.join("; ")}`);
}
/** The projector in the shapes it may meet in a hall, besides its usual one. */
async function projector(what) {
  await shot(screen, what);
  for (const [width, height] of [[1024, 768], [1920, 1080]]) { await screen.page.setViewportSize({ width, height }); await wait(900); await shot({ ...screen, name: `projector-${width}x${height}` }, what); }
  await screen.page.setViewportSize(WIDE);
}
const text = (who, selector) => who.page.textContent(selector), press = (who, name, where = "") => who.page.click(`${where} button:text-is("${name}")`.trim());

const host = await open("host", "#/host/TEST", WIDE);
await host.page.fill('input[type="password"]', PIN); await press(host, "Open the room"); await host.page.waitForSelector(".run");
if (await host.page.isVisible('button:text-is("End round")')) { await press(host, "End round"); await press(host, "End it for everyone?"); await wait(800); }
await press(host, "New game"); await press(host, "Clear all players and scores?"); await wait(600);
await press(host, "Settings"); await press(host, "Restore the original settings"); await press(host, "Go back to the originals?"); await wait(400); await host.page.fill('.settings input[type="number"]', "14"); await press(host, "Save"); await wait(500); await press(host, "Run the game"); // a shorter clock, so this takes about a minute
const screen = await open("projector", "#/screen/TEST", WIDE), ann = await open("phone", "#/TEST", PHONE, { hasTouch: true, isMobile: true }), ben = await open("wide", "#/TEST", WIDE), cat = await open("calm", "#/TEST", PHONE, { reducedMotion: "reduce" });
const players = [[ann, "Sam"], [ben, "Sam"], [cat, "Catherine Lim XL"]];
for (const [p] of players) await p.page.waitForSelector(".join"); await wait(900); await shot(ann, "01-join"); await shot(ben, "01-join"); await ann.page.setViewportSize({ width: 375, height: 340 }); await wait(300); await shot(ann, "01-join-keyboard"); await ann.page.setViewportSize({ width: 375, height: 553 }); await wait(300); await shot(ann, "01-join-small"); await ann.page.setViewportSize(PHONE);
const picked = (p, name) => p.page.getAttribute(`.choice button:text-is("${name}")`, "aria-pressed").then((x) => x === "true"), silent = (await Promise.all(players.map(([p]) => picked(p, "Off")))).every(Boolean); await press(ann, "On", ".choice");
for (const [i, [p, name]] of players.entries()) { await p.page.fill(".field input", name); await p.page.click(`.join fieldset label:nth-of-type(${i + 2})`); await press(p, "Jump in"); await p.page.waitForSelector(".lobby"); }
check((await text(ben, ".lobby h1")).startsWith("Sam 2"), "a name that is taken gets a number"); await wait(900);
for (const p of [ann, ben, host]) await shot(p, "02-lobby"); await projector("02-lobby");
await press(host, "Hide names on the projector"); await wait(600); check(!/Sam|Catherine/.test(await text(screen, ".stickers")) && /Sam/.test(await text(ann, ".stickers")), "the host can hide the names on the projector, while the phones still show them"); await shot(screen, "03-names-hidden");
await press(host, "Show names on the projector"); await press(host, "Lock the room"); const late = await open("late", "#/TEST", PHONE); await late.page.waitForSelector(".panel p:text('locked the room')", { timeout: 6_000 }).catch(() => {}); cat.cut(); await wait(2_500);
const outside = await late.page.isVisible(".panel p:text('locked the room')"), inside = await cat.page.isVisible(".lobby"); await shot(late, "03-locked"); await shot(screen, "03-locked"); await press(host, "Unlock the room");
check(outside && inside && (await late.page.waitForSelector(".join", { timeout: 5_000 }).then(() => true, () => false)), "a locked room keeps new players out but lets a dropped phone back in, and unlocking it lets the others in at once"); await late.page.context().close();

const seen = new Map(players.map(([p]) => [p, []])), scores = new Map(players.map(([p]) => [p, 0]));
/** One player's whole round. plan: the points to go for on each question; 0 lets the time run out. */
async function play(p, plan, extra = {}) {
  for (const [i, points] of plan.entries()) {
    await p.page.waitForFunction((n) => document.querySelector(".ask") && document.querySelector(".hud").textContent.includes(`Question ${n} of`), i + 1, { timeout: 60_000 });
    const q = bank.get((await text(p, ".category")) + (await text(p, ".ask h1"))); seen.get(p).push(q.text);
    await wait(400); await extra[i]?.question?.(q);
    await wait(2_750);
    if (points) {
      const [answer] = q.tiers[points]?.[0] ?? q.tiers[60][0], worth = q.tiers[points]?.length ? points : 60; scores.set(p, scores.get(p) + worth);
      await extra[i]?.typing?.(q);
      await p.page.fill(".bar input", answer); await p.page.press(".bar input", "Enter"); if (extra[i]?.drop) await extra[i].drop();
    }
    await p.page.waitForSelector(".result", { timeout: 60_000 }); await wait(350); await extra[i]?.card?.(); await p.page.click(".result .go");
  }
  await p.page.waitForSelector(".results", { timeout: 20_000 });
}
await press(host, "Start round"); await wait(1_300); for (const p of [ann, ben, screen]) await shot(p, "03-countdown");
const typo = (q) => { const w = q.tiers[10].flat().find((n) => n.length > 6 && /^[a-z]+$/i.test(n)); return w ? w.slice(0, 2) + w.slice(3) : null; };
let before = 0, after = 0, looked; const hasLooked = new Promise((r) => { looked = r; }); // the last player waits on the last question until the first one's locked results were seen
await Promise.all([
  play(ann, [60, 100, 10, 30, 15, 85, 60], {
    0: { question: () => shot(ann, "04-question"), typing: async (q) => {
      await ann.page.fill(".bar input", "zzyzx"); await press(ann, "Drop it", ".bar"); await wait(500); check((await text(ann, ".reply"))?.includes("Not on our list. Try again."), "a wrong guess says so, and costs nothing"); await shot(ann, "05-wrong");
      const slip = typo(q); if (slip) { await ann.page.fill(".bar input", slip); await press(ann, "Drop it", ".bar"); await wait(500); if (await ann.page.isVisible(".reply.hint")) { check((await ann.page.inputValue(".bar input")) !== slip, "a near miss puts the suggestion in the answer box"); await shot(ann, "06-suggestion"); } }
    } },
    1: { drop: async () => { for (const [i, ms] of [500, 700, 700, 700].entries()) { await wait(ms); await shot(ann, `07-drop-${i + 1}`); } }, card: () => shot(ann, "08-card") },
    3: { question: async () => { await ann.page.setViewportSize({ width: 375, height: 350 }); await wait(300); await shot(ann, "09-keyboard"); await ann.page.setViewportSize(PHONE); await ann.page.click('.tabs [role="tab"]:nth-child(2)'); await wait(700); await shot(ann, "10-leaderboard"); await ann.page.click('.tabs [role="tab"]:nth-child(1)'); await shot(screen, "10-leaderboard"); await shot(host, "10-running"); } },
  }).then(async () => {
    await wait(1_300); const others = await ann.page.isVisible('.soft:text-matches("still in the bag|Waiting for (?!the next round)")'), locked = await ann.page.isDisabled(".recap li button");
    check(others && locked, `the accepted answers are locked while others are still playing (${others ? "others are" : "nobody else was playing any more"}, ${locked ? "locked" : "OPEN"})`); await shot(ann, "11-results-locked"); looked();
  }),
  play(ben, [15, 85, 30, 60, 10, 100, 30], { 0: { question: () => shot(ben, "04-question"), typing: async () => { await wait(3_000); const [bar, left] = await ben.page.evaluate(() => [new DOMMatrix(getComputedStyle(document.querySelector(".drain i")).transform).a, parseInt(document.querySelector(".ring").getAttribute("aria-label"))]); check(Math.abs(bar - left / 14) < 0.1, `the time bar keeps pace with the clock: ${left} of 14 s left, ${Math.round(bar * 100)}% of the bar`); } }, 1: { drop: async () => { await wait(1_700); await shot(ben, "07-drop"); }, card: () => shot(ben, "08-card") } }),
  play(cat, [10, 60, 0, 15, 30, 10, 60], { 0: { drop: async () => { await wait(350); await shot(cat, "07-quick-fade"); } }, 2: { card: () => shot(cat, "08-miss") }, 6: { typing: () => Promise.race([hasLooked, wait(9_000)]) },
    4: { question: async () => { const at = await text(cat, ".ask h1"), left = async () => Number(((await cat.page.getAttribute(".ring", "aria-label")) ?? "").split(" ")[0]); await wait(3_500); before = await left(); cat.cut(); await wait(150); await shot(cat, "12-reconnecting"); await wait(2_500); after = await left(); check((await text(cat, ".ask h1")) === at && after < before && after >= before - 5, `a dropped phone is back on the same question with the time that is left (${before} s, then ${after} s)`); } } }),
]);
await wait(1_600);
for (const [p, name] of players) check(Number(await text(p, ".final h1")) === scores.get(p), `${name} on ${p.name} ends on ${scores.get(p)} points, as the answers say`);
const tones = await Promise.all(players.map(([p]) => p.page.evaluate(() => window.tones))); check(silent && tones[0] > 50 && !tones[1] && !tones[2], `the sound starts off, and only the phone that picked On on the join page plays any (${tones.join(", ")} tones)`);
check(new Set([...seen.values()].map((s) => s.join())).size === 1 && new Set(seen.get(ann)).size === 7, "all three got the same 7 questions in the same order");
await shot(ann, "13-results"); await shot(ben, "13-results"); await ann.page.setViewportSize({ width: 375, height: 2_050 }); await wait(900); await shot(ann, "14-results-whole"); await ann.page.setViewportSize(PHONE);
check(/^(Better than \d+% of the room|Better than everyone else|First one out of the exam hall)$/.test(await text(ann, ".standing")), `the bell curve says: ${await text(ann, ".standing")}`);
await ann.page.click(".recap li:nth-child(2) button"); await ann.page.waitForSelector(".tier"); await wait(400); await shot(ann, "15-answers"); await ann.page.fill(".find", "a"); await wait(200); await shot(ann, "16-search"); await ann.page.click(".sheet .shut");
await ben.page.click(".rows li button"); await ben.page.waitForSelector(".sheet .said-line"); await wait(400); check((await ben.page.locator(".sheet .said-line").count()) === 7, "tapping a player shows their seven answers"); await shot(ben, "17-player"); await ben.page.click(".sheet .shut");
await ann.page.evaluate(() => { window.copied = ""; navigator.clipboard.writeText = async (t) => { window.copied = t; }; }); await press(ann, "Copy result"); const copied = await ann.page.evaluate(() => window.copied), mine = seen.get(ann).map((t) => [...bank.values()].find((q) => q.text === t));
check([...copied.matchAll(/[⬛⬜🟧🟦🟩🟪🟨]/gu)].length === 7 && !mine.some((q) => copied.includes(q.text)), "the copied result has seven squares and gives nothing away: " + copied.replaceAll("\n", " / "));
await ann.page.click('.tabs [role="tab"]:nth-child(2)'); await wait(500); await shot(ann, "18-leaderboard-after"); await projector("18-round-over"); await shot(host, "18-round-over");
const order = async (p) => (await p.page.locator(".rows li").evaluateAll((l) => l.map((e) => [e.style.transform, e.querySelector(".name").textContent]).sort((a, b) => parseFloat(a[0].slice(11)) - parseFloat(b[0].slice(11))).map((x) => x[1]))).join();
check(new Set([await order(ann), await order(ben), await order(screen)]).size === 1, "phone, computer and projector show the same order");

const go = async (name) => { await press(host, name); await wait(750); }, title = () => text(screen, ".reveal h1"); // two taps in quick succession count as one
await go("Reveal the answers"); await wait(3_200); check((await title()) === seen.get(ann)[0] && (await text(screen, ".rare em")) === "60" && (await text(screen, ".rare p span")) === "by Sam", "going through the answers starts with question 1, and shows the rarest answer and who gave it"); await projector("18-reveal"); await shot(host, "18-reveal");
for (let i = 1; i < 7; i++) await go("Next question"); const last = await title(); await go("Back"); const back = await title(); await go("Next question"); check(last === seen.get(ann)[6] && back === seen.get(ann)[5], "the host's buttons go forward and back through all seven");
await go("Finish"); await wait(1_500); const teams = await screen.page.locator(".teams li b").allTextContents(); check(teams.join() === [ann, ben, cat].map((p) => scores.get(p)).join(), `then come the team scores: ${teams.join(", ")}`); await projector("18-teams");
await ann.page.click('.tabs [role="tab"]:nth-child(1)'); await ann.page.locator(".teamlist").scrollIntoViewIfNeeded(); check((await text(ann, ".teamlist .mine b")) === String(scores.get(ann)), "a phone shows the team scores too, with its own team marked"); await shot(ann, "18-teams");

const first = [...seen.get(ann)]; await press(host, "Next round"); await ann.page.waitForSelector(".ask", { timeout: 15_000 }); await wait(3_400);
check(!first.includes(await text(ann, ".ask h1")), "the second round has a different question"); const q = bank.get((await text(ann, ".category")) + (await text(ann, ".ask h1"))); await ann.page.fill(".bar input", q.tiers[60][0][0]); await ann.page.press(".bar input", "Enter"); await ann.page.waitForSelector(".result"); await wait(300);
await press(host, "End round"); await press(host, "End it for everyone?"); await ann.page.waitForTimeout(500); await ann.page.click(".result .go"); await ann.page.waitForSelector(".results"); await press(host, "Show the podium"); await ann.page.waitForSelector(".podium"); await wait(5_000); // third, second and first come up in turn, and then the best team
for (const p of [ann, ben]) await shot(p, "19-podium"); await projector("19-podium"); const top = [...scores.entries()].map(([p, s]) => s + (p === ann ? 60 : 0)).sort((a, b) => b - a)[0]; check((await text(ann, ".p1 .step span")) === String(top), `scores add up across rounds: the winner has ${top}`); check((await text(screen, ".best-team")).includes(`${top} a player`), "and the projector's podium names the best team");
await press(host, "New game"); await press(host, "Clear all players and scores?"); await press(host, "Settings"); await press(host, "Restore the original settings"); await press(host, "Go back to the originals?"); await ann.page.waitForSelector(".join"); await wait(900); await shot(ann, "20-new-game"); check((await ann.page.inputValue(".field input")) === "Sam" && (await picked(ann, "On")), "after a new game the phone remembers the name, and that the sound is on");
check(!trouble.length, trouble.length ? "problems on the pages:\n        " + [...new Set(trouble)].join("\n        ") : "no errors, and nothing sticks out or is cut off");
for (const [ok, what] of results) console.log(`${ok ? "PASS" : "FAIL"}  ${what}`);
await browser.close(); process.exit(results.every(([ok]) => ok) ? 0 : 1);
