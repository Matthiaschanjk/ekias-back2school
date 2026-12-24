/**
 * One room: players, rounds, scores, the draw and the host's edits.
 *
 * Plain TypeScript without Cloudflare, so tests can run whole rounds on a fake clock. Nothing here waits:
 * nextDue() says when something will need doing, and tick() does whatever is due.
 */
import { drawRound, type Question } from "./game-rules.ts";
import { prepare, type Checker } from "./prepare.ts";
import { line, type Line, type Meta, type Play, type Player, type Rejected, type Round, type Save, type Store } from "./store.ts";
import { POINTS, type BankQuestion } from "../../shared/bank-csv.ts";
import { compareRows, totalScore } from "../../shared/board.ts";
import { BUDDIES, GUESS_MAX, NAME_MAX, TIME } from "../../shared/protocol.ts";
import type { BankLine, Best, DrawnQuestion, Got, HostDesk, Me, RecapItem, ResultLine, RoomInfo, Row, Team, ToClient } from "../../shared/protocol.ts";
import { cleanSettings } from "../../shared/settings.ts";

/** to: one player's phone. cast: everyone in the room. host: the host pages. */
export type Wire = { to(player: string, msg: ToClient): void; cast(msg: ToClient): void; host(msg: ToClient): void };
/** Host actions return nothing when they worked, or a sentence for the host when they didn't. */
type Outcome = string | undefined;

const MAX_PLAYERS = 400, MAX_REJECTS = 1500, MAX_REJECTS_EACH = 25;

const random = (bytes: number) => Array.from(crypto.getRandomValues(new Uint8Array(bytes)), (b) => b.toString(36).padStart(2, "0")).join("");
/** One line of text without anything invisible, or anything that changes how the text around it is shown. */
const visible = (s: string) => s.normalize("NFC").replace(/[\t\n\r\u2028\u2029]+/g, " ")
  .replace(/[\p{Cc}\p{Cf}\u115F\u1160\u2800\u3164\uFFA0]/gu, "").replace(/(\p{M}{3})\p{M}+/gu, "$1").replace(/\s+/g, " ").trim();
const cut = (s: string, max: number) => [...s].slice(0, max).join("").trim();
/** Two rejected guesses are the same if only capitals, accents, spaces or punctuation differ. */
const fold = (s: string) => s.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}+#]/gu, "") || s.toLowerCase();
const rejectKey = (round: number, id: string, text: string) => `${round} ${id} ${fold(text)}`;

export class Game {
  #wire: Wire; #store: Store; #now: () => number;
  #meta: Meta;
  #bank: Map<string, Line>;
  #players: Map<string, Player>;
  #rounds: Round[];
  /** Per round, what each player did. */
  #plays: Map<string, Play>[];
  #rejects: Map<string, Rejected>;

  #online: Set<string>;
  #goneSince = new Map<string, number>();
  #checkers = new Map<string, Checker>();
  /** Per player, on the question they are at now: suggestions they haven't taken, and how many guesses were listed. */
  #tries = new Map<string, { near: string[]; listed: number }>();
  /** Per player, how many questions in a row have run out without anyone touching the phone. A guess sets it to -1, because its own question doesn't count. */
  #untouched = new Map<string, number>();

  #changed = new Set<string>(); #removed = new Set<string>(); #deskChanged = false; #boardAt = 0;
  #rejectsChanged = false; #rejectsAt = 0;

