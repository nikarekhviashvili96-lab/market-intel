// SPEC-0021 AC-2102, AC-2103, AC-2105, AC-2106, AC-2111 (unit parts), M-003, M-004 — PLAN-0009 T2: the one rule that
// sends a headline to Global, Investing, the AI tab, "left out" or nowhere. Every title below is invented. The table
// proves the order of the steps, not that the words suit real news (that is the owner's week, M-001).
import { describe, expect, it } from "vitest";
import { KINDS } from "@/lib/news-category";
import { countLeftOut, oneCardPerTitle, placeOf, splitNews, titleKey, type Place } from "@/lib/news-investing";
import { seesTab } from "@/lib/menu-list";

const deals: Place = { tab: "investing", kind: "Deals & IPOs" };
const banks: Place = { tab: "investing", kind: "Banks & funds" };
const markets: Place = { tab: "investing", kind: "Markets" };
const company: Place = { tab: "investing", kind: "Company news" };
const economy: Place = { tab: "global", topic: "Economy & policy" };
const other: Place = { tab: "global", topic: "No topic" };
const ai: Place = { tab: "ai" };
const out: Place = { tab: "left-out" };
const none: Place = { tab: "none" };

/** title → its place as Finnhub's headline, as a general feed's (CNBC) and as a specialist feed's (Hedgeweek). */
const TABLE: [step: string, title: string, finnhub: Place, general: Place, specialist: Place][] = [
  ["1 deals", "Grocer Alpha agrees merger with rival Beta", deals, deals, deals],
  ["1 deals", "Toolmaker files for IPO in Sampletown", deals, deals, deals],
  ["1 deals", "Biotech Gamma raises $40m from backers", deals, deals, deals],
  ["1 before 2", "Bank Delta wins takeover battle", deals, deals, deals],
  ["1 before 5", "Tariffs cloud the sale of a steel mill", deals, deals, deals],
  ["1 before 4", "Shares jump after buyout offer for Epsilon", deals, deals, deals],
  ["2 banks", "Private credit firms court pension savers", banks, banks, banks],
  ["2 banks", "Regional lenders brace for stress tests", banks, banks, banks],
  ["2 before 5", "Hedge funds bet on lower inflation", banks, banks, banks],
  ["2 before 4", "Bank shares slump in Sampletown", banks, banks, banks],
  ["3 specialist", "Zeta names a quiet corner of the industry", other, none, banks],
  ["3 specialist", "Investors return to emerging assets", markets, markets, markets],
  ["3 before 5", "Inflation reshapes allocations", economy, none, banks],
  ["4 market move, central bank named", "Stocks fall after Fed decision", markets, markets, markets],
  ["4 market move, central bank named", "Yen jumps as Bank of Japan surprises", markets, markets, markets],
  ["4 market move", "Treasury yields climb before inflation data", markets, markets, markets],
  ["5 economy", "Fed holds interest rates steady", economy, none, banks],
  ["5 economy", "Unemployment steady in November", economy, none, banks],
  ["5 before 6", "Dollar in focus as the ECB meets", economy, none, markets],
  ["6 markets", "Copper traders await harvest", markets, markets, markets],
  ["6 markets", "Bitcoin steady over the weekend", markets, markets, markets],
  ["7 companies", "Carmaker CEO outlines plans for a new factory", company, company, banks],
  ["7 companies", "Quarterly profit warning at a shoe chain", company, company, banks],
  ["8 anything else", "Local festival draws record crowds", other, none, banks],
  ["8 anything else", "Storm closes roads in the north", other, none, banks],
  ["not a bank", "Central bank keeps its guidance unchanged", economy, none, banks],
  ["not a bank", "World Bank warns on water scarcity", economy, none, banks],
  ["not a bank", "Bank of England publishes minutes", economy, none, banks],
  ["not a deal", "Ministers sign trade deal after long talks", economy, none, banks],
  ["not a deal, yet a deal", "Trade deal clears way for merger of two ports", deals, deals, deals],
  ["left out: advice", "5 dividend stocks for a calm winter", out, out, out],
  ["left out: advice", "Best ETFs for the year ahead as markets rise", out, out, out],
  ["left out: advice", "Three stocks to buy now", out, out, out],
  ["left out: advice", "What falling yields mean for your portfolio", out, out, out],
  ["left out: lifestyle", "Millionaires share market habits", out, out, out],
  ["left out: events", "Private equity awards open for entry", out, out, out],
  ["left out: events", "Webinar: hedge fund operations", out, out, out],
  ["left out: odds", "Prediction market sees rally in oil", out, out, out],
  ["left out: staff", "Hedge fund Eta hires new risk chief", out, out, out],
  ["left out: staff", "Bank Theta chief to depart in spring", out, out, out],
  ["left out: staff", "Private equity firm Iota poaches banker Jane Doe to join as head of credit", out, out, out],
  ["left out: staff", "Hedge fund chief executive Jane Doe is leaving", out, out, out],
  ["a company that leaves is not a staff move", "Blackstone to exit hotel chain in $3bn stake sale", deals, deals, deals],
  ["a company that leaves is not a staff move", "Lender Kappa moves to sell its card unit", banks, banks, banks],
  ["a company that leaves is not a staff move", "Bank chief says lender to exit Sampleland", banks, banks, banks],
  ["rates left alone are not a staff move", "Stocks rally as Fed expected to leave rates unchanged", markets, markets, markets],
  ["rates left alone are not a staff move", "Stocks gain as Fed chair to leave rates unchanged", markets, markets, markets],
  ["left out only from Investing", "How to read the inflation report", economy, none, out],
  ["AI, whatever else it matches", "Nvidia shares jump on record orders", ai, markets, markets],
  ["AI, whatever else it matches", "AI startup raises $2bn in funding round", ai, deals, deals],
];

