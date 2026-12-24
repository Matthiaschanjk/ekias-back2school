/** What a room saves, and the few ways it is saved. The game logic only knows this interface, never the database. */
import type { Question } from "./game-rules.ts";
import type { BankQuestion } from "../../shared/bank-csv.ts";
import type { Got, Phase } from "../../shared/protocol.ts";
import { DEFAULTS, type Settings } from "../../shared/settings.ts";

/** no: the order in which people joined. */
export type Player = { id: string; token: string; name: string; buddy: number; no: number };
/**
 * One player's round. st "q": question number got.length has been on screen since `at`. st "r": the result of the last one has.
 * f: finished. owed: the host accepted a guess of theirs while they were still on that question.
 */
export type Play = { got: Got[]; st: "q" | "r"; at: number; f: 0 | 1; owed?: Got };
/** A round keeps its own copy of its questions and settings, so later edits can't change it. */
export type Round = { n: number; qs: Question[]; settings: Settings; openAt: number; closedAt: number };
/** by: who typed it, and exactly how. */
export type Rejected = { round: number; id: string; text: string; by: [player: string, typed: string][] };
/** A question without its answers: all the draw and the host's list need. */
export type Line = { id: string; category: string; text: string; on: boolean; answers: number };

export type Meta = { code: string; phase: Phase; settings: Settings; used: string[]; next: string[]; pins: string[]; lastUsed: number; joins: number; locked: boolean; veiled: boolean; reveal: number };
export type Save = { meta: Meta; bank: Line[]; players: Player[]; plays: { round: number; player: string; play: Play }[]; rounds: Round[]; rejects: Rejected[] };

export interface Store {
  meta<K extends keyof Meta>(key: K, value: Meta[K]): void;
  player(p: Player): void;
  dropPlayer(id: string): void;
  play(round: number, player: string, play: Play): void;
  round(r: Round): void;
  rejects(list: Rejected[]): void;
  /** Players, scores, rounds and rejected answers. The bank, the settings and the used list stay. */
  clearGame(): void;
  question(id: string): BankQuestion | null;
  putQuestion(q: BankQuestion): void;
  dropQuestion(id: string): void;
}

export const emptySave = (): Omit<Save, "bank"> => ({
  meta: { code: "", phase: "lobby", settings: DEFAULTS, used: [], next: [], pins: [], lastUsed: 0, joins: 0, locked: false, veiled: false, reveal: -1 },
  players: [], plays: [], rounds: [], rejects: [],
});

export const line = (q: BankQuestion): Line => ({ id: q.id, category: q.category, text: q.text, on: q.on, answers: Object.values(q.tiers).flat().length });
