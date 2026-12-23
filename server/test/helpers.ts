/** A whole room without Cloudflare: a fake clock, storage that only keeps what was really saved, and phones that remember what they were sent. */
import { Game } from "../src/game.ts";
import { emptySave, line, type Save, type Store } from "../src/store.ts";
import type { BankQuestion } from "../../shared/bank-csv.ts";
import type { ToClient } from "../../shared/protocol.ts";

export const CATEGORIES = ["Red", "Orange", "Yellow", "Green", "Blue", "Indigo", "Violet"];

/** Made-up questions with the same answers each time: Ant 10, Bee 15, Cat 30, Dog 60, Eel 85, Fox 100. */
export function sampleBank(perCategory = 3): BankQuestion[] {
  return CATEGORIES.flatMap((category) => Array.from({ length: perCategory }, (_, i) => ({
    id: category.slice(0, 2).toUpperCase() + String(i + 1).padStart(2, "0"), category, text: `Name a ${category.toLowerCase()} animal ${i + 1}`, ignore: ["animal"], on: true,
    tiers: { 10: [["Ant"]], 15: [["Bee", "bumblebee"]], 30: [["Cat"]], 60: [["Dog", "hound"]], 85: [["Eel"]], 100: [["Fox"], ["Giraffe"]] },
  })));
}

/** Copies everything in and out, so a test notices anything that was changed but never saved. */
export class MemoryStore implements Store {
  save: Omit<Save, "bank"> & { bank: BankQuestion[] };
  writes = 0;
  rejectWrites = 0;
  constructor(bank: BankQuestion[]) { this.save = structuredClone({ ...emptySave(), bank }); }
  #copy = <T,>(v: T): T => structuredClone(v);
  load(): Save { return this.#copy({ ...this.save, bank: this.save.bank.map(line) }); }
  meta: Store["meta"] = (key, value) => { this.writes++; this.save.meta = { ...this.save.meta, [key]: this.#copy(value) }; };
  player: Store["player"] = (p) => { this.writes++; this.save.players = [...this.save.players.filter((x) => x.id !== p.id), this.#copy(p)]; };
  dropPlayer: Store["dropPlayer"] = (id) => { this.writes++; this.save.players = this.save.players.filter((p) => p.id !== id); this.save.plays = this.save.plays.filter((p) => p.player !== id); };
  play: Store["play"] = (round, player, play) => { this.writes++; this.save.plays = [...this.save.plays.filter((p) => p.round !== round || p.player !== player), this.#copy({ round, player, play })]; };
  round: Store["round"] = (r) => { this.writes++; this.save.rounds = [...this.save.rounds.filter((x) => x.n !== r.n), this.#copy(r)]; };
  rejects: Store["rejects"] = (list) => { this.writes++; this.rejectWrites++; this.save.rejects = this.#copy(list); };
  clearGame: Store["clearGame"] = () => { Object.assign(this.save, { players: [], plays: [], rounds: [], rejects: [] }); };
  question: Store["question"] = (id) => this.#copy(this.save.bank.find((q) => q.id === id) ?? null);
  putQuestion: Store["putQuestion"] = (q) => { const i = this.save.bank.findIndex((x) => x.id === q.id); if (i < 0) this.save.bank.push(this.#copy(q)); else this.save.bank[i] = this.#copy(q); };
  dropQuestion: Store["dropQuestion"] = (id) => { this.save.bank = this.save.bank.filter((q) => q.id !== id); };
}

type Msg<T extends ToClient["t"]> = Extract<ToClient, { t: T }>;

export class Room {
  clock = 1_800_000_000_000;
  store: MemoryStore;
  game: Game;
  /** Everything sent to one player, to everyone who joined, and to the hosts. */
  sent = new Map<string, ToClient[]>();
  cast: { at: number; msg: ToClient }[] = [];
  hosts: ToClient[] = [];
  constructor(bank = sampleBank()) {
    this.store = new MemoryStore(bank);
    this.game = this.#boot([]);
    this.game.open("DEMO");
  }
  #boot(online: string[]) {
    return new Game({
      to: (id, msg) => { this.sent.set(id, [...(this.sent.get(id) ?? []), structuredClone(msg)]); },
      cast: (msg) => { this.cast.push({ at: this.clock, msg: structuredClone(msg) }); },
      host: (msg) => { this.hosts.push(structuredClone(msg)); },
    }, this.store, () => this.clock, this.store.load(), online);
  }
  /** The server stops and starts again. Nothing survives except what was saved. */
  restart(online: string[] = []) { this.game = this.#boot(online); }
  /** Let time pass, running everything that falls due on the way, in order. */
  pass(ms: number) {
    const end = this.clock + ms;
    for (let due = this.game.nextDue(); due !== null && due <= end; due = this.game.nextDue()) { this.clock = Math.max(this.clock, due); this.game.tick(); }
    this.clock = end;
    this.game.tick();
  }
  join(name: string, buddy = 0) {
    const r = this.game.join(name, buddy);
    if ("error" in r) throw new Error(r.error);
    this.game.connect(r.id);
    return r.id;
  }
  all<T extends ToClient["t"]>(id: string, t: T) { return (this.sent.get(id) ?? []).filter((m): m is Msg<T> => m.t === t); }
  last<T extends ToClient["t"]>(id: string, t: T) { return this.all(id, t).at(-1); }
  casts<T extends ToClient["t"]>(t: T) { return this.cast.filter((c) => c.msg.t === t).map((c) => ({ at: c.at, msg: c.msg as Msg<T> })); }
  /** Start a round and wait until the first question's clock is running. */
  begin() { this.game.start(); this.pass(3_000 + 3_000); }
  /** Answer the current question, then go to the next one and wait for its clock. */
  answer(id: string, text: string) {
    const i = this.last(id, "q")!.i;
    this.game.guess(id, i, text);
    this.game.next(id, i);
    this.pass(3_000);
  }
  row(id: string) { return this.game.rows().find((r) => r.id === id)!; }
}
