import { describe, expect, test } from "vitest";
import type { Best } from "../../shared/protocol.ts";
import { story, whoWent } from "../src/story.ts";

const best = (more: Partial<Best>): Best => ({ category: "Blue", text: "Name a blue animal", of: 10, blank: 0, ...more });
const top = (name: string, n: number, pts = 10) => ({ name, pts, n }), deep = (name: string, who: string[], pts = 100, n = who.length) => ({ name, pts, who, n });

describe("what there is to say about a question", () => {
  test("is the most common answer and the rarest, with who gave it", () => {
    expect(story(best({ blank: 2, top: top("Ant", 5), deep: deep("Fox", ["Sam"]) }))).toEqual({
      common: { title: "The most common answer", name: "Ant", pts: 10, note: "5 of 10 players" }, rare: { title: "The rarest answer", name: "Fox", pts: 100, note: "by Sam" } });
  });
  test("is one answer when everyone who knew one gave the same", () => {
    expect(story(best({ blank: 3, top: top("Ant", 7), deep: deep("Ant", ["Sam", "Ben", "Cat"], 10, 7) }))).toEqual({ common: { title: "Everyone who knew one said", name: "Ant", pts: 10, note: "7 of 10 players" }, rare: undefined });
  });
  test("doesn't claim that when a few people gave another answer that is worth less", () => {
    const { common, rare } = story(best({ blank: 1, top: top("Fox", 6, 100), deep: deep("Fox", ["Sam", "Ben", "Cat"], 100, 6) }));
    expect(common).toMatchObject({ title: "The most common answer, and the rarest", name: "Fox" }); expect(rare).toBeUndefined();
  });
  test("is only the rarest when no two people agreed", () => {
    expect(story(best({ of: 3, deep: deep("Dog", ["Sam"], 60) }))).toEqual({ common: undefined, rare: { title: "The rarest answer", name: "Dog", pts: 60, note: "by Sam" } });
  });
  test("is nothing at all when nobody knew one", () => {
    expect(story(best({ of: 1, blank: 1 }))).toEqual({ common: { title: "The most common answer", name: "Nothing at all", pts: 0, note: "1 of 1 player" } });
  });
  test("counts people instead of naming them while the names are hidden", () => {
    expect(story(best({ top: top("Ant", 5), deep: deep("Fox", ["Sam", "Ben"]) }), true).rare).toMatchObject({ note: "2 players" });
  });
});
test("a long list of names ends with a number", () => {
  expect(whoWent(deep("Fox", ["Sam", "Ben", "Cat"], 100, 3))).toBe("Sam, Ben and Cat");
  expect(whoWent(deep("Fox", ["Sam", "Ben", "Cat"], 100, 7))).toBe("Sam, Ben, Cat and 4 others");
  expect(whoWent(deep("Fox", ["Sam", "Ben", "Cat"], 100, 3), 2)).toBe("Sam, Ben and 1 other");
});
