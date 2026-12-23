/** The host page's connection: signs in with the PIN once, then keeps a pass for this room so a refresh doesn't ask again. */
import { signal } from "@preact/signals";
import type { HostAction, HostDesk } from "../../../shared/protocol.ts";
import { Watcher } from "../watch.ts";

const KEY = (code: string) => "ekias:host:" + code;
export const savedPass = (code: string) => { try { return localStorage.getItem(KEY(code)) ?? ""; } catch { return ""; } };

export class Desk {
  readonly code: string;
  readonly state = signal<"signing-in" | "in" | "out">("signing-in");
  readonly error = signal("");
  readonly desk = signal<HostDesk | null>(null);
  readonly watch: Watcher;
  /** Shown at the bottom of the page for a few seconds. */
  readonly said = signal<{ text: string; bad: boolean } | null>(null);
  #pin: string; #pass: string; #n = 0; #waiting = new Map<number, (m: { error?: string; data?: unknown }) => void>(); #quiet = 0;

  constructor(code: string, pin = "") {
    this.code = code; this.#pin = pin; this.#pass = pin ? "" : savedPass(code);
    this.watch = new Watcher(code, () => (this.#pass ? { t: "hello", as: "host", pass: this.#pass } : { t: "hello", as: "host", pin: this.#pin }), (msg) => {
      if (msg.t === "host-in") {
        if (msg.pass) { this.#pass = msg.pass; this.#pin = ""; this.state.value = "in"; try { localStorage.setItem(KEY(code), msg.pass); } catch { /* asked again next time */ } }
        else { this.error.value = msg.error || "Type the PIN again."; this.signOut(); }
      }
      if (msg.t === "desk") this.desk.value = msg.desk;
      if (msg.t === "host") { this.#waiting.get(msg.n)?.(msg); this.#waiting.delete(msg.n); }
    });
  }
  signOut() { try { localStorage.removeItem(KEY(this.code)); } catch { /* nothing was kept */ } this.state.value = "out"; this.watch.link.stop(); }

  /** Does something on the server. Returns what it sent back, or undefined after telling the host what went wrong. */
  async do<T = unknown>(action: HostAction, done = ""): Promise<{ data: T } | undefined> {
    const n = ++this.#n, reply = await new Promise<{ error?: string; data?: unknown }>((answer) => {
      this.#waiting.set(n, answer); this.watch.link.send({ t: "host", n, ...action });
      setTimeout(() => { if (this.#waiting.delete(n)) answer({ error: "The server didn't answer. Check the connection and try again." }); }, 15_000);
    });
    if (reply.error) { this.say(reply.error, true); return undefined; }
    if (done) this.say(done);
    return { data: reply.data as T };
  }
  say(text: string, bad = false) { this.said.value = { text, bad }; clearTimeout(this.#quiet); this.#quiet = window.setTimeout(() => { this.said.value = null; }, bad ? 8_000 : 3_500); }
}
