/** The Durable Object behind one room. It connects phones, storage and timers to the game, and decides nothing about the game itself. */
import { DurableObject } from "cloudflare:workers";
import type { Question } from "./game-rules.ts";
import { Game, type Wire } from "./game.ts";
import { SqlStore } from "./sql-store.ts";
import { hostPass, isHostPass, sameText } from "./host-pass.ts";
import { cleanQuestion } from "../../shared/bank-csv.ts";
import { TIME, type HostAction, type ToClient, type ToServer } from "../../shared/protocol.ts";
import seed from "../questions.json";

export interface Env { ROOM: DurableObjectNamespace<Room>; SITE_ORIGIN: string; HOST_PIN?: string; TEST_PIN?: string }
/** Who is on a connection. It is stored with the connection, so it survives the room going to sleep. */
type Seat = { as: "new" | "player" | "screen" | "host"; code: string; since: number; id?: string };

const PHONE_MESSAGE = 1_000, HOST_MESSAGE = 8_000_000; // characters
const WRONG_PINS = 10; // per minute and room, never per address: everyone at the event shares one

export class Room extends DurableObject<Env> {
  #store = new SqlStore(this.ctx.storage.sql as unknown as ConstructorParameters<typeof SqlStore>[0]);
  #game: Game | null = null;
  #phones = new Map<string, WebSocket>();
  #pace = new WeakMap<WebSocket, { left: number; at: number }>();
  #wrongPins: number[] = [];
  #timer: number | null = null;
  #alarmAt = 0;
  #checkedAt = 0;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong")); // answered without waking the room
    if (this.#store.exists()) this.#begin();
  }

