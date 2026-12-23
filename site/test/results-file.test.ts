import { expect, test } from "vitest";
import { parseCsv } from "../../shared/bank-csv.ts";
import { resultsFile } from "../src/host/results-file.ts";

const got = (typed: string, pts: number) => ({ typed, name: typed, pts, ms: 1_500 });
test("the results file has a line per player, best first, with every round and answer", () => {
  const file = resultsFile([
    { name: "Sam", buddy: "bear", total: 90, ms: 12_340, rounds: [[got("dog", 60), got("", 0)], [got("cat, big", 30)]] },
    { name: "Late", buddy: "lamp", total: 10, ms: 1_500, rounds: [null, [got("ant", 10)]] },
  ]);
  expect(parseCsv(file).map((r) => r.cells)).toEqual([
    ["Rank", "Name", "Buddy", "Total points", "Answering time (seconds)", "Round 1", "R1 Q1", "R1 Q2", "Round 2", "R2 Q1"],
    ["1", "Sam", "bear", "90", "12.3", "60", "dog (60)", "no answer (0)", "30", "cat, big (30)"],
    ["2", "Late", "lamp", "10", "1.5", "", "", "", "10", "ant (10)"],
  ]);
});
test("names and answers that look like spreadsheet formulas are made harmless", () => {
  const [, line] = parseCsv(resultsFile([{ name: '=HYPERLINK("x")', buddy: "bear", total: 0, ms: 0, rounds: [[got("+1", 0), got("@me", 0), got("-5", 0)]] }]));
  for (const cell of line.cells) expect(cell).not.toMatch(/^[=+@-]/);
  expect(line.cells[1]).toBe('\'=HYPERLINK("x")');
});
