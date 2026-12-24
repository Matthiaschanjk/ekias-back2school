/** Everything one phone knows, and which screen it should be on. No page elements here, so it can be tested without a browser. */
import { signal } from "@preact/signals";
import { placeOf } from "../../shared/board.ts";
import { BUDDIES } from "../../shared/protocol.ts";
import type { Best, Got, Me, RoomInfo, Row, Team, ToClient, ToServer } from "../../shared/protocol.ts";
import type { Link } from "./link.ts";

export type Stage =
  | { is: "start" } // nothing heard from the server yet
  | { is: "door"; why: "no-room" | "full" | "locked" }
  | { is: "join"; note?: string }
  | { is: "lobby" }
  | { is: "countdown"; until: number }
  | { is: "question"; i: number; category: string; text: string; opens: number; ends: number }
  | { is: "drop" | "card"; i: number; got: Got; leaves: number }
  | { is: "results" } | { is: "podium" } | { is: "elsewhere" };
type Recap = Extract<ToClient, { t: "recap" }>;
type Asked = Extract<ToClient, { t: "answers" | "player" }>;
/** In the browser this is a Link; the tests use a stand-in. */
export type Connect = (hello: () => ToServer, hear: (msg: ToClient) => void) => Pick<Link, "send" | "open" | "stop">;

const now = () => performance.now();
const TWICE = 2_000; // the same thing pressed again within this time is sent once
/** Some private windows refuse storage. The game still works then; it just can't remember. */
const keep = {
  get: (key: string) => { try { return localStorage.getItem("ekias:" + key) ?? ""; } catch { return ""; } },
  set: (key: string, value: string) => { try { if (value) localStorage.setItem("ekias:" + key, value); else localStorage.removeItem("ekias:" + key); } catch { /* fine */ } },
};
/** The buddy from last time. A new phone gets any of them, or nearly everyone would be on the first one's team. */
const buddyFrom = (kept: string) => (kept && BUDDIES[Number(kept)] ? Number(kept) : Math.floor(Math.random() * BUDDIES.length));

export class Player {
  readonly room = signal<RoomInfo | null>(null);
  readonly me = signal<Me | null>(null);
  readonly stage = signal<Stage>({ is: "start" });
  readonly got = signal<Got[]>([]);
  readonly rows = signal<ReadonlyMap<string, Row>>(new Map());
  readonly recap = signal<Recap | null>(null);
  /** The rarest and most common answers of the round that has just closed. */
  readonly best = signal<Best[]>([]);
  /** The team scores after that round, the leader first. */
  readonly teams = signal<Team[]>([]);
  readonly name = signal(keep.get("name"));
  readonly buddy = signal(buddyFrom(keep.get("buddy")));
  /** What is in the answer box, and what the server said about the last guess. */
  readonly draft = signal("");
  readonly reply = signal<{ is: "hint" | "no"; text: string } | { is: "held" } | null>(null);
  /** Wrong answers to the question on screen, the latest last. */
  readonly tried = signal<string[]>([]);
  /** Sent, but without a reply so far: a guess, or a tap on Next. The page shows it's on its way, and it's sent again if the connection drops before the reply. */
  readonly waiting = signal<{ i: number; n: number; at: number; guess?: string } | null>(null);
  /** A short message on top of everything, for a few seconds. */
  readonly notice = signal("");
  readonly code: string;
  readonly link: ReturnType<Connect>;
  #timers: number[] = []; #noticeTimer = 0;
  #asked = new Map<number, (m: Asked) => void>(); #n = 0; #guessed = "";

