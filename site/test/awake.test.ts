import { afterEach, beforeEach, expect, test, vi } from "vitest";

/** Stands in for a browser's screen lock. Like an iPhone it wants a tap before the first one, and like every browser it lets go when the page is hidden. */
class Browser {
  tapped = false; visible = true; refuses = false; held = 0; asked = 0;
  #on = new Map<string, (() => void)[]>(); #release: (() => void)[] = [];
  listen = (what: string, f: () => void) => void this.#on.set(what, [...(this.#on.get(what) ?? []), f]);
  #tell = async (what: string) => { for (const f of this.#on.get(what) ?? []) f(); await vi.advanceTimersByTimeAsync(0); };
  tap = () => { this.tapped = true; return this.#tell("click"); };
  hide = () => { this.visible = false; for (const f of this.#release.splice(0)) f(); return this.#tell("visibilitychange"); };
  show = () => { this.visible = true; return this.#tell("visibilitychange"); };
  request = async () => {
    this.asked++;
    if (!this.tapped || !this.visible || this.refuses) throw new DOMException("Permission was denied", "NotAllowedError");
    let gone: (() => void)[] = []; this.held++;
    const release = () => { if (gone.length) { this.held--; const all = gone; gone = []; for (const f of all) f(); } };
    this.#release.push(release);
    return { addEventListener: (_: string, f: () => void) => void gone.push(f), release: async () => release() };
  };
}
let browser: Browser;
async function page({ lock = true } = {}) {
  vi.resetModules(); browser = new Browser();
  vi.stubGlobal("navigator", lock ? { wakeLock: { request: browser.request } } : {});
  vi.stubGlobal("document", { get visibilityState() { return browser.visible ? "visible" : "hidden"; }, addEventListener: browser.listen });
  vi.stubGlobal("addEventListener", browser.listen);
  return import("../src/awake.ts");
}
const soon = () => vi.advanceTimersByTimeAsync(0), MINUTE = 60_000;
beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

test("the first tap keeps the screen on, even if the phone refused before it", async () => {
  const { stayAwake, awake } = await page();
  stayAwake(); await soon(); expect([browser.held, awake.value]).toEqual([0, false]);
  await browser.tap(); expect([browser.held, awake.value]).toEqual([1, true]);
  await browser.tap(); await browser.tap(); expect([browser.held, browser.asked]).toEqual([1, 2]); // it is on already
});
test("nothing is asked for before the page wants it", async () => {
  await page(); await browser.tap();
  expect(browser.asked).toBe(0);
});
test("coming back to the page keeps the screen on again, without a tap", async () => {
  const { stayAwake, awake } = await page(); stayAwake(); await browser.tap();
  await browser.hide(); expect([browser.held, awake.value]).toEqual([0, false]);
  await browser.show(); expect([browser.held, awake.value]).toEqual([1, true]);
});
test("a phone nobody touches may sleep after half an hour; a tap or something new starts that time again", async () => {
  const { stayAwake, awake } = await page(); stayAwake(); await browser.tap();
  await vi.advanceTimersByTimeAsync(29 * MINUTE); await browser.tap(); await vi.advanceTimersByTimeAsync(29 * MINUTE); stayAwake();
  await vi.advanceTimersByTimeAsync(29 * MINUTE); expect(browser.held).toBe(1);
  await vi.advanceTimersByTimeAsync(2 * MINUTE); expect([browser.held, awake.value]).toEqual([0, false]);
  await browser.hide(); await browser.show(); expect(browser.held).toBe(0); // looking at it isn't enough
  await browser.tap(); expect(browser.held).toBe(1); // but it is in use again
});
test("the projector stays on for good", async () => {
  const { stayAwake } = await page(); browser.tapped = true; stayAwake(Infinity);
  await vi.advanceTimersByTimeAsync(5 * 60 * MINUTE); expect(browser.held).toBe(1);
  await browser.tap(); await vi.advanceTimersByTimeAsync(5 * 60 * MINUTE); expect(browser.held).toBe(1);
});
test("a browser that can't do it, or won't because its battery is low, does no harm", async () => {
  const old = await page({ lock: false }); old.stayAwake(); await browser.tap(); expect(old.awake.value).toBe(false);
  const low = await page(); browser.refuses = true; low.stayAwake(); await browser.tap(); expect(low.awake.value).toBe(false);
  browser.refuses = false; await browser.tap(); expect(low.awake.value).toBe(true);
});
