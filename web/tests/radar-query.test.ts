// SPEC-0013 REQ-1302–REQ-1306, REQ-1314: the Radar's filters in the address, multi-select, counts over the other
// filters, the date range, sort and the page; and News → AI's rule and topics.
import { describe, expect, it } from "vitest";
import { categorize, categoryCounts } from "@/lib/news-category";
import { isAiHeadline } from "@/lib/ai-news";
import { applyRadar, parseRadar, radarHref, toggle, typeOf } from "@/lib/radar-query";
import { institution, publisherDomain, RADAR_IDS } from "@/lib/radar-institutions";

const NOW = new Date("2026-12-12T12:00:00Z");
const day = (n: number) => new Date(NOW.getTime() - n * 86_400_000).toISOString();
const ITEMS = [
  { source_id: "srb", title: "SRB publishes resolution plan guidance", category: "News", published_at: day(1) },
  { source_id: "fdic", title: "Speech on deposit insurance reform", category: "Speech", published_at: day(2) },
  { source_id: "bis", title: "AI and central banks", category: "Speech", published_at: day(10) },
  { source_id: "ecb", title: "Monetary policy decisions", category: "Press release", published_at: day(40) },
  { source_id: "fed", title: "Federal Reserve issues FOMC statement", category: "Monetary Policy", published_at: day(100) },
  ...Array.from({ length: 21 }, (_, i) => ({ source_id: "boe", title: `Weekly Report ${i}`, category: "News", published_at: day(3 + i) })),
];