describe("the rule", () => {
  it.each(TABLE)("%s: %s", (_step, title, finnhub, general, specialist) => {
    expect(placeOf(title, "finnhub")).toEqual(finnhub);
    expect(placeOf(title, "cnbc")).toEqual(general);
    expect(placeOf(title, "hedgeweek")).toEqual(specialist);
  });

  it("each step has at least two titles", () => {
    for (const n of [1, 2, 3, 4, 5, 6, 7, 8]) expect(TABLE.filter(([step]) => step.startsWith(`${n} `)).length, `step ${n}`).toBeGreaterThanOrEqual(2);
  });

  it("a source the list does not name is shown nowhere", () => {
    expect(placeOf("Grocer Alpha agrees merger with rival Beta", "unknown")).toEqual(none);
    expect(placeOf("Grocer Alpha agrees merger with rival Beta", "constructor")).toEqual(none);
  });

  it("a title with markup in it is judged as plain text", () => {
    expect(placeOf('<img src=x onerror="1"> merger', "cnbc")).toEqual(deals);
  });

  it("the four kinds, in the owner's order", () => {
    expect(KINDS.map((k) => k.name)).toEqual(["Deals & IPOs", "Banks & funds", "Markets", "Company news"]);
    expect(new Set(KINDS.map((k) => k.color)).size).toBe(4);
  });
});

describe("who sees the tabs (AC-2109)", () => {
  it.each(["/news/global", "/news/investing"])("%s is empty for a viewer and an account without a role, not for the owner", (address) => {
    expect(["owner", "viewer", null].map((role) => seesTab(address, role))).toEqual([true, false, false]);
  });
});

const item = (title: string, source_id = "finnhub", at = "2026-12-20T10:00:00Z", publisher = "Sample Wire", link = `https://example.test/${encodeURIComponent(title)}/${source_id}`) =>
  ({ title, source_id, published_at: at, publisher, link });

