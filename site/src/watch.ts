/** What the projector and the host page know: the room and everyone's rows. */
import { signal } from "@preact/signals";
import type { Best, RoomInfo, Row, Team, ToClient, ToServer } from "../../shared/protocol.ts";
import { Link } from "./link.ts";

export class Watcher {
  readonly room = signal<RoomInfo | null>(null);
  readonly rows = signal<Row[]>([]);
  /** The rarest answers of the round that has just ended. */
  readonly best = signal<Best[]>([]);
  /** The team scores after it, the leader first. They stay for the podium. */
  readonly teams = signal<Team[]>([]);
  readonly closed = signal(false); // the host hasn't opened the room yet
  /** When the first question comes, on this computer's own clock. */
  readonly starts = signal(0);
  readonly link: Link;
  constructor(code: string, hello: () => ToServer, also: (msg: ToClient) => void = () => {}) {
    this.link = new Link(code, hello, (msg) => {
      if (msg.t === "closed-door") this.closed.value = true;
      if (msg.t === "room" && this.closed.value) this.link.send(hello()); // the host has just opened the room, so ask again
      if (msg.t === "hi" || msg.t === "room") { this.room.value = msg.room; this.closed.value = false; this.starts.value = performance.now() + msg.room.wait; }
      if (msg.t === "hi") { this.rows.value = msg.rows; this.best.value = msg.best ?? []; this.teams.value = msg.teams ?? []; }
      if (msg.t === "room" && msg.room.phase !== "closed") { this.best.value = []; if (msg.room.phase !== "podium") this.teams.value = []; }
      if (msg.t === "best") { this.best.value = msg.items; this.teams.value = msg.teams ?? []; }
      if (msg.t === "rows") { const now = new Map(this.rows.value.map((r) => [r.id, r])); for (const r of msg.rows) now.set(r.id, r); for (const id of msg.gone) now.delete(id); this.rows.value = [...now.values()]; }
      also(msg);
    });
  }
}
