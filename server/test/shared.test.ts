import { describe, expect, test } from "vitest";
import { buildIndex, check } from "../src/game-rules.ts";
import { hostPass, isHostPass, sameText } from "../src/host-pass.ts";
import { cleanQuestion, clashes, compareBanks, newId, parseAnswers, readBank, writeBank } from "../../shared/bank-csv.ts";
import { betterThan, compareRows, density, placeOf, roundScore, totalScore } from "../../shared/board.ts";
import { bands, cleanSettings, DEFAULTS } from "../../shared/settings.ts";
import type { Row } from "../../shared/protocol.ts";

const HEAD = "id,category,question,ignore_words,10,15,30,60,85,100\r\n";
const row = (id: string, q: number[], ms: number, pt = 0, pm = 0): Row => ({ id, n: id, b: 0, q, ms, pt, pm, f: 1 });

describe("the bank as a CSV file", () => {
  test("a file that is read and written again is the same, byte for byte", () => {
    const file = "\uFEFF" + HEAD + 'AA01,"Animals, big",Name a big animal,animal; beast,Elephant | african elephant; Whale,Giraffe,Rhino,"Moose | ""elk""",Saiga,Okapi\r\n';
    expect(writeBank(readBank(file).questions)).toBe(file);
  });
  test("answers can be typed one per line, with other spellings after a bar", () => {
    expect(parseAnswers("Doormat | welcome mat\n\n Gutter \nFootpath|trail")).toEqual([["Doormat", "welcome mat"], ["Gutter"], ["Footpath", "trail"]]);
  });
  test("a blank id gets the category's letters and the next free number", () => {
    const { questions } = readBank(HEAD + "PC01,Pencil Case,Name a pen,,a,b,c,d,e,f\n,Pencil Case,Name a case,,a,b,c,d,e,f\n,Brand New,Name a thing,,a,b,c,d,e,f\n");
    expect(questions.map((q) => q.id)).toEqual(["PC01", "PC02", "BN01"]);
  });
  test("a new category whose letters are taken gets different letters", () => {
    expect(newId("Purple Cats", ["PC01", "PC02"], [])).toMatch(/^PC[A-Z]+01$/);
  });
  test("problems carry the row number the spreadsheet shows", () => {
    const { problems } = readBank(HEAD + 'AA01,Animals,"Name an\nanimal",,a;b;c;d;e;f;g;h;i;j,,,,,\nAA01,Animals,Name a pet,,a,,,,,\nAA03,Animals,,,a,,,,,\nAA04,Animals,Name a bug,,,,,,,\n');
    expect(problems.filter((p) => p.stop).map((p) => p.row)).toEqual([3, 4, 5]);
  });
  test("a file without the right columns is stopped", () => {
    expect(readBank("id;category;question\nAA01;x;y\n").problems[0]).toMatchObject({ row: 1, stop: true, text: expect.stringContaining("semicolons") });
  });
  test("a file saved without UTF-8 is stopped", () => {
    expect(readBank(HEAD + "AA01,Food,Name a caf\uFFFD,,a,,,,,\n").problems.some((p) => p.stop && p.text.includes("UTF-8"))).toBe(true);
  });
  test("comparing two banks lists what an import would add, change and remove", () => {
    const bank = readBank(HEAD + "AA01,A,One,,a,,,,,\nAA02,A,Two,,b,,,,,\nAA03,A,Three,,c,,,,,\n").questions;
    const next = readBank(HEAD + "AA01,A,One,,a,,,,,\nAA02,A,Two,,b,,,x,,\nAA04,A,Four,,d,,,,,\n").questions;
    const { added, changed, removed } = compareBanks(bank, next);
    expect([added, changed, removed].map((l) => l.map((q) => q.id))).toEqual([["AA04"], ["AA02"], ["AA03"]]);
  });
  test("a name that another answer already takes is reported", () => {
    const { questions } = readBank(HEAD + "AA01,A,Name a mat,mat,Doormat,Rug | doormat,Bath,,,\n");
    expect(clashes(questions[0], { buildIndex, check })).toEqual(['"doormat" (15) counts as "Doormat" (10).']);
  });
});

describe("a question sent by the host page", () => {
  const good = { id: "AA01", category: "A", text: "Name a thing", ignore: ["thing"], tiers: { 10: [["Pen", "biro"]] }, on: true };
  test("comes out the same when it is fine, with every tier present", () => {
    expect(cleanQuestion(good)).toEqual({ ...good, tiers: { 10: [["Pen", "biro"]], 15: [], 30: [], 60: [], 85: [], 100: [] } });
  });
  test("loses blanks, extra spaces and the two characters that separate answers in the file", () => {
    expect(cleanQuestion({ ...good, tiers: { 10: [["  Pen ", ""], [], ["a;b", "c|d"]], 77: [["x"]] } })).toMatchObject({ tiers: { 10: [["Pen"], ["a b", "c d"]] } });
  });
  test("is refused with a reason when something is missing or isn't text", () => {
    for (const bad of [null, 5, {}, { ...good, id: "" }, { ...good, text: 7 }, { ...good, category: " " }, { ...good, tiers: {} }, { ...good, tiers: { 10: "Pen" } }]) expect(typeof cleanQuestion(bad)).toBe("string");
  });
});