describe("one card per title", () => {
  it("compares without case, punctuation and the publisher's name", () => {
    expect(titleKey("Alpha to merge – with “Beta”! - Sample Wire", "Sample Wire")).toBe(titleKey("ALPHA to merge with Beta", "Other"));
    expect(titleKey("Alpha merges | CNBC", "CNBC")).toBe("alpha merges");
  });

  it("keeps the older of two and the order of the rest", () => {
    const newer = item("Alpha merges with Beta", "cnbc", "2026-12-20T12:00:00Z");
    const middle = item("Gamma lists", "cnbc", "2026-12-20T11:00:00Z");
    const older = item("Alpha Merges With Beta!", "finnhub", "2026-12-20T10:00:00Z");
    expect(oneCardPerTitle([newer, middle, older])).toEqual([middle, older]);
    expect(oneCardPerTitle([older, middle, newer])).toEqual([older, middle]);
  });

  it("never joins two titles that hold no letter", () => {
    const a = item("—", "cnbc", undefined, undefined, "https://example.test/a");
    const b = item("…", "cnbc", undefined, undefined, "https://example.test/b");
    expect(oneCardPerTitle([a, b])).toEqual([a, b]);
  });
});

describe("the split of the stored items", () => {
  const now = new Date("2026-12-21T00:00:00Z");
  const finnhub = TABLE.map(([, title]) => item(title));
  const feeds = TABLE.map(([, title], i) => item(`${title} (${i})`, i % 2 ? "cnbc" : "hedgeweek"));

  it("every Finnhub headline is in exactly one place, and none in two tabs", () => {
    const split = splitNews(finnhub, [], now);
    const inGlobal = new Set(split.global.map((it) => it.link));
    const inInvesting = new Set(split.investing.map((it) => it.link));
    for (const it of finnhub) {
      const place = placeOf(it.title, "finnhub").tab;
      expect([inGlobal.has(it.link), inInvesting.has(it.link)], it.title).toEqual([place === "global", place === "investing"]);
    }
    expect(new Set(split.global.map((it) => it.label))).toEqual(new Set(["Economy & policy", "No topic"]));
  });

  it("new feeds never reach Global, and their left-out items are counted", () => {
    const split = splitNews(finnhub, feeds, now);
    expect(split.global.every((it) => it.source_id === "finnhub")).toBe(true);
    const outOf = [...finnhub, ...feeds].filter((it) => placeOf(it.title, it.source_id).tab === "left-out").length;
    expect(split.leftOut).toBe(outOf);
    expect(split.leftOut).toBeGreaterThan(finnhub.length / 5);
  });

  it("a title Global or the AI tab already shows is not shown again under Investing", () => {
    const own = [item("Storm closes roads in the north", "hedgeweek"), item("Nvidia shares jump on record orders", "cnbc")];
    const split = splitNews([item("Storm closes roads in the north"), item("Nvidia shares jump on record orders")], own, now);
    expect(split.investing).toEqual([]);
    expect(split.global.map((it) => it.title)).toEqual(["Storm closes roads in the north"]);
  });

  it("one link offered twice is one card, newest first", () => {
    const a = item("Alpha agrees merger", "cnbc", "2026-12-20T10:00:00Z", "CNBC", "https://example.test/one");
    const b = item("Alpha agrees merger, sources say", "finnhub", "2026-12-20T11:00:00Z", "CNBC", "https://example.test/one");
    const c = item("Gamma files for IPO", "cnbc", "2026-12-20T12:00:00Z");
    expect(splitNews([b], [a, c], now).investing.map((it) => it.link)).toEqual([c.link, "https://example.test/one"]);
  });

  it("counts the left-out headlines of the last 7 days only", () => {
    const at = (iso: string) => ({ title: "5 dividend stocks", source_id: "cnbc", published_at: iso });
    const list = [at("2026-12-20T00:00:00Z"), at("2026-12-14T00:00:00Z"), at("2026-12-13T23:59:59Z"), at("not a date")];
    expect(countLeftOut(list, now)).toBe(2);
    expect(countLeftOut([{ ...at("2026-12-20T00:00:00Z"), title: "Fed holds interest rates steady" }], now)).toBe(0);
  });
});