  constructor(code: string, connect: Connect) {
    this.code = code;
    this.link = connect(() => { const token = keep.get("token:" + code); return token ? { t: "hello", as: "player", token } : { t: "hello", as: "player" }; }, (msg) => this.#hear(msg));
  }

  // ---- what the player does

  join(name: string, buddy: number) {
    this.name.value = name; this.buddy.value = buddy; keep.set("name", name); keep.set("buddy", String(buddy));
    this.link.send({ t: "join", name, buddy });
  }
  guess() {
    const s = this.stage.value, text = this.draft.value.trim();
    if (s.is !== "question" || !text) return;
    if (now() < s.opens) { this.reply.value = { is: "held" }; return; } // sent for them when the clock starts
    this.#guessed = this.draft.value;
    this.#submit(s.i, text);
  }
  #submit(i: number, guess?: string) {
    const w = this.waiting.value;
    if (w && w.guess === guess && now() - w.at < TWICE) return;
    const n = ++this.#n;
    this.waiting.value = { i, n, at: now(), guess };
    this.link.send(guess === undefined ? { t: "next", i, n } : { t: "guess", i, text: guess, n });
  }
  /** The tag has reached its tier. */
  landed() { const s = this.stage.value; if (s.is === "drop") this.#go({ ...s, is: "card" }); }
  next() {
    const s = this.stage.value;
    if (s.is !== "card") return;
    if (this.#roundIsOver(s.i)) this.#go({ is: this.room.value?.phase === "podium" ? "podium" : "results" });
    else this.#submit(s.i);
  }
  /** This player's place in the round after their first `n` answers, against what everyone else has right now. */
  place(n = this.got.value.length) {
    const rows = [...this.rows.value.values()].filter((r) => r.q.length || r.id === this.me.value?.id), mine = rows.find((r) => r.id === this.me.value?.id), got = this.got.value.slice(0, n);
    return mine?.q.length ? { at: placeOf("round", { ...mine, q: got.map((g) => g.pts), ms: got.reduce((s, g) => s + g.ms, 0) }, rows), of: rows.length } : null;
  }
  /** Ask for the accepted answers to a question, or for someone's answers. Both only exist once the round is closed. */
  ask<T extends "answers" | "player">(what: T extends "answers" ? { t: T; i: number } : { t: T; id: string }) {
    const n = ++this.#n;
    return new Promise<Extract<ToClient, { t: T }>>((done) => { this.#asked.set(n, done as (m: Asked) => void); this.link.send({ ...what, n } as ToServer); });
  }
  playHere() { this.stage.value = { is: "start" }; this.link.open(); }
  tell(text: string) { this.notice.value = text; clearTimeout(this.#noticeTimer); this.#noticeTimer = globalThis.setTimeout(() => { this.notice.value = ""; }, 5_000) as unknown as number; }

  // ---- what the server says

  #roundIsOver(i: number) { const r = this.room.value; return !r || r.phase !== "open" || i >= r.settings.perRound - 1 || this.recap.value?.open === true; }
  #go(stage: Stage) {
    for (const t of this.#timers) clearTimeout(t);
    this.#timers = [];
    this.stage.value = stage; this.waiting.value = null;
    const at = (time: number, what: () => void) => this.#timers.push(globalThis.setTimeout(what, Math.max(0, time - now())) as unknown as number);
    if (stage.is === "question") {
      at(stage.opens + 20, () => { if (this.reply.value?.is === "held") { this.reply.value = null; this.guess(); } });
      at(stage.ends + 50, () => this.link.send({ t: "up", i: stage.i }));
    }
    // The server sends the next question by itself; only the end of the round is up to the phone.
    if (stage.is === "card") at(stage.leaves, () => { if (this.#roundIsOver(stage.i)) this.next(); });
  }

  #hear(msg: ToClient) {
    const s = this.stage.value;
    switch (msg.t) {
      case "closed-door":
        if (msg.why === "name") this.#go({ is: "join", note: "That name can't be shown. Try letters or numbers." });
        else this.#go({ is: "door", why: msg.why });
        return;
      case "hi": {
        this.room.value = msg.room; this.got.value = msg.got; this.rows.value = new Map(msg.rows.map((r) => [r.id, r])); this.best.value = msg.best ?? []; this.teams.value = msg.teams ?? [];
        this.me.value = msg.me ?? null; keep.set("token:" + this.code, msg.me?.token ?? "");
        if (!msg.me) return this.#go(msg.room.locked ? { is: "door", why: "locked" } : { is: "join", note: s.is === "join" ? s.note : undefined });
        const { phase, wait } = msg.room;
        if (phase === "countdown") return this.#go({ is: "countdown", until: now() + wait });
        if (phase === "podium") return this.#go({ is: "podium" });
        // During a round the question, result or recap comes right after this. Keep showing what is there until then.
        if (phase === "lobby" || (phase === "closed" && s.is !== "results" && s.is !== "drop" && s.is !== "card")) this.#go({ is: "lobby" });
        return;
      }
      case "room": {
        const before = this.room.value?.phase;
        this.room.value = msg.room;
        if (!this.me.value) { if (s.is === "door") this.#go(msg.room.locked ? { is: "door", why: "locked" } : { is: "join" }); return; } // the host has just opened or unlocked the room
        if (msg.room.phase === "countdown") { this.got.value = []; this.recap.value = null; this.best.value = []; this.teams.value = []; this.#go({ is: "countdown", until: now() + msg.room.wait }); }
        if (msg.room.phase === "podium") this.#go({ is: "podium" });
        if (msg.room.phase === "closed" && before === "countdown") this.#go({ is: "lobby" });
        if (msg.room.phase === "closed" && s.is === "card" && this.waiting.value) this.next(); // there is no next question any more
        return;
      }
      case "q": {
        // The same question again means the connection was gone for a moment. A guess that was on its way may never have arrived.
        const opens = now() + msg.read, same = s.is === "question" && s.i === msg.i, lost = same ? this.waiting.value?.guess : undefined;
        if (!same) { this.draft.value = ""; this.reply.value = null; this.tried.value = []; }
        this.#go({ is: "question", i: msg.i, category: msg.category, text: msg.text, opens, ends: opens + msg.left });
        if (lost !== undefined) this.#submit(msg.i, lost);
        return;
      }
      case "hint": case "no":
        if (s.is !== "question" || s.i !== msg.i) return;
        if (msg.t === "no") this.tried.value = [...this.tried.value.filter((t) => t.toLowerCase() !== msg.text.toLowerCase()), msg.text];
        if (msg.n !== undefined && this.waiting.value && msg.n !== this.waiting.value.n) return; // about an earlier guess, and there is a newer one on its way
        this.reply.value = { is: msg.t, text: msg.text }; this.waiting.value = null;
        if (this.draft.value === this.#guessed) this.draft.value = msg.t === "hint" ? msg.text : "";
        return;
      case "result": {
        const tapped = msg.again && this.waiting.value?.i === msg.i && this.waiting.value.guess === undefined; // Next was tapped, but the server never heard
        this.got.value = [...this.got.value.slice(0, msg.i), msg.got]; this.draft.value = ""; this.reply.value = null;
        this.#go({ is: msg.got.pts > 0 && !msg.again ? "drop" : "card", i: msg.i, got: msg.got, leaves: now() + msg.auto });
        if (tapped) this.next();
        return;
      }
      case "recap":
        this.recap.value = msg;
        if (s.is === "card" && this.waiting.value) return this.next(); // Next was tapped, and there is no next question any more
        if (s.is !== "drop" && s.is !== "card" && s.is !== "podium") this.#go({ is: "results" });
        return;
      case "best":
        this.best.value = msg.items; this.teams.value = msg.teams ?? [];
        return;
      case "credit":
        if (msg.round === this.room.value?.round) this.got.value = this.got.value.map((g, i) => (i === msg.i ? msg.got : g));
        return this.tell(`The host accepted "${msg.got.typed}": +${msg.got.pts} points`);
      case "rows": {
        const rows = new Map(this.rows.value);
        for (const r of msg.rows) rows.set(r.id, r);
        for (const id of msg.gone) rows.delete(id);
        this.rows.value = rows;
        return;
      }
      case "name":
        if (this.me.value) this.me.value = { ...this.me.value, name: msg.name };
        this.name.value = msg.name; keep.set("name", msg.name);
        return this.tell(`The host changed your name to ${msg.name}`);
      case "bye":
        if (msg.why === "elsewhere") { this.link.stop(); return this.#go({ is: "elsewhere" }); }
        this.me.value = null; keep.set("token:" + this.code, ""); this.got.value = []; this.recap.value = null; this.rows.value = new Map(); this.teams.value = [];
        if (msg.why === "removed" && this.room.value?.locked) return this.#go({ is: "door", why: "locked" });
        return this.#go({ is: "join", note: msg.why === "removed" ? "The host took you out of the game. Pick another name to come back in." : "The host started a new game. Tap the button to join it." });
      case "answers": case "player":
        this.#asked.get(msg.n)?.(msg); this.#asked.delete(msg.n);
        return;
    }
  }
}