  constructor(wire: Wire, store: Store, now: () => number, save: Save, online: Iterable<string> = []) {
    this.#wire = wire; this.#store = store; this.#now = now;
    this.#meta = save.meta;
    this.#bank = new Map(save.bank.map((q) => [q.id, q]));
    this.#players = new Map(save.players.sort((a, b) => a.no - b.no).map((p) => [p.id, p]));
    this.#rounds = save.rounds.sort((a, b) => a.n - b.n);
    this.#plays = this.#rounds.map(() => new Map());
    for (const { round, player, play } of save.plays) this.#plays[round - 1]?.set(player, play);
    this.#rejects = new Map(save.rejects.map((r) => [rejectKey(r.round, r.id, r.text), r]));
    this.#online = new Set([...online].filter((id) => this.#players.has(id)));
    for (const id of this.#players.keys()) if (!this.#online.has(id)) this.#goneSince.set(id, now());
  }

  get phase() { return this.#meta.phase; }
  /** Every question played so far, the one played longest ago first. */
  get used() { return [...this.#meta.used]; }
  get isOpen() { return this.#meta.code !== ""; }

  get #round() { return this.#rounds.at(-1); }
  get #here() { return this.#plays.at(-1) ?? new Map<string, Play>(); }
  #set<K extends keyof Meta>(key: K, value: Meta[K]) { this.#meta[key] = value; this.#store.meta(key, value); }
  #touch(always = false) { if (always || this.#now() - this.#meta.lastUsed > 3_600_000) this.#set("lastUsed", this.#now()); }

  /** Only the host can do this. Until then nobody can join. */
  open(code: string) {
    if (this.isOpen) return;
    this.#set("code", code); this.#set("settings", this.#meta.settings); this.#touch(true); this.#draw();
  }

  // ---------------------------------------------------------------- players

  join(name: string, buddy: number): Me | { error: "locked" | "name" | "full" } {
    const wanted = cut(visible(name), NAME_MAX);
    if (this.#meta.locked) return { error: "locked" };
    if (!wanted) return { error: "name" };
    if (this.#players.size >= MAX_PLAYERS) return { error: "full" };
    const p: Player = { id: random(4), token: random(16), name: this.#freeName(wanted), buddy: BUDDIES[buddy] ? buddy : 0, no: this.#meta.joins + 1 };
    this.#set("joins", p.no); this.#touch();
    this.#players.set(p.id, p); this.#goneSince.set(p.id, this.#now());
    this.#store.player(p);
    this.#changed.add(p.id); this.#deskChanged = true;
    return this.#me(p);
  }
  #me = ({ id, token, name, buddy }: Player): Me => ({ id, token, name, buddy });
  has(id: string) { return this.#players.has(id); }
  who(token: string): Me | null {
    for (const p of this.#players.values()) if (p.token === token) return this.#me(p);
    return null;
  }
  /** "Sam", then "Sam 2", "Sam 3" and so on, never longer than a name may be. */
  #freeName(wanted: string, except?: string) {
    const taken = new Set([...this.#players.values()].filter((p) => p.id !== except).map((p) => p.name.toLowerCase()));
    let name = wanted;
    for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${cut(wanted, NAME_MAX - 1 - String(n).length)} ${n}`;
    return name;
  }

  /** The whole picture, for someone who has just arrived. */
  hi(id?: string): ToClient {
    const p = id ? this.#players.get(id) : undefined;
    return { t: "hi", room: this.info(), me: p && this.#me(p), got: (p && this.#here.get(p.id)?.got) ?? [], rows: this.rows(), best: this.#best(), teams: this.#teams() };
  }
  connect(id: string) {
    if (!this.#players.has(id)) return;
    this.tick();
    this.#online.add(id); this.#goneSince.delete(id); this.#untouched.delete(id); this.#deskChanged = true;
    this.#wire.to(id, this.hi(id));
    const play = this.#here.get(id);
    if (this.phase === "closed" || this.phase === "podium") { if (play) this.#sendRecap(id); return; }
    if (this.phase !== "open") return;
    if (!play) this.#begin(id);
    else if (play.f) this.#sendRecap(id);
    else if (play.st === "q") this.#show(id, play);
    else {
      play.at = this.#now() + TIME.card - this.#pause(play); // the whole time to read the card again, without the drop
      this.#wire.to(id, { t: "result", i: play.got.length - 1, got: play.got.at(-1)!, auto: TIME.card, again: true });
    }
  }
  disconnect(id: string) {
    if (!this.#online.delete(id)) return;
    this.#goneSince.set(id, this.#now()); this.#deskChanged = true;
  }

  // ---------------------------------------------------------------- playing

  #begin(id: string) {
    const play: Play = { got: [], st: "q", at: 0, f: 0 };
    this.#here.set(id, play);
    this.#ask(id, play);
  }
  #ask(id: string, play: Play, n?: number) {
    play.st = "q"; play.at = this.#now();
    this.#keep(id, play); this.#show(id, play, n);
  }
  #keep(id: string, play: Play, round = this.#rounds.length) { this.#store.play(round, id, play); this.#changed.add(id); }
  #clock(play: Play) { const starts = play.at + TIME.read; return { starts, ends: starts + this.#round!.settings.seconds * 1000 }; }
  /** How long a result stays before the next question comes by itself. */
  #pause(play: Play) { return TIME.card + (play.got.at(-1)!.pts ? TIME.drop : 0); }
  #show(id: string, play: Play, n?: number) {
    const i = play.got.length, { category, text } = this.#round!.qs[i], { starts, ends } = this.#clock(play), now = this.#now();
    this.#wire.to(id, { t: "q", i, category, text, read: Math.max(0, starts - now), left: Math.max(0, Math.min(ends - starts, ends - now)), n });
  }
  /** This player's round, if question i is where they are and it is waiting for `st`. Anything else is old news and is ignored. */
  #at(id: string, i: number, st: Play["st"]) {
    this.tick();
    const play = this.phase === "open" ? this.#here.get(id) : undefined;
    return play && !play.f && play.st === st && play.got.length === (st === "q" ? i : i + 1) ? play : undefined;
  }

  guess(id: string, i: number, text: string, n?: number) {
    this.#untouched.set(id, -1);
    const play = this.#at(id, i, "q"), typed = cut(visible(text), GUESS_MAX), now = this.#now();
    if (!play || !typed || now < this.#clock(play).starts) return;
    const q = this.#round!.qs[i], r = this.#check(q)(typed), { starts, ends } = this.#clock(play);
    const tries = this.#tries.get(id) ?? { near: [], listed: 0 };
    this.#tries.set(id, tries);
    if (r.result === "accepted") this.#settle(id, play, { typed, name: r.answer, pts: r.points, ms: Math.min(now, ends) - starts }, n);
    else if (r.result === "did-you-mean") { tries.near.push(typed); this.#wire.to(id, { t: "hint", i, text: r.text, n }); }
    else { this.#list(q, id, typed); this.#wire.to(id, { t: "no", i, text: typed, n }); }
    this.#closeIfDone();
  }
  /** The phone says its clock has run out. Saves waiting for the extra time that is meant for slow connections. */
  up(id: string, i: number) {
    const play = this.#at(id, i, "q");
    if (play && this.#now() >= this.#clock(play).ends - 300) { this.#miss(id, play); this.#closeIfDone(); }
  }
  next(id: string, i: number, n?: number) {
    this.#untouched.delete(id);
    const play = this.#at(id, i, "r");
    if (play) this.#ask(id, play, n);
  }
  #miss(id: string, play: Play) {
    const q = this.#round!.qs[play.got.length];
    for (const typed of this.#tries.get(id)?.near ?? []) this.#list(q, id, typed); // it may have been right after all
    if (this.#online.has(id)) this.#untouched.set(id, (this.#untouched.get(id) ?? 0) + 1); // a dropped phone may have been in use
    this.#settle(id, play, play.owed ?? { typed: "", name: "", pts: 0, ms: this.#round!.settings.seconds * 1000 });
  }
  #settle(id: string, play: Play, got: Got, n?: number) {
    const i = play.got.length;
    play.got.push(got); play.st = "r"; play.at = this.#now(); play.f = play.got.length === this.#round!.qs.length ? 1 : 0;
    delete play.owed; this.#tries.delete(id);
    this.#keep(id, play);
    this.#wire.to(id, { t: "result", i, got, auto: this.#pause(play), n });
    if (play.f) this.#sendRecap(id);
  }
  #check(q: Question) {
    let c = this.#checkers.get(q.id);
    if (!c) this.#checkers.set(q.id, (c = prepare(q)));
    return c;
  }
  /** Gets one more question of this round ready to check. False when all are. Called between other work, because the largest takes 45 ms. */
  warm() {
    if (this.phase !== "countdown" && this.phase !== "open") return false;
    const q = this.#round!.qs.find((x) => !this.#checkers.has(x.id));
    if (q) this.#check(q);
    return !!q;
  }

  // ---------------------------------------------------------------- rounds

  start(): Outcome {
    if (this.phase === "countdown" || this.phase === "open") return "A round is already running.";
    const qs = this.#meta.next.map((id) => this.#store.question(id)).filter((q) => q !== null);
    if (!qs.length) return "There are no questions to play. Switch some on or import a bank.";
    const last = this.#round;
    if (last) { last.qs = last.qs.map((q) => ({ ...q, ignore: [], tiers: {} })); this.#store.round(last); } // its answers aren't needed any more
    const ids = qs.map((q) => q.id), round: Round = { n: this.#rounds.length + 1, qs, settings: this.#meta.settings, openAt: this.#now() + TIME.countdown, closedAt: 0 };
    this.#rounds.push(round); this.#plays.push(new Map()); this.#checkers.clear(); this.#tries.clear(); this.#untouched.clear();
    this.#store.round(round);
    this.#set("used", [...this.#meta.used.filter((id) => !ids.includes(id)), ...ids]);
    this.#set("pins", this.#meta.pins.filter((id) => !ids.includes(id)));
    this.#set("phase", "countdown"); this.#endReveal(); this.#touch(true); this.#draw();
    for (const id of this.#players.keys()) this.#changed.add(id);
    this.#wire.cast({ t: "room", room: this.info() });
  }
  #letIn() {
    this.#set("phase", "open");
    this.#wire.cast({ t: "room", room: this.info() });
    for (const id of this.#players.keys()) if (this.#online.has(id)) this.#begin(id);
  }
  end(): Outcome {
    if (this.phase !== "countdown" && this.phase !== "open") return "No round is running.";
    this.#close();
  }
  /** Nobody is holding this phone: two whole questions ran out without a guess or a tap on Next. */
  #abandoned(id: string) { return (this.#untouched.get(id) ?? 0) >= 2; }
  /** Everyone has finished, apart from phones that are abandoned or have been gone too long. If nobody has, it stays open: the Wi-Fi may be down. */
  #closeIfDone() {
    if (this.phase !== "open") return;
    let finished = false;
    for (const id of this.#players.keys()) {
      if (this.#here.get(id)?.f) finished = true;
      else if (!this.#abandoned(id) && (this.#online.has(id) || this.#now() - this.#goneSince.get(id)! < TIME.gone)) return;
    }
    if (finished) this.#close();
  }
  #close() {
    const round = this.#round!, now = this.#now(), full = round.settings.seconds * 1000;
    round.closedAt = now;
    for (const [id, play] of this.#here) {
      if (play.f) continue;
      if (play.st === "q") play.got.push(play.owed ?? { typed: "", name: "", pts: 0, ms: Math.min(full, Math.max(0, now - this.#clock(play).starts)) });
      play.st = "r"; delete play.owed;
      if (this.#online.has(id) && !this.#abandoned(id)) play.f = 1; // cut short by the host, but the score stands
      this.#keep(id, play);
    }
    this.#tries.clear();
    this.#store.round(round); this.#set("phase", "closed"); this.#touch(true);
    this.#wire.cast({ t: "room", room: this.info() });
    for (const id of this.#here.keys()) this.#sendRecap(id);
    this.#sendBest(); this.#deskChanged = true;
  }
  podium(): Outcome {
    if (this.phase === "countdown" || this.phase === "open") return "End the round first.";
    if (!this.#rounds.length) return "Play a round first.";
    this.#set("phase", "podium"); this.#endReveal();
    this.#wire.cast({ t: "room", room: this.info() });
  }
  /** While the room is locked nobody new can join, but everyone who is in can come back. */
  lock(on: boolean) { this.#set("locked", on); this.#wire.cast({ t: "room", room: this.info() }); }
  /** Hides everybody's name on the projector, until the host has dealt with the one that shouldn't be there. */
  veil(on: boolean) { this.#set("veiled", on); this.#wire.cast({ t: "room", room: this.info() }); }
  /** Puts the answers to one question of the last round on the projector. -1 lets it take turns by itself again. */
  reveal(i: number): Outcome {
    if (this.phase !== "closed") return "Finish a round first.";
    if (i !== -1 && !this.#round!.qs[i]) return "That question isn't in this round.";
    this.#set("reveal", i); this.#wire.cast({ t: "room", room: this.info() });
  }
  #endReveal() { if (this.#meta.reveal !== -1) this.#set("reveal", -1); }
  /** Clears players and scores, and unlocks the room, because everyone has to join again. The bank, the settings and the list of used questions stay. */
  newGame() {
    for (const id of this.#players.keys()) { this.#wire.to(id, { t: "bye", why: "new-game" }); this.#changed.delete(id); this.#removed.add(id); }
    this.#players.clear(); this.#rounds = []; this.#plays = []; this.#rejects.clear(); this.#online.clear(); this.#goneSince.clear(); this.#tries.clear(); this.#untouched.clear(); this.#checkers.clear();
    this.#store.clearGame(); this.#rejectsChanged = false; this.#deskChanged = true;
    this.#set("phase", "lobby"); this.#set("locked", false); this.#endReveal();
    this.#wire.cast({ t: "room", room: this.info() });
  }

  // ---------------------------------------------------------------- what everyone can see

  info(): RoomInfo {
    const round = this.#round;
    return { code: this.#meta.code, phase: this.phase, round: this.#rounds.length, settings: round?.settings ?? this.#meta.settings, wait: this.phase === "countdown" ? Math.max(0, round!.openAt - this.#now()) : 0,
      locked: this.#meta.locked, veiled: this.#meta.veiled, reveal: this.#meta.reveal };
  }
  rows(): Row[] { return [...this.#players.values()].map((p) => this.#row(p)); }
  #row(p: Player): Row {
    const sum = (got: Got[], key: "pts" | "ms") => got.reduce((s, g) => s + g[key], 0);
    const play = this.#here.get(p.id), before = this.#plays.slice(0, -1).flatMap((plays) => plays.get(p.id)?.got ?? []);
    const q = play ? play.got.map((g) => g.pts) : [];
    if (play && !play.f && play.st === "q" && this.phase === "open") q.push(-1);
    return { id: p.id, n: p.name, b: p.buddy, q, ms: sum(play?.got ?? [], "ms"), pt: sum(before, "pts"), pm: sum(before, "ms"), f: play?.f ?? 0 };
  }
  get #closed() { return this.phase === "closed" || this.phase === "podium"; }
  /** The accepted answers to one question of the last round. Locked until the round is closed. */
  answers(i: number): Record<string, string[]> | null {
    const q = this.#closed ? this.#round?.qs[i] : undefined;
    return q ? Object.fromEntries(POINTS.map((p) => [String(p), (q.tiers[p] ?? []).map((all) => all[0])])) : null;
  }
  /** One player's answers in the last round. Locked until the round is closed. */
  sheet(id: string): RecapItem[] | null { return this.#closed && this.#here.has(id) ? this.#recap(id) : null; }
  #recap(id: string): RecapItem[] {
    const mine = this.#here.get(id)!.got;
    return this.#round!.qs.map(({ category, text }, i) => {
      const got = mine[i] ?? { typed: "", name: "", pts: 0, ms: 0 };
      if (!this.#closed || !got.name) return { ...got, category, text };
      let same = -1; // not counting the player
      for (const play of this.#here.values()) if (play.got[i]?.name === got.name) same++;
      return { ...got, category, text, same };
    });
  }
  #sendRecap(id: string) { this.#wire.to(id, { t: "recap", round: this.#rounds.length, open: !this.#closed, items: this.#recap(id) }); }
  /** The rarest and the most common answer to each question of the last round. Undefined until the round is closed. */
  #best(): Best[] | undefined {
    if (!this.#closed) return undefined;
    return this.#round!.qs.map(({ category, text }, i) => {
      const said = new Map<string, { name: string; pts: number; by: { who: string; ms: number }[] }>();
      let of = 0, blank = 0;
      for (const [id, { got }] of this.#here) {
        const g = got[i];
        if (!g) continue; // didn't get that far
        of++;
        if (!g.pts) { blank++; continue; }
        if (!said.has(g.name)) said.set(g.name, { name: g.name, pts: g.pts, by: [] });
        said.get(g.name)!.by.push({ who: this.#players.get(id)!.name, ms: g.ms });
      }
      const list = [...said.values()], quickest = (a: { by: { ms: number }[] }) => Math.min(...a.by.map((x) => x.ms));
      const [deep] = list.toSorted((a, b) => b.pts - a.pts || a.by.length - b.by.length || quickest(a) - quickest(b)), [top] = list.toSorted((a, b) => b.by.length - a.by.length || a.pts - b.pts);
      return { category, text, of, blank,
        ...(deep && { deep: { name: deep.name, pts: deep.pts, who: deep.by.toSorted((a, b) => a.ms - b.ms).slice(0, 3).map((x) => x.who), n: deep.by.length } }),
        ...(top?.by.length > 1 && { top: { name: top.name, pts: top.pts, n: top.by.length } }) };
    });
  }
  /** The teams, the leader first. Undefined until the round is closed. */
  #teams(): Team[] | undefined {
    if (!this.#closed) return undefined;
    const rounds = this.#plays.map((plays) => BUDDIES.map((_, b) => {
      const scores = [...plays].filter(([id, play]) => play.f && this.#players.get(id)?.buddy === b).map(([, { got }]) => got.reduce((s, g) => s + g.pts, 0));
      return { n: scores.length, average: scores.length ? scores.reduce((s, x) => s + x, 0) / scores.length : 0 };
    })), last = rounds.at(-1)!;
    return BUDDIES.map((_, b) => ({ b, played: rounds.some((r) => r[b].n), total: rounds.reduce((s, r) => s + r[b].average, 0) }))
      .filter((t) => t.played).sort((x, y) => y.total - x.total)
      .map(({ b, total }) => ({ b, n: last[b].n, round: Math.round(last[b].average), total: Math.round(total) }));
  }
  /** Also after a change by the host: a new name or an accepted answer has to reach the projector. */
  #sendBest() { const items = this.#best(), teams = this.#teams(); if (items && teams) this.#wire.cast({ t: "best", round: this.#rounds.length, items, teams }); }

  // ---------------------------------------------------------------- the draw

  #isOn = (id: string) => this.#bank.get(id)?.on ?? false;
  /** drawRound only looks at the id and the category, so it doesn't need the answers. */
  #drawable = (test: (q: Line) => boolean = () => true) => [...this.#bank.values()].filter((q) => q.on && test(q)) as unknown as Question[];
  #draw() { this.#set("next", drawRound(this.#drawable(), this.#meta.used, this.#meta.settings.perRound, this.#meta.pins).map((q) => q.id)); this.#deskChanged = true; }
  /** Keeps what is drawn and still valid, and fills the gaps. */
  #fill() {
    const size = this.#meta.settings.perRound, keep = this.#meta.next.filter(this.#isOn).slice(0, size);
    const fresh = drawRound(this.#drawable(), this.#meta.used, size, keep).map((q) => q.id).filter((id) => !keep.includes(id));
    const next = this.#meta.next.slice(0, size).map((id) => (keep.includes(id) ? id : fresh.shift())).filter((id) => id !== undefined);
    this.#set("next", [...next, ...fresh]); this.#deskChanged = true;
  }
  drawn(): DrawnQuestion[] {
    return this.#meta.next.map((id) => this.#bank.get(id)!).map(({ id, category, text }) => ({ id, category, text, pinned: this.#meta.pins.includes(id), used: this.#meta.used.includes(id) }));
  }
  redraw() { this.#draw(); }
  swap(id: string): Outcome {
    const at = this.#meta.next.indexOf(id), category = this.#bank.get(id)?.category;
    if (at < 0) return "That question isn't in the next round any more.";
    const [other] = drawRound(this.#drawable((q) => q.category === category && !this.#meta.next.includes(q.id) && !this.#meta.used.includes(q.id)), [], 1);
    if (!other) return `There is no unused question left in ${category}.`;
    this.#set("pins", this.#meta.pins.filter((p) => p !== id));
    this.#set("next", this.#meta.next.with(at, other.id)); this.#deskChanged = true;
  }
  pin(id: string, on: boolean): Outcome {
    const pins = this.#meta.pins.filter((p) => p !== id), next = this.#meta.next, q = this.#bank.get(id);
    if (on) {
      if (!q) return "That question has been deleted.";
      if (!q.on) return "Switch the question on first.";
      if (!next.includes(id)) {
        const free = next.filter((x) => !pins.includes(x));
        const out = free.find((x) => this.#bank.get(x)!.category === q.category) ?? free.at(-1);
        if (!out) return "Every question in the next round is pinned already.";
        this.#set("next", next.with(next.indexOf(out), id));
      }
      pins.push(id);
    }
    this.#set("pins", pins); this.#deskChanged = true;
  }
  unuse() { this.#set("used", []); this.#deskChanged = true; }

  // ---------------------------------------------------------------- the host's desk

  desk(): HostDesk {
    const on = this.#drawable(), used = new Set(this.#meta.used);
    const rejects = [...this.#rejects.values()].map((r) => ({ round: r.round, id: r.id, question: this.#rounds[r.round - 1]?.qs.find((q) => q.id === r.id)?.text ?? "", text: r.text, people: r.by.length }));
    return { next: this.#meta.next.length, total: on.length, unused: on.filter((q) => !used.has(q.id)).length, joined: this.#players.size, online: this.#online.size, settings: this.#meta.settings,
      rejected: rejects.length, rejects: rejects.sort((a, b) => b.round - a.round || b.people - a.people || (a.text < b.text ? -1 : 1)).slice(0, 300) };
  }
  rename(id: string, name: string): Outcome {
    const p = this.#players.get(id), wanted = cut(visible(name), NAME_MAX);
    if (!p) return "That player has left.";
    if (!wanted) return "Type a name first.";
    p.name = this.#freeName(wanted, id);
    this.#store.player(p); this.#changed.add(id); this.#wire.to(id, { t: "name", name: p.name }); this.#sendBest();
  }
  remove(id: string): Outcome {
    if (!this.#players.delete(id)) return "That player has left.";
    this.#wire.to(id, { t: "bye", why: "removed" });
    this.#store.dropPlayer(id);
    for (const plays of this.#plays) plays.delete(id);
    this.#online.delete(id); this.#goneSince.delete(id); this.#tries.delete(id); this.#untouched.delete(id); this.#changed.delete(id);
    this.#removed.add(id); this.#deskChanged = true;
    this.#sendBest(); this.#closeIfDone();
  }

  #list(q: Question, player: string, typed: string) {
    const key = rejectKey(this.#rounds.length, q.id, typed), known = this.#rejects.get(key), tries = this.#tries.get(player);
    if (known?.by.some(([p]) => p === player) || (tries && tries.listed >= MAX_REJECTS_EACH) || (!known && this.#rejects.size >= MAX_REJECTS)) return;
    if (known) known.by.push([player, typed]);
    else this.#rejects.set(key, { round: this.#rounds.length, id: q.id, text: typed, by: [[player, typed]] });
    if (tries) tries.listed++;
    this.#rejectsChanged = this.#deskChanged = true;
  }
  accept(round: number, id: string, text: string, points: number): Outcome {
    if (!(POINTS as readonly number[]).includes(points)) return "Choose one of the tiers.";
    return this.#admit(round, id, text, (q, name) => { (q.tiers[points] ??= []).push([name]); return { name, pts: points }; });
  }
  /** `answer` is any spelling of an answer that is already in the bank. */
  alias(round: number, id: string, text: string, answer: string): Outcome {
    return this.#admit(round, id, text, (q, name) => {
      for (const pts of POINTS) for (const all of q.tiers[pts] ?? []) if (all.some((x) => fold(x) === fold(answer))) { all.push(name); return { name: all[0], pts }; }
      return `"${answer}" isn't one of this question's answers.`;
    });
  }
  dismiss(round: number, id: string, text: string) { if (this.#rejects.delete(rejectKey(round, id, text))) this.#rejectsChanged = this.#deskChanged = true; }
  /** Adds a rejected answer to the bank and to its round, and pays everyone who typed it and ended that question on 0. */
  #admit(n: number, id: string, text: string, add: (q: Question, name: string) => { name: string; pts: number } | string): Outcome {
    const key = rejectKey(n, id, text), entry = this.#rejects.get(key), round = this.#rounds[n - 1];
    if (!entry || !round) return "That answer isn't on the list any more.";
    const name = entry.text.replace(/[;|]+/g, " ").replace(/\s+/g, " ").trim() || entry.text; // ; and | separate answers in the bank
    const i = round.qs.findIndex((q) => q.id === id), saved = this.#store.question(id), latest = n === this.#rounds.length ? round.qs[i] : undefined;
    const answer = latest ? add(latest, name) : saved ? add(saved, name) : "That question has been deleted.";
    if (typeof answer === "string") return answer;
    if (latest) { this.#store.round(round); this.#checkers.delete(id); if (saved) add(saved, name); }
    if (saved) { this.#store.putQuestion(saved); this.#bank.set(id, line(saved)); }
    for (const [player, typed] of entry.by) {
      const play = this.#plays[n - 1].get(player), had = play?.got[i];
      if (!play) continue;
      if (had?.pts === 0) {
        const got = (play.got[i] = { ...answer, typed, ms: had.ms });
        this.#keep(player, play, n); this.#wire.to(player, { t: "credit", round: n, i, got });
        if (latest && (play.f || this.#closed)) this.#sendRecap(player);
      } else if (!had && latest && play.st === "q" && play.got.length === i && !(play.owed && play.owed.pts >= answer.pts)) {
        play.owed = { ...answer, typed, ms: round.settings.seconds * 1000 };
        this.#keep(player, play, n);
      }
    }
    this.#rejects.delete(key);
    this.#sendBest(); // an earlier round counts towards the teams
    this.#rejectsChanged = this.#deskChanged = true;
  }

  saveSettings(input: unknown) {
    this.#set("settings", cleanSettings(input, this.#meta.settings));
    this.#fill();
    if (!this.#rounds.length) this.#wire.cast({ t: "room", room: this.info() });
  }
  bankLines(): BankLine[] {
    const pins = new Set(this.#meta.pins), used = new Set(this.#meta.used);
    return [...this.#bank.values()].map((q) => ({ ...q, pinned: pins.has(q.id), used: used.has(q.id) }));
  }
  question(id: string) { return this.#store.question(id); }
  #tidyDraw() { this.#set("pins", this.#meta.pins.filter(this.#isOn)); this.#fill(); }
  saveQuestion(q: BankQuestion) { this.#store.putQuestion(q); this.#bank.set(q.id, line(q)); this.#tidyDraw(); }
  switchQuestion(id: string, on: boolean): Outcome {
    const q = this.#store.question(id);
    if (!q) return "That question has been deleted.";
    this.saveQuestion({ ...q, on });
  }
  dropQuestion(id: string) { this.#store.dropQuestion(id); this.#bank.delete(id); this.#tidyDraw(); }
  /** Replaces the whole bank, saving only what is different. */
  importBank(list: BankQuestion[]) {
    const ids = new Set(list.map((q) => q.id));
    for (const id of this.#bank.keys()) if (!ids.has(id)) this.#store.dropQuestion(id);
    for (const q of list) if (JSON.stringify(this.#store.question(q.id)) !== JSON.stringify(q)) this.#store.putQuestion(q);
    this.#bank = new Map(list.map((q) => [q.id, line(q)]));
    this.#tidyDraw();
  }
  results(): ResultLine[] {
    return this.rows().sort(compareRows("overall")).map((r) => ({ name: r.n, buddy: BUDDIES[r.b], total: totalScore(r), ms: r.pm + r.ms, rounds: this.#plays.map((plays) => plays.get(r.id)?.got ?? null) }));
  }

  // ---------------------------------------------------------------- time

  /** When tick() next has something to do, or null. */
  nextDue(): number | null {
    const now = this.#now(), due: number[] = [];
    if (this.phase === "countdown") due.push(this.#round!.openAt);
    if (this.phase === "open") {
      for (const [id, play] of this.#here) {
        if (play.f) continue;
        if (play.st === "q") due.push(this.#clock(play).ends + TIME.late);
        else if (this.#online.has(id)) due.push(play.at + this.#pause(play));
      }
      // Later than that, a missing phone no longer matters by itself: the round closes when the last of the others finishes.
      for (const since of this.#goneSince.values()) if (since + TIME.gone > now) due.push(since + TIME.gone);
    }
    if (this.#changed.size || this.#removed.size || this.#deskChanged) due.push(this.#boardAt + TIME.board);
    if (this.#rejectsChanged) due.push(this.#rejectsAt + TIME.rejects);
    if (this.#players.size || this.#rounds.length) due.push(this.#meta.lastUsed + TIME.keep);
    return due.length ? Math.max(now, Math.min(...due)) : null;
  }
  tick() {
    const now = this.#now();
    if (this.phase === "countdown" && now >= this.#round!.openAt) this.#letIn();
    if (this.phase === "open") {
      for (const [id, play] of this.#here) {
        if (play.f) continue;
        if (play.st === "q") { if (now >= this.#clock(play).ends + TIME.late) this.#miss(id, play); }
        else if (this.#online.has(id) && now >= play.at + this.#pause(play)) this.#ask(id, play);
      }
      this.#closeIfDone();
    }
    if (now - this.#boardAt >= TIME.board) this.#sendChanges();
    if (this.#rejectsChanged && now - this.#rejectsAt >= TIME.rejects) {
      this.#store.rejects([...this.#rejects.values()]);
      this.#rejectsChanged = false; this.#rejectsAt = now;
    }
    if ((this.#players.size || this.#rounds.length) && now - this.#meta.lastUsed >= TIME.keep) this.newGame();
  }
  /** At most once a second, and only the rows that changed. */
  #sendChanges() {
    if (this.#changed.size || this.#removed.size) {
      const rows = [...this.#changed].map((id) => this.#players.get(id)).filter((p) => p !== undefined).map((p) => this.#row(p));
      this.#wire.cast({ t: "rows", rows, gone: [...this.#removed] });
      this.#changed.clear(); this.#removed.clear(); this.#boardAt = this.#now();
    }
    if (this.#deskChanged) { this.#wire.host({ t: "desk", desk: this.desk() }); this.#deskChanged = false; this.#boardAt = this.#now(); }
  }
}
