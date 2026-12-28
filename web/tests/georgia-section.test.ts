// SPEC-0012: Georgia news topics (English and Georgian headlines seen in the outlets' feeds on 2026-12-12), the News
// regions and their addresses, and the Pension Fund tiles' arithmetic.
import { describe, expect, it } from "vitest";
import type { SeriesData } from "@/lib/load-many";
import { categorize, categoryCounts, GEORGIA_TOPICS_NOTE, onGeorgiaTopics } from "@/lib/news-category";
import { newsHref, REGIONS, regionOf } from "@/lib/news-regions";
import {
  annualizedSinceStart,
  formatLari,
  formatPeople,
  netAssetsTile,
  participantsTile,
  PORTFOLIOS,
  portfolioTile,
  returnSince,
  weekly,
  ytdReturn,
} from "@/lib/pension";
import type { SeriesRow } from "@/lib/series-data";

describe("Georgia news topics", () => {
  it.each([
    ["Georgia’s parliament backs special tax regime for crypto companies", "Economy & finance"],
    ["Minister of Economy: Georgian airports served 8 million passengers in 11 months", "Economy & finance"],
    ["კრიპტოკომპანიებს მოგების გადასახადი სამჯერ უმცირდებათ", "Economy & finance"],
    ["TBC supports the third International Transport forum", "Banking"],
    ["თიბისის ბიზნეს მობაილბანკში შემოსავლის ლიმიტის მართვა უკვე შესაძლებელია", "Banking"],
    ["Georgian Parliament approves making advertisers pay money to UK-sanctioned broadcasters", "Politics"],
    ["პარლამენტმა საქართველოში სუროგაციის სრულად აკრძალვას მხარი დაუჭირა", "Politics"],
    ["გალუზინი: რუსეთთან დიალოგის განახლება ჯდება საქართველოს პრაგმატულ კურსში", "Politics"],
    ["PM: GeoSky cargo aircraft arrived in Kutaisi from Prague", "Politics"],
    ["„თეგეტას“ ჯილდომ, რომელიც თანამშრომლებისთვის შეიქმნა, ბრენდის პრიზი მიიღო", "Business"],
    ["Writer Guram Petriashvili dies", "No topic"],
    ["რა ხდება საავტომობილო გზებზე – დეპარტამენტი მძღოლებს აფრთხილებს", "No topic"],
  ])("%s → %s", (headline, topic) => {
    expect(categorize(headline, "georgia")).toBe(topic);
  });

  it.each([
    ["Exporter of Georgian wine opens an office in Poland", "export"],
    ["Wine exporters ask for a new route to Asia", "exporters"],
    ["Importers warn of delays at the Poti port", "importers"],
    ["Importer of cars fined in Tbilisi", "importer"],
    ["Fruit exported from Georgia doubles in volume", "exported"],
    ["Medicine imported from Turkey gets cheaper", "imported"],
    ["Georgia’s economies in the region grow at different speed", "economies"],
    ["Economist expects a slow spring", "economist"],
    ["Economists see slow growth in the region", "economists"],
    ["Inflationary pressure builds in the capital", "inflationary"],
    ["Budgets of the municipalities are published", "budgets"],
    ["Budgetary talks begin in the capital", "budgetary"],
    ["Taxation of rental income to change", "taxation"],
    ["Taxpayers can file returns online from Monday", "taxpayers"],
    ["Taxpayer service opens a new hotline", "taxpayer"],
    ["Traders gather at the Tbilisi bazaar", "traders"],
    ["Trader detained at the border crossing with cash", "trader"],
    ["Trading hours extended at the Tbilisi port", "trading"],
    ["Finances of the city hall under review", "finances"],
    ["Financing for the new road is secured", "financing"],
    ["Pensioners to receive a one-off payment", "pensioners"],
    ["Pensioner dies after a fall at a bus stop", "pensioner"],
  ])("Economy word forms: %s", (headline) => {
    expect(categorize(headline, "georgia")).toBe("Economy & finance");
  });

  it.each([
    "An important meeting is held in Kutaisi",
    "Traditional dance festival opens in Batumi",
    "Importance of sleep for children",
  ])("a look-alike is not an Economy word: %s", (headline) => {
    expect(categorize(headline, "georgia")).not.toBe("Economy & finance");
  });

  it("a Georgian stem counts only at the start of a word", () => {
    // "ბანკ" inside another word is not a bank; at a word's start it is
    expect(categorize("სიახლე მობაილბანკი", "georgia")).toBe("No topic");
    expect(categorize("ბანკმა განაცხადა", "georgia")).toBe("Banking");
  });

  it("counts in the fixed order with those of no topic last, and Global keeps its own topics", () => {
    const counts = categoryCounts(["Writer dies", "Parliament adopts the budget law", "TBC Bank opens a branch"], "georgia");
    expect(counts.map((c) => c.name)).toEqual(["Economy & finance", "Banking", "No topic"]);
    expect(categorize("Stocks edge higher as yields ease")).toBe("Markets & investing");
  });
});