describe("Radar filters", () => {
  it("reads institutions and themes as lists, ignores unknown values, keeps the default range out of the address", () => {
    const s = parseRadar({ i: "srb,fdic,nope", t: "resolution,ai,zzz", type: "speech", range: "30d", sort: "institution", page: "2" });
    expect(s.inst).toEqual(["srb", "fdic"].sort((a, b) => RADAR_IDS.indexOf(a) - RADAR_IDS.indexOf(b)));
    expect(s.themes).toEqual(["Resolution", "AI"]);
    expect(s.type).toBe("Speech");
    expect(s.range).toBe("30d");
    expect(s.byInstitution).toBe(true);
    expect(radarHref({ ...s, page: 2 })).toBe("/regulatory/radar?i=srb,fdic&t=resolution,ai&type=speech&range=30d&sort=institution&page=2");
    expect(radarHref(parseRadar({}))).toBe("/regulatory/radar");
    expect(parseRadar({ range: "bogus" }).range).toBe("all");
  });

  it("toggles a multi-select value", () => {
    expect(toggle(["a"], "b")).toEqual(["a", "b"]);
    expect(toggle(["a", "b"], "a")).toEqual(["b"]);
  });

  it("names each item's type, the Fed's topic categories as press releases", () => {
    expect(typeOf("fed", "Monetary Policy")).toBe("Press release");
    expect(typeOf("fdic", "Letter")).toBe("Letter");
    expect(typeOf("bis", "Speech")).toBe("Speech");
    expect(typeOf("worldbank", "Statement")).toBe("Statement");
    expect(typeOf("eib", "Publication")).toBe("Publication");
    expect(typeOf("srb", "News")).toBe("News");
    // FINMA names each item's kind itself (owner, 2026-12-22): its speeches are "Addresses and specialist articles"
    expect(typeOf("finma", "Addresses and specialist articles")).toBe("Speech");
    expect(typeOf("finma", "Press release")).toBe("Press release");
    expect(typeOf("esrb", "Publication")).toBe("Publication");
  });

  it("counts each filter over the items that pass the others, and pages the rest", () => {
    const all = applyRadar(ITEMS, parseRadar({}), "", NOW);
    expect(all.matching).toHaveLength(26);
    expect(all.pages).toBe(3);
    expect(all.shown).toHaveLength(10);
    expect(all.shown[0].source_id).toBe("srb"); // newest first

    const s = parseRadar({ i: "srb", t: "resolution" });
    const r = applyRadar(ITEMS, s, "", NOW);
    expect(r.matching.map((it) => it.source_id)).toEqual(["srb"]);
    expect(r.byInstitution.get("fdic")).toBe(1); // FDIC's deposit-insurance speech is Resolution too
    expect(r.byTheme.get("AI")).toBeUndefined(); // only SRB's items count for the themes
    expect(r.byTheme.get("Resolution")).toBe(1);
  });

  it("keeps items inside the date range and the page inside its bounds", () => {
    const week = applyRadar(ITEMS, parseRadar({ range: "7d" }), "9", NOW);
    expect(week.matching.every((it) => it.published_at >= day(7))).toBe(true);
    expect(week.page).toBe(week.pages);
    const byInst = applyRadar(ITEMS, parseRadar({ sort: "institution" }), "1", NOW);
    expect(byInst.matching[0].source_id).toBe("bis");
  });

  it("gives items published at the same moment one order, whatever order the rows came in (Today and the Radar agree)", () => {
    const same = ["c", "a", "b"].map((x) => ({ source_id: "ecb", title: x, category: "News", published_at: day(1), link: `https://example.test/${x}` }));
    for (const rows of [same, same.toReversed()]) {
      expect(applyRadar(rows, parseRadar({}), "", NOW).matching.map((it) => it.title)).toEqual(["a", "b", "c"]);
      expect(applyRadar(rows, parseRadar({ sort: "institution" }), "", NOW).matching.map((it) => it.title)).toEqual(["a", "b", "c"]);
    }
  });

  it("knows the official domain of a shown publisher for its logo", () => {
    expect(publisherDomain("SRB")).toBe("srb.europa.eu");
    expect(publisherDomain("FINMA")).toBe("finma.ch");
    expect(publisherDomain("ESRB")).toBe("esrb.europa.eu");
    // both are read (owner, 2026-12-22), among the central banks and supervisors, after the EBA
    expect(RADAR_IDS.slice(RADAR_IDS.indexOf("eba"), RADAR_IDS.indexOf("eba") + 3)).toEqual(["eba", "esrb", "finma"]);
    expect(institution("finma")?.group).toBe("Central banks & supervisors");
    expect(institution("esrb")?.group).toBe("Central banks & supervisors");
    expect(publisherDomain("World Bank")).toBe("worldbank.org");
    expect(publisherDomain("OpenAI")).toBe("openai.com");
    expect(publisherDomain("Reuters")).toBeNull();
  });
});

describe("News → AI", () => {
  it("takes AI headlines from the market news by the shared keyword rule", () => {
    expect(isAiHeadline("Nvidia beats estimates on data center demand")).toBe(true);
    expect(isAiHeadline("OpenAI releases a new model")).toBe(true);
    expect(isAiHeadline("Blue chips close higher")).toBe(false);
    expect(isAiHeadline("Travel agent bookings rise")).toBe(false);
  });

  it("files AI headlines under five topics, policy before labs, in the owner's order", () => {
    expect(categorize("EU fines OpenAI under the AI Act", "ai")).toBe("Policy & regulation");
    expect(categorize("JPMorgan rolls out generative AI to its bankers", "ai")).toBe("AI in finance");
    expect(categorize("Microsoft raises AI capex to $120 billion", "ai")).toBe("AI stocks & capex");
    expect(categorize("Google DeepMind launches a new Gemini model", "ai")).toBe("Models & labs");
    expect(categorize("Why dim software factories are the way forward", "ai")).toBe("No topic");
    const names = categoryCounts(
      ["EU fines OpenAI under the AI Act", "Google DeepMind launches a new Gemini model", "Nvidia stock rises", "Something"],
      "ai",
    ).map((c) => c.name);
    expect(names).toEqual(["Models & labs", "AI stocks & capex", "Policy & regulation", "No topic"]);
  });
});