  #wire: Wire = {
    to: (player, msg) => { const ws = this.#phones.get(player); if (ws) this.#send(ws, msg); },
    cast: (msg) => this.#cast(msg, msg.t === "room" ? () => true : (seat) => seat.as !== "new"),
    host: (msg) => this.#cast(msg.t === "desk" ? { t: "desk", desk: { ...msg.desk, written: this.#store.written } } : msg, (seat) => seat.as === "host"),
  };
  #send(ws: WebSocket, msg: ToClient | string) { try { ws.send(typeof msg === "string" ? msg : JSON.stringify(msg)); } catch { /* it has just closed */ } }
  #cast(msg: ToClient, who: (seat: Seat) => boolean) {
    const text = JSON.stringify(msg);
    for (const ws of this.ctx.getWebSockets()) if (who(this.#seat(ws))) this.#send(ws, text);
  }
  #seat(ws: WebSocket): Seat { return ws.deserializeAttachment() ?? { as: "new", code: "", since: 0 }; }

  /** Picks up where the room left off: after waking up, after a crash, and after a redeploy. */
  #begin() {
    for (const ws of this.ctx.getWebSockets()) { const seat = this.#seat(ws); if (seat.id) this.#phones.set(seat.id, ws); }
    this.#game = new Game(this.#wire, this.#store, () => Date.now(), this.#store.load(), this.#phones.keys());
    this.#warm(); this.#plan();
  }

  // ---------------------------------------------------------------- time

  #plan() {
    clearTimeout(this.#timer);
    const game = this.#game, due = game?.nextDue() ?? null, now = Date.now();
    if (!game || due === null) return;
    const running = game.phase === "countdown" || game.phase === "open";
    // While nothing is due soon there is no timer, so the room can sleep. During a round it also looks for silent phones.
    const wait = running ? Math.min(due - now, 5_000) : due - now;
    if (wait < 60_000) this.#timer = setTimeout(() => this.#wake(), Math.max(0, wait));
    // An alarm wakes the room even if it was stopped: soon during a round, or a week later to clean up.
    const alarm = running ? now + 30_000 : due + 1_000;
    if (running ? this.#alarmAt < now || this.#alarmAt > alarm + 5_000 : wait >= 60_000 && Math.abs(this.#alarmAt - alarm) > 3_600_000) { this.#alarmAt = alarm; void this.ctx.storage.setAlarm(alarm); }
  }
  #wake() {
    const game = this.#game;
    if (!game) return;
    if (game.phase === "countdown" && !game.info().wait) this.#letGo(TIME.asleep); // the round is about to open
    else if (Date.now() - this.#checkedAt >= 5_000) this.#letGo(TIME.silent);
    game.tick(); this.#plan();
  }
  /** Phones that have said nothing for so long have dropped, whatever their connection says. They come back by themselves. */
  #letGo(after: number) {
    const now = this.#checkedAt = Date.now();
    for (const ws of this.#phones.values()) {
      const heard = Math.max(this.#seat(ws).since, this.#pace.get(ws)?.at ?? 0, this.ctx.getWebSocketAutoResponseTimestamp(ws)?.getTime() ?? 0);
      if (now - heard > after) { this.#leave(ws); try { ws.close(4002, "silent"); } catch { /* already closed */ } }
    }
  }
  override alarm() { this.#alarmAt = 0; this.#wake(); }
  /** Prepares the round's questions one at a time, leaving gaps for other messages. */
  #warm() { if (this.#game?.warm()) setTimeout(() => this.#warm(), 25); }

  // ---------------------------------------------------------------- connections

  override async fetch(request: Request) {
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ as: "new", code: new URL(request.url).pathname.split("/").at(-1)!, since: Date.now() } satisfies Seat);
    return new Response(null, { status: 101, webSocket: client });
  }
  override webSocketClose(ws: WebSocket, code: number) {
    try { ws.close(code === 1005 || code === 1006 ? 1000 : code); } catch { /* it is closed completely already */ }
    this.#leave(ws); this.#plan();
  }
  override webSocketError(ws: WebSocket) { this.#leave(ws); this.#plan(); }
  #leave(ws: WebSocket) {
    const { id } = this.#seat(ws);
    if (id && this.#phones.get(id) === ws) { this.#phones.delete(id); this.#game?.disconnect(id); }
  }
  #sit(ws: WebSocket, seat: Partial<Seat>) { ws.serializeAttachment({ ...this.#seat(ws), ...seat }); }
  #seatPlayer(ws: WebSocket, id: string) {
    const other = this.#phones.get(id);
    this.#phones.set(id, ws); this.#sit(ws, { as: "player", id, since: Date.now() });
    if (other && other !== ws) { // the same player in a second tab: the newest one plays
      this.#send(other, { t: "bye", why: "elsewhere" }); other.serializeAttachment({ ...this.#seat(other), as: "new", id: undefined });
      try { other.close(4000, "elsewhere"); } catch { /* already closed */ }
    }
    this.#game!.connect(id);
  }

  /** Up to 20 messages at once and 5 a second after that: far more than anyone can type, but it stops a script. */
  #tooFast(ws: WebSocket) {
    const now = Date.now(), pace = this.#pace.get(ws) ?? { left: 20, at: now };
    pace.left = Math.min(20, pace.left + ((now - pace.at) / 1000) * 5) - 1; pace.at = now;
    this.#pace.set(ws, pace);
    return pace.left < 0;
  }

  override async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    const seat = this.#seat(ws);
    if (typeof raw !== "string" || raw.length > (seat.as === "host" ? HOST_MESSAGE : PHONE_MESSAGE)) return ws.close(1009, "too long");
    if (seat.as !== "host" && this.#tooFast(ws)) return;
    let msg: ToServer;
    try { msg = JSON.parse(raw); } catch { return; }
    if (typeof msg !== "object" || msg === null) return;
    if (msg.t === "hello" && msg.as === "host") await this.#hostIn(ws, seat, msg);
    else this.#handle(ws, seat, msg);
    this.#plan();
  }

  #handle(ws: WebSocket, seat: Seat, msg: ToServer) {
    const game = this.#game;
    if (!game?.isOpen) return this.#send(ws, { t: "closed-door", why: "no-room" });
    const i = "i" in msg && Number.isInteger(msg.i) ? msg.i : -1, n = "n" in msg && Number.isInteger(msg.n) ? msg.n : undefined;
    switch (msg.t) {
      case "hello": {
        const me = msg.as === "player" && typeof msg.token === "string" ? game.who(msg.token) : null;
        if (me) return this.#seatPlayer(ws, me.id);
        if (msg.as === "screen") { this.#sit(ws, { as: "screen" }); return this.#send(ws, game.hi()); }
        return this.#send(ws, { t: "hi", room: game.info(), got: [], rows: [] }); // someone who hasn't typed a name yet
      }
      case "join": {
        if (seat.as === "host" || seat.as === "screen" || (seat.id && game.has(seat.id)) || typeof msg.name !== "string") return;
        const me = game.join(msg.name, Number(msg.buddy));
        return "error" in me ? this.#send(ws, { t: "closed-door", why: me.error }) : this.#seatPlayer(ws, me.id);
      }
      case "guess": if (seat.id && typeof msg.text === "string") game.guess(seat.id, i, msg.text, n); return;
      case "next": if (seat.id) game.next(seat.id, i, n); return;
      case "up": if (seat.id) game.up(seat.id, i); return;
      case "answers": if (seat.as !== "new") this.#send(ws, { t: "answers", n: n ?? 0, i, tiers: game.answers(i) }); return;
      case "player": if (seat.as !== "new") this.#send(ws, { t: "player", n: n ?? 0, id: String(msg.id), items: game.sheet(String(msg.id)) }); return;
      case "host": if (seat.as === "host") this.#send(ws, { t: "host", n: n ?? 0, ...this.#act(game, msg) }); return;
    }
  }

  // ---------------------------------------------------------------- the host

  /** The TEST room has a PIN of its own, so that load tests never need the real one. */
  #pins(code: string) { return [this.env.HOST_PIN, code === "TEST" ? this.env.TEST_PIN : undefined].filter((pin): pin is string => !!pin); }

  async #hostIn(ws: WebSocket, seat: Seat, msg: { pin?: string; pass?: string }) {
    const pins = this.#pins(seat.code), now = Date.now(), say = (error: string) => this.#send(ws, { t: "host-in", error });
    if (!pins.length) return say("This server has no host PIN yet. Set it with: npx wrangler secret put HOST_PIN");
    let pass: string | undefined;
    if (typeof msg.pass === "string") { for (const pin of pins) if (await isHostPass(msg.pass, pin, seat.code)) pass = msg.pass; if (!pass) return say(""); }
    else {
      this.#wrongPins = this.#wrongPins.filter((at) => now - at < 60_000);
      if (this.#wrongPins.length >= WRONG_PINS) return say("Too many wrong PINs. Wait a minute and try again.");
      const pin = pins.find((p) => sameText(String(msg.pin ?? ""), p));
      if (!pin) {
        this.#wrongPins.push(now);
        setTimeout(() => {}, 60_000); // a waiting timer keeps the room awake, or it would fall asleep and forget the count
        return say("That PIN isn't right.");
      }
      pass = await hostPass(pin, seat.code);
    }
    if (!this.#game) { // the first time this room is opened
      this.#store.create(seed as Question[]);
      this.#begin();
    }
    const opening = !this.#game!.isOpen;
    this.#game!.open(seat.code);
    this.#sit(ws, { as: "host" });
    this.#send(ws, { t: "host-in", pass }); this.#send(ws, this.#game!.hi()); this.#send(ws, { t: "desk", desk: { ...this.#game!.desk(), written: this.#store.written } });
    if (opening) this.#cast({ t: "room", room: this.#game!.info() }, (s) => s.as === "new"); // phones that were waiting at the door
  }

  #act(game: Game, msg: HostAction): { error?: string; data?: unknown } {
    const id = "id" in msg ? String(msg.id) : "", done = (error: string | undefined | void) => (error ? { error } : {});
    switch (msg.do) {
      case "start": { const error = game.start(); this.#warm(); return done(error); }
      case "end": return done(game.end());
      case "podium": return done(game.podium());
      case "new-game": {
        const phones = [...this.#phones.values()];
        game.newGame(); this.#phones.clear();
        for (const ws of phones) this.#sit(ws, { as: "new", id: undefined });
        return {};
      }
      case "lock": return done(game.lock(msg.on === true));
      case "veil": return done(game.veil(msg.on === true));
      case "reveal": return done(game.reveal(Number(msg.i)));
      case "drawn": return { data: game.drawn() };
      case "swap": return done(game.swap(id));
      case "redraw": return done(game.redraw());
      case "pin": return done(game.pin(id, msg.on === true));
      case "unuse": return done(game.unuse());
      case "rename": return done(game.rename(id, String(msg.name)));
      case "remove": {
        const ws = this.#phones.get(id), error = game.remove(id);
        if (ws) { this.#phones.delete(id); this.#sit(ws, { as: "new", id: undefined }); }
        return done(error);
      }
      case "accept": return done(game.accept(Number(msg.round), id, String(msg.text), Number(msg.points)));
      case "alias": return done(game.alias(Number(msg.round), id, String(msg.text), String(msg.answer)));
      case "dismiss": return done(game.dismiss(Number(msg.round), id, String(msg.text)));
      case "settings": return done(game.saveSettings(msg.settings));
      case "bank": return { data: game.bankLines() };
      case "question": return { data: game.question(id) };
      case "export": return { data: this.#store.all() };
      case "save": { const q = cleanQuestion(msg.question); return typeof q === "string" ? { error: q } : done(game.saveQuestion(q)); }
      case "switch": return done(game.switchQuestion(id, msg.on === true));
      case "delete": return done(game.dropQuestion(id));
      case "import": {
        const list = Array.isArray(msg.questions) ? msg.questions.map(cleanQuestion) : [], bad = list.find((q) => typeof q === "string");
        if (bad || !list.length) return { error: bad ?? "There are no questions in that file." };
        const all = list.filter((q) => typeof q !== "string");
        if (new Set(all.map((q) => q.id)).size !== all.length) return { error: "Two questions have the same id." };
        return done(game.importBank(all));
      }
      case "results": return { data: game.results() };
      default: return { error: "The server doesn't know that action. Reload this page." };
    }
  }
}