describe("Georgia's pages show four topics only (owner, 2026-12-20)", () => {
  const items = [
    { title: "Parliament adopts the budget law", link: "a" }, // Economy & finance
    { title: "Writer Guram Petriashvili dies", link: "b" }, // none of the four
    { title: "TBC Bank opens a branch", link: "c" }, // Banking
    { title: "Opposition calls a protest", link: "d" }, // Politics
    { title: "Tbilisi (TBS) to Munich (MUC) June 2027 Flight Schedule", link: "e" }, // none of the four
    { title: "Airline company opens a new route", link: "f" }, // Business
    { title: "რა ხდება საავტომობილო გზებზე – დეპარტამენტი მძღოლებს აფრთხილებს", link: "g" }, // none of the four
  ];

  it("an item of no topic is left out of the list; the four topics are kept, in their order", () => {
    expect(onGeorgiaTopics(items).map((it) => it.link)).toEqual(["a", "c", "d", "f"]);
    expect(items).toHaveLength(7); // the input is not changed: nothing is deleted
  });

  it("…and out of the donut's counts: no slice of no topic, and the counts add up to the items shown", () => {
    const shown = onGeorgiaTopics(items);
    const counts = categoryCounts(shown.map((it) => it.title), "georgia");
    expect(counts.map((c) => [c.name, c.count])).toEqual([
      ["Economy & finance", 1], ["Banking", 1], ["Politics", 1], ["Business", 1],
    ]);
    expect(categoryCounts(items.map((it) => it.title), "georgia").at(-1)).toMatchObject({ name: "No topic", count: 3 });
  });

  it("the descriptions say so, naming the four", () => {
    expect(GEORGIA_TOPICS_NOTE).toBe("Shows four topics only: Economy & finance, Banking, Politics, Business.");
    expect(regionOf("georgia").description).toContain(GEORGIA_TOPICS_NOTE);
    expect(regionOf("global").description).not.toContain("four topics");
  });
});

describe("News regions", () => {
  it("each region has its own address (SPEC-0018 REQ-1817), which keeps category and donut mode", () => {
    expect(REGIONS.map((r) => r.id)).toEqual(["global", "investing", "ai", "georgia"]); // SPEC-0021: Global | Investing | AI | Georgia
    expect(newsHref("global", null, "category")).toBe("/news/global");
    expect(newsHref("georgia", null, "category")).toBe("/news/georgia");
    expect(newsHref("georgia", "Politics", "sentiment")).toBe("/news/georgia?c=Politics&d=sentiment");
  });

  it("an unknown or repeated region falls back to Global", () => {
    expect(regionOf("georgia").id).toBe("georgia");
    // SPEC-0016 REQ-1651: Google News' items are read with the four outlets'; no government-leaning outlet, no 1TV
    expect(regionOf("georgia").sources).toEqual(["ocmedia", "jamnews", "netgazeti", "forbesge", "googlenews"]);
    expect(regionOf("georgia").credit).toContain("Google News");
    expect(regionOf(undefined).id).toBe("global");
    expect(regionOf("mars").id).toBe("global");
    expect(regionOf(["georgia", "global"]).id).toBe("global");
  });
});