describe("the host's pass", () => {
  test("works for its own room and PIN only", async () => {
    const pass = await hostPass("correct horse", "EKEA");
    expect(await isHostPass(pass, "correct horse", "EKEA")).toBe(true);
    expect(await isHostPass(pass, "correct horse", "TEST")).toBe(false);
    expect(await isHostPass(pass, "changed", "EKEA")).toBe(false);
    expect(pass).not.toContain("horse");
  });
  test("a PIN has to match completely", () => {
    expect([sameText("1234", "1234"), sameText("123", "1234"), sameText("12345", "1234"), sameText("", "1234"), sameText("1235", "1234")]).toEqual([true, false, false, false, false]);
  });
});

describe("the leaderboard", () => {
  test("a miss and a question in progress add nothing to the score", () => {
    expect(roundScore(row("a", [60, 0, 15, -1], 0))).toBe(75);
  });
  test("the overall score includes the round in progress", () => {
    expect(totalScore(row("a", [60, -1], 0, 200))).toBe(260);
  });
  test("a higher score comes first, and less answering time breaks a tie", () => {
    const rows = [row("slow", [30], 9000), row("low", [10], 100), row("fast", [30], 4000)];
    expect(rows.sort(compareRows("round")).map((r) => r.id)).toEqual(["fast", "slow", "low"]);
  });
  test("overall ranks by every round's points and time", () => {
    const rows = [row("a", [100], 1000, 0, 0), row("b", [10], 1000, 100, 5000), row("c", [10], 500, 100, 5000)];
    expect(rows.sort(compareRows("overall")).map((r) => r.id)).toEqual(["c", "b", "a"]);
  });
});

test("a place is the one on the leaderboard, whatever the list still says about the player", () => {
  const row = (id: string, points: number, ms = 0, before = 0): Row => ({ id, n: id, b: 0, q: [points], ms, pt: before, pm: 0, f: 0 });
  const rows = [row("a", 100), row("b", 60, 5_000), row("c", 60, 9_000), row("me", 0)];
  expect([row("me", 100, 1), row("me", 60, 7_000), row("me", 10)].map((me) => placeOf("round", me, rows))).toEqual([2, 3, 4]);
  expect(placeOf("overall", row("me", 10, 0, 500), rows)).toBe(1);
});

describe("the bell curve", () => {
  const area = (scores: number[], max = 700) => {
    const d = density(scores, max, 701);
    return d.reduce((s, y, i) => s + ((i === 0 || i === d.length - 1 ? y / 2 : y) * max) / (d.length - 1), 0);
  };
  test("nothing leaks past either end, so the area stays 1", () => {
    expect(area([0, 0, 5, 10])).toBeCloseTo(1, 2);
    expect(area([700, 690, 350])).toBeCloseTo(1, 2);
  });
  test("one score still gives a smooth bump, peaking at that score", () => {
    const d = density([350], 700, 71);
    expect(d.indexOf(Math.max(...d))).toBe(35);
  });
  test("the bandwidth follows the brief: at least 35, wider for spread-out scores", () => {
    const peak = (scores: number[]) => Math.max(...density(scores, 700, 701));
    expect(peak([350])).toBeCloseTo(1 / (35 * Math.sqrt(2 * Math.PI)), 5);
    // The SD of 200 and 500 is 300 / sqrt(2), so the bandwidth is 1.06 * 212.13 * 2 ** -0.2 = 195.75.
    const h = 1.06 * (300 / Math.SQRT2) * 2 ** -0.2, g = (x: number) => Math.exp(-0.5 * (x / h) ** 2) / (h * Math.sqrt(2 * Math.PI));
    const atZero = (2 * g(200) + 2 * g(500)) / 2; // each score counts twice at 0: itself and its mirror image
    expect(density([200, 500], 700, 701)[0]).toBeCloseTo(atZero, 7);
  });
  test("better than X% counts only the other finished players", () => {
    expect(betterThan(300, [100, 200, 300, 400, 500])).toBe(50);
    expect(betterThan(300, [300])).toBe(null);
    expect(betterThan(300, [300, 300, 100])).toBe(50);
  });
});

describe("settings", () => {
  test("the score bands match the brief, and scale with the length of a round", () => {
    expect(bands(700).map((b) => [b.from, b.to])).toEqual([[0, 149], [150, 249], [250, 349], [350, 449], [450, 700]]);
    expect(bands(1000).at(-1)).toMatchObject({ from: 645, to: 1000 });
  });
  test("unusable values are replaced by the old ones, and numbers are kept in range", () => {
    const s = cleanSettings({ title: "  ", seconds: 9999, perRound: "abc", colors: { blue: "red" }, tiers: { 10: { name: "Newbie" } } });
    expect(s).toMatchObject({ title: DEFAULTS.title, seconds: 120, perRound: 7, colors: { blue: "#0058A3" }, tiers: { 10: { name: "Newbie", line: DEFAULTS.tiers[10].line } } });
  });
});
