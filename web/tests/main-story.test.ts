// SPEC-0023 AC-2308, AC-2324 — the main story: which news item is the cause, the first two whole sentences of the Market
// read, and other sites' links.
import { describe, expect, it } from "vitest";
import type { Digest, SectionKey } from "@/lib/load-digest";
import { firstTwoSentences, storyCause, wholeHttps } from "@/lib/main-story";

const cause = (n: string) => ({ title: `Title ${n}`, link: `https://example.test/${n}` });
function digest(marketRead: string | null | undefined, sections: Partial<Record<SectionKey, string>>): Digest {
  const s = (k: SectionKey) => ({ text: "x", cause_id: sections[k] ?? null });
  return {
    id: 1, date: "2026-12-24", createdAt: "2026-12-24T05:00:00Z", model: "test",
    body: {
      headline: "H", watch_next: "", full: null, warnings: [],
      sections: { equities: s("equities"), rates_fx: s("rates_fx"), commodities: s("commodities"), macro: s("macro") },
      market_read: marketRead === undefined ? null : { text: "x", cause_id: marketRead },
      engine: { causes: { a: cause("a"), b: cause("b"), c: cause("c") } } as unknown as Digest["body"]["engine"],
    },
  };
}

describe("which item is the cause", () => {
  it("the Market read's, before any section's", () => expect(storyCause(digest("c", { equities: "a" }))).toEqual(cause("c")));
  it("else the first section that cites one, in the digest's order", () => {
    expect(storyCause(digest(null, { macro: "a", commodities: "b" }))).toEqual(cause("b"));
    expect(storyCause(digest(undefined, { macro: "a" }))).toEqual(cause("a")); // an older digest has no Market read
  });
  it("else none", () => expect(storyCause(digest(null, {}))).toBeNull());
  it("an id the digest does not hold is no item", () => expect(storyCause(digest("gone", {}))).toBeNull());
});

describe("the first two whole sentences", () => {
  it("leaves a third out", () => expect(firstTwoSentences("Gold rose. Stocks fell! Oil was flat.")).toBe("Gold rose. Stocks fell!"));
  it("a full stop inside a number does not end a sentence", () =>
    expect(firstTwoSentences("The yield fell to 4.25% on the day. Brent lost 2.9%. Gold rose.")).toBe("The yield fell to 4.25% on the day. Brent lost 2.9%."));
  it("nor one inside an abbreviation", () =>
    expect(firstTwoSentences("U.S. Treasury yields fell vs. Bunds. The U.S. economy grew. Oil slipped.")).toBe("U.S. Treasury yields fell vs. Bunds. The U.S. economy grew."));
  it.each([
    ["Stocks rose. Warner Bros. Discovery jumped 8%. Gold fell.", "Stocks rose. Warner Bros. Discovery jumped 8%."],
    ["Stocks rose. Prof. Shiller called the rally stretched. Gold fell.", "Stocks rose. Prof. Shiller called the rally stretched."],
    ["Markets shut for Martin Luther King Jr. Day on Monday. Bonds were flat. Gold fell.", "Markets shut for Martin Luther King Jr. Day on Monday. Bonds were flat."],
    ["Stocks rose. Harry Winston Sr. Partners sold shares. Gold fell.", "Stocks rose. Harry Winston Sr. Partners sold shares."],
    ["Stocks rose. Smith Cos. Holdings fell 3%. Gold fell.", "Stocks rose. Smith Cos. Holdings fell 3%."],
  ])("nor one that shortens a word of a name: %s", (text, two) => expect(firstTwoSentences(text)).toBe(two));
  it("a sentence that starts with a number or a quotation mark is a sentence", () =>
    expect(firstTwoSentences("Breadth was weak. 7 of 13 rose. “Calm” is the word.")).toBe("Breadth was weak. 7 of 13 rose."));
  it("one sentence, or two, stand as they are", () => {
    expect(firstTwoSentences("Gold rose.")).toBe("Gold rose.");
    expect(firstTwoSentences(" Gold rose. Stocks fell. ")).toBe("Gold rose. Stocks fell.");
  });
  it("a text that cannot be split with certainty is shown whole", () => {
    const text = "Yields fell in the U.S. Stocks rose. Oil slipped. Gold rose.";
    expect(firstTwoSentences(text)).toBe(text);
  });
});

describe("a link of another site", () => {
  it("is kept only when it is a whole https address", () => {
    expect(wholeHttps("https://example.test/a?b=1")).toBe("https://example.test/a?b=1");
    for (const bad of ["javascript:alert(1)", "http://example.test/a", "//example.test/a", "/a", "https://", "", null, undefined, " data:text/html,x"]) expect(wholeHttps(bad)).toBeNull();
  });
});