const row = (id: string, frequency: string): SeriesRow =>
  ({ id, source_id: "pfg", short_title: id, frequency, stale_after_business_days: 9999, units: "", unit_symbol: "" }) as SeriesRow;
const series = (id: string, frequency: string, points: [string, number][]): [string, SeriesData] => [
  id,
  { row: row(id, frequency), shareable: true, lastUpdate: null, points: points.map(([date, value]) => ({ date, value })) },
];

describe("Pension Fund tiles", () => {
  const prices: [string, number][] = [
    ["2023-08-07", 10],
    ["2025-12-30", 13.4501],
    ["2025-12-31", 13.4538],
    ["2026-11-10", 14.5],
    ["2026-12-11", 14.2718],
  ];
  const now = new Date("2026-12-12T08:00:00Z");

  it("year to date from the last price of the previous year; since start per year", () => {
    expect(ytdReturn(prices.map(([date, value]) => ({ date, value })))).toBeCloseTo((14.2718 / 13.4538 - 1) * 100, 6);
    expect(returnSince(prices.map(([date, value]) => ({ date, value })), "2026-11-11")).toBeCloseTo((14.2718 / 14.5 - 1) * 100, 6);
    const days = (Date.parse("2026-12-11") - Date.parse("2023-08-07")) / 86_400_000;
    expect(annualizedSinceStart(prices.map(([date, value]) => ({ date, value })))).toBeCloseTo(
      ((14.2718 / 10) ** (365.25 / days) - 1) * 100,
      6,
    );
    expect(annualizedSinceStart([{ date: "2026-06-01", value: 10 }, { date: "2026-12-01", value: 11 }])).toBeNull();
  });

  it("a portfolio tile shows its YTD with the month and the yearly rate since start", () => {
    const data = new Map([series("PFGUNITBAL", "Daily", prices)]);
    const t = portfolioTile(PORTFOLIOS[1], data, "owner", now);
    expect(t.title).toBe("Balanced portfolio, YTD");
    expect(t.value).toBe("+6.08%");
    expect(t.date).toBe("Dec 11, 2026");
    expect(t.changes.map((c) => c.label)).toEqual(["1M", "Since start, p.a."]);
    expect(t.changes[0].text).toBe("−1.57%");
    expect(t.href).toBe("/series/PFGUNITBAL");
  });

  it("net assets in lari and participants in people; missing data shows a note, not a number", () => {
    const data = new Map([
      series("PFGNAV", "Daily", [["2025-12-11", 8e9], ["2026-11-11", 10.2e9], ["2026-12-11", 10_364_909_364.89]]),
      series("PFGPARTICIPANTS", "Monthly", [["2025-11-01", 1_697_000], ["2026-10-01", 1_787_000], ["2026-11-01", 1_797_000]]),
    ]);
    const nav = netAssetsTile(data, "owner", now);
    expect(nav.value).toBe("₾10.36bn");
    expect(nav.changes.map((c) => c.text)).toEqual(["+1.62%", "+29.56%"]);
    const people = participantsTile(data, "owner", now);
    expect(people.value).toBe("1.797M");
    expect(people.date).toBe("Nov 2026");
    expect(people.changes.map((c) => c.text)).toEqual(["+10K", "+100K"]);
    const none = portfolioTile(PORTFOLIOS[0], data, "owner", now);
    expect(none.value).toBeNull();
    expect(none.note).toBe("Not in the registry");
  });

  it("formats and thins", () => {
    expect(formatLari(57_994_926.86)).toBe("₾58.0m");
    expect(formatPeople(950_000)).toBe("950K");
    const days = ["2026-11-30", "2026-12-01", "2026-12-04", "2026-12-07", "2026-12-11"].map((date, i) => ({ date, value: i }));
    expect(weekly(days).map((p) => p.date)).toEqual(["2026-12-04", "2026-12-11"]);
  });
});
