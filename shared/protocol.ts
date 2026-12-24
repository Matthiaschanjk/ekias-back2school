/** What phones, the projector and the host page say to the server, and what it says back. Types and timings only. */
import type { BankQuestion } from "./bank-csv.ts";
import type { Settings } from "./settings.ts";

export const TIME = {
  countdown: 3_000,
  read: 3_000, // the question is visible before its clock starts
  late: 1_500, // answers may arrive this long after the clock ran out
  drop: 3_000, // the animation after an accepted answer
  card: 8_000, // then the result card stays this long, unless the player taps Next
  gone: 120_000, // a player missing this long doesn't hold up the round
  board: 1_000, // leaderboard updates go out at most this often
  rejects: 10_000, // rejected guesses are saved at most this often
  ping: 5_000, // phones say "ping" this often
  silent: 20_000, // and one that has said nothing for this long has dropped
  asleep: 8_000, // when a round opens it takes only this long: that phone went dark in the lobby, and starts when it is picked up
  keep: 7 * 86_400_000, // players and scores are deleted this long after the room was last used
} as const;

export const NAME_MAX = 16;
export const GUESS_MAX = 60;
export const BUDDIES = ["bear", "shark", "meatball", "lamp"] as const;

export type Phase = "lobby" | "countdown" | "open" | "closed" | "podium";
/**
 * wait: milliseconds until the first question, during the countdown. locked: nobody new can join. veiled: the projector shows no names.
 * reveal: the question whose answers the projector is showing, or -1 while it takes turns by itself.
 */
export type RoomInfo = { code: string; phase: Phase; round: number; settings: Settings; wait: number; locked?: boolean; veiled?: boolean; reveal?: number };
export type Me = { id: string; token: string; name: string; buddy: number };
/** One finished question. name is the bank's own spelling; it's empty and pts is 0 when the question was missed. */
export type Got = { typed: string; name: string; pts: number; ms: number };

/**
 * One line of the leaderboard.
 * q: a number per question reached this round. Points, 0 for a miss, -1 while answering.
 * ms: answering time this round. pt and pm: points and time from the other rounds. f: 1 once finished.
 */
export type Row = { id: string; n: string; b: number; q: number[]; ms: number; pt: number; pm: number; f: 0 | 1 };

/** same: how many other players gave the same answer. Only known once the round is closed. */
export type RecapItem = Got & { category: string; text: string; same?: number };
/**
 * What the room made of one question, for everyone to see once the round is closed. Answers are in the bank's own spelling.
 * deep: the rarest accepted answer, how many gave it, and who was first (three names at most). top: the most common one, if at least two gave it.
 * of: how many got as far as this question. blank: how many of them got nothing for it.
 */
export type Best = { category: string; text: string; deep?: { name: string; pts: number; who: string[]; n: number }; top?: { name: string; pts: number; n: number }; of: number; blank: number };
/**
 * Everyone with the same buddy, once a round is closed. round: the average score of those who finished it, and n: how many they were.
 * total: the averages of all rounds added up, so neither a small team nor someone who joins late is at a disadvantage.
 */
export type Team = { b: number; n: number; round: number; total: number };
export type DrawnQuestion = { id: string; category: string; text: string; pinned: boolean; used: boolean };
export type BankLine = { id: string; category: string; text: string; on: boolean; pinned: boolean; used: boolean; answers: number };
export type Reject = { round: number; id: string; question: string; text: string; people: number };
export type HostDesk = { next: number; total: number; unused: number; joined: number; online: number; rejects: Reject[]; /** how many are waiting; rejects holds the first 300 */ rejected: number; settings: Settings; /** database rows written since the server last started; the free plan allows 100,000 a day */ written?: number };
export type ResultLine = { name: string; buddy: string; total: number; ms: number; rounds: (Got[] | null)[] };

export type HostAction =
  | { do: "start" } | { do: "end" } | { do: "podium" } | { do: "new-game" }
  | { do: "lock"; on: boolean } | { do: "veil"; on: boolean } | { do: "reveal"; i: number }
  | { do: "drawn" } | { do: "swap"; id: string } | { do: "redraw" } | { do: "pin"; id: string; on: boolean } | { do: "unuse" }
  | { do: "rename"; id: string; name: string } | { do: "remove"; id: string }
  | { do: "accept"; round: number; id: string; text: string; points: number }
  | { do: "alias"; round: number; id: string; text: string; answer: string }
  | { do: "dismiss"; round: number; id: string; text: string }
  | { do: "settings"; settings: Settings }
  | { do: "bank" } | { do: "question"; id: string } | { do: "export" }
  | { do: "save"; question: BankQuestion } | { do: "switch"; id: string; on: boolean } | { do: "delete"; id: string }
  | { do: "import"; questions: BankQuestion[] }
  | { do: "results" };

export type ToServer =
  | { t: "hello"; as: "player"; token?: string }
  | { t: "hello"; as: "screen" }
  | { t: "hello"; as: "host"; pin?: string; pass?: string }
  | { t: "join"; name: string; buddy: number }
  | { t: "guess"; i: number; text: string; n?: number }
  | { t: "next"; i: number; n?: number }
  | { t: "up"; i: number } // this phone's clock has run out
  | { t: "answers"; i: number; n: number }
  | { t: "player"; id: string; n: number }
  | ({ t: "host"; n: number } & HostAction);

export type ToClient =
  | { t: "hi"; room: RoomInfo; me?: Me; got: Got[]; rows: Row[]; best?: Best[]; teams?: Team[] } // the full list, only on joining or reconnecting
  | { t: "closed-door"; why: "no-room" | "full" | "locked" | "name" }
  | { t: "room"; room: RoomInfo }
  | { t: "q"; i: number; category: string; text: string; read: number; left: number; n?: number }
  | { t: "hint"; i: number; text: string; n?: number }
  | { t: "no"; i: number; text: string; n?: number }
  | { t: "result"; i: number; got: Got; auto: number; again?: true; n?: number }
  | { t: "recap"; round: number; open: boolean; items: RecapItem[] }
  | { t: "best"; round: number; items: Best[]; teams: Team[] } // once a round is closed, and again if the host changes something in it
  | { t: "credit"; round: number; i: number; got: Got }
  | { t: "rows"; rows: Row[]; gone: string[] }
  | { t: "answers"; n: number; i: number; tiers: Record<string, string[]> | null }
  | { t: "player"; n: number; id: string; items: RecapItem[] | null }
  | { t: "name"; name: string }
  | { t: "bye"; why: "removed" | "new-game" | "elsewhere" }
  | { t: "host-in"; pass?: string; error?: string }
  | { t: "desk"; desk: HostDesk }
  | { t: "host"; n: number; error?: string; data?: unknown };
