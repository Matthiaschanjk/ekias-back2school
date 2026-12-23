/** One connection to a room that looks after itself: it notices when it has died, and comes back. */
import { signal } from "@preact/signals";
import { TIME, type ToClient, type ToServer } from "../../shared/protocol.ts";

const SERVER = import.meta.env.VITE_SERVER ?? `ws://${location.hostname}:8787`;
const REPLY = 5_000; // the server answers everything within milliseconds, so this long without a word means the line is dead
const PATIENCE = 6_000; // how long to try quietly before saying so

export class Link {
  /** "trying": just dropped, or just starting. "lost": it has taken so long that the player should know. */
  readonly state = signal<"trying" | "on" | "lost">("trying");
  #room: string; #hello: () => ToServer; #hear: (msg: ToClient) => void;
  #ws: WebSocket | null = null;
  #tries = 0; #stopped = false; #hiddenAt = 0;
  #retry = 0; #ping = 0; #silence = 0; #giveUp = 0;

  constructor(room: string, hello: () => ToServer, hear: (msg: ToClient) => void) {
    this.#room = room; this.#hello = hello; this.#hear = hear;
    // Phones cut connections when the screen locks or the Wi-Fi changes, often without telling the page.
    addEventListener("online", this.#wake); addEventListener("pageshow", this.#wake); document.addEventListener("visibilitychange", this.#wake);
    this.open();
  }
  #wake = () => {
    if (this.#stopped) return;
    if (document.visibilityState === "hidden") { this.#hiddenAt = Date.now(); return; }
    // A phone's own timer can stand still while it sleeps. A fresh connection brings the exact time that is left.
    const asleep = this.#hiddenAt ? Date.now() - this.#hiddenAt : 0;
    this.#hiddenAt = 0;
    if (asleep > 2_000) return this.open();
    if (this.#ws?.readyState === 1) this.#say("ping"); else if (this.#ws?.readyState !== 0) this.open(); // 0: already on its way
  };

  open() {
    this.#stopped = false;
    this.#drop();
    if (!this.#giveUp && this.state.value !== "lost") this.#giveUp = window.setTimeout(() => { this.state.value = "lost"; }, PATIENCE);
    const ws = (this.#ws = new WebSocket(`${SERVER}/room/${this.#room}`));
    this.#silence = window.setTimeout(() => this.#again(), PATIENCE);
    ws.onopen = () => { this.#say(JSON.stringify(this.#hello())); this.#ping = window.setInterval(() => this.#say("ping"), TIME.ping); };
    ws.onmessage = (e) => {
      clearTimeout(this.#silence); this.#silence = 0;
      if (e.data === "pong") return;
      if (this.state.value !== "on") { clearTimeout(this.#giveUp); this.#giveUp = 0; this.#tries = 0; this.state.value = "on"; }
      this.#hear(JSON.parse(e.data));
    };
    ws.onclose = () => { if (this.#ws === ws) this.#again(); };
  }
  /** The first retry comes at once; after that they spread out, so 150 phones don't all come back in the same moment. */
  #again() {
    this.#drop();
    if (this.#stopped) return;
    if (this.state.value === "on") this.state.value = "trying";
    const wait = this.#tries++ ? Math.min(4_000, 400 * 2 ** this.#tries) * (0.5 + Math.random() / 2) : Math.random() * 300;
    this.#retry = window.setTimeout(() => this.open(), wait);
  }
  #drop() {
    clearTimeout(this.#retry); clearInterval(this.#ping); clearTimeout(this.#silence); this.#silence = 0;
    const old = this.#ws; this.#ws = null;
    if (old) { old.onclose = old.onmessage = old.onopen = null; old.close(); }
  }
  #say(text: string) {
    if (this.#ws?.readyState !== 1) return;
    this.#ws.send(text);
    if (!this.#silence) this.#silence = window.setTimeout(() => this.#again(), REPLY);
  }
  send(msg: ToServer) { this.#say(JSON.stringify(msg)); }
  /** Stays closed until open() is called. */
  stop() { this.#stopped = true; clearTimeout(this.#giveUp); this.#giveUp = 0; this.#drop(); }
}
