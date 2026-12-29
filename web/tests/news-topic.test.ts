// D-739, point 4: the topic a headline's words show, or none — with the words that only look like a topic; Georgia's rule
// after "a story on Azerbaijan and Armenia chairing the OSCE stands under Business"; and what is an advertisement.
import { describe, expect, it } from "vitest";
import { isAdvert, withoutAdverts } from "@/lib/news-adverts";
import { AI_TOPICS } from "@/lib/ai-news";
import { categorize, categoryCounts, donutSlices, GEORGIA_CATEGORIES, KINDS, NO_TOPIC, onGeorgiaTopics } from "@/lib/news-category";
import { placeOf } from "@/lib/news-investing";
import { NEWS_TOPICS, newsTopic, type NewsTopic } from "@/lib/news-topic";

const SAMPLES: [NewsTopic | null, string[]][] = [
  ["Markets & investing", [
    "Stocks edge higher as Treasury yields ease before the jobs report", "Wall Street closes at a record", "US stocks slip after missile attack", "Bitcoin steady over the weekend", "Investors return to emerging assets",
    "S&P 500 futures point to a flat open", "Currency traders await a signal",
  ]],
  ["Economy & policy", [
    "Fed officials signal patience on further rate cuts", "Inflation cools in November, core prices steady", "Unemployment claims fall to a two-month low", "Finance ministers discuss a global minimum tax", "Tariffs on farm goods stay in place",
    "Trade war weighs on factory output", "Trade war fears return", "Budget airline tax to rise in spring", "World Bank warns on water scarcity", "Bank of England publishes minutes", "GDP growth steady in the third quarter", "ECB's Lagarde sees risks balanced", "Food bank use rises as wages stall",
  ]],
  ["Companies", [
    "Carmaker CEO outlines plans for a new factory", "Airline adds winter routes", "Warner Bros. studio posts a quarterly loss", "Retailer in price war over toys", "Workers strike at a Boeing plant", "Star Wars toys lift a retailer", "Budget airlines cut summer routes", "Company builds a war chest for acquisitions",
  ]],
  ["Technology & AI", [
    "Software makers agree on a common standard", "OpenAI releases a new model", "Hackers steal data from a hospital group", "Cyberattack shuts down a port's website", "Quantum computing firm opens a lab", "Regulators question TikTok",
  ]],
  ["Energy & commodities", [
    "Oil slips as crude inventories rise for a third week", "Gold holds near record as investors weigh growth risks", "Oil jumps as missiles hit a port", "U.S. natural gas climbs on cold weather", "Power outage leaves a region in the dark", "OPEC+ keeps output unchanged",
    "Nuclear power plant restarts after repairs", "Copper mine reopens", "Wind farm approved off the coast",
  ]],
  ["Banking & finance", ["Regional lenders brace for stress tests", "Bank shares slump in Sampletown", "Hedge funds trim their positions", "Insurers raise premiums after floods", "Mortgage applications rise"]],
  ["World & politics", [
    "World leaders gather for a climate summit", "Foreign ministers meet for talks in Vienna", "Voters head to the polls in Sampleland", "Supreme Court hears a case on voting maps", "UN chief urges calm", "Senate confirms a new secretary", "NATO allies meet in Brussels", "Settlers row in the West Bank", "Norway to chair the OSCE next year",
  ]],
  ["Conflict & security", [
    "Ceasefire holds for a second week", "Drone strikes hit an oil depot", "Air strike kills commander", "War enters its fifth year", "Troops pull back from the border", "US strikes Cuba", "Defense ministry orders new jets", "Hostages freed after talks",
  ]],
  [null, [
    "Local festival draws record crowds this weekend", "Museum reopens after a long repair", "Storm closes roads in the north", "Swimmer wins gold medal", "Silver medallist retires", "Every cloud has a silver lining", "Nurses strike for a third day", "Union calls a strike at the port",
    "Tennis court reopens after repairs", "The power of a good night's sleep", "Commuters fed up with late trains", "Culture war over a school play", "World War II plane found in a lake", "Family remembers a heart attack scare", "Solar eclipse draws crowds", "The potato chips that divide a nation",
    "Cyber Monday spending hits a record", "Old Navy names a new designer", "Salvation Army opens a shelter", "Christmas market opens in the old town", "Actor Harrison Ford turns a page", "Climbers reach the summit of Everest", "Euro 2028 draw announced", "Dollar store thief caught", "Snow bank blocks a road", "Un film for the holidays", "War of words between two chefs", "Cooks compete with olive oil",
  ]],
];

describe("the topic of a market headline", () => {
  it.each(SAMPLES.flatMap(([topic, titles]) => titles.map((t) => [t, topic] as const)))("%s → %s", (title, topic) => {
    expect(newsTopic(title)).toBe(topic);
  });

  it("is tested on 60 titles and more, every topic among them", () => {
    expect(SAMPLES.flatMap(([, t]) => t).length).toBeGreaterThanOrEqual(60);
    expect(new Set(SAMPLES.map(([t]) => t).filter(Boolean))).toEqual(new Set(NEWS_TOPICS));
  });

  it("does not move a headline to another tab: Global shows the topic, or none, of what stood there before", () => {
    expect(placeOf("Ceasefire holds for a second week", "finnhub")).toEqual({ tab: "global", topic: "Conflict & security" });
    expect(placeOf("Local festival draws record crowds", "finnhub")).toEqual({ tab: "global", topic: "No topic" });
    expect(placeOf("Oil slips as crude inventories rise", "finnhub")).toEqual({ tab: "investing", kind: "Markets" });
    expect(placeOf("Foreign ministers meet for talks in Vienna", "cnbc")).toEqual({ tab: "none" });
  });

  it("no list has a topic called Other", () => {
    for (const names of [NEWS_TOPICS, KINDS.map((k) => k.name), AI_TOPICS.map((t) => t.name), GEORGIA_CATEGORIES.map((c) => c.name)]) expect(names).not.toContain("Other");
    expect(NO_TOPIC.name).toBe("No topic");
  });
});

describe("the donut", () => {
  const titles = ["Fed holds rates", "Ceasefire holds", "OpenAI opens an office", "OPEC+ meets", "UN chief urges calm", "Airline adds winter routes", "Local festival draws crowds", "Museum reopens"];
  it("shows five colours at most and one grey slice, called by what is in it, and still counts every headline", () => {
    const slices = donutSlices(categoryCounts(titles));
    expect(slices.map((s) => [s.name, s.count])).toEqual([
      ["Economy & policy", 1], ["Technology & AI", 1], ["Energy & commodities", 1], ["World & politics", 1], ["Conflict & security", 1], ["Companies, no topic", 3],
    ]);
    expect(new Set(slices.map((s) => s.color)).size).toBe(6);
    expect(slices.reduce((n, s) => n + s.count, 0)).toBe(titles.length);
  });
  it("calls the grey slice No topic when nothing else is in it, and leaves an empty one out", () => {
    expect(donutSlices(categoryCounts(["Fed holds rates", "Museum reopens"])).map((s) => s.name)).toEqual(["Economy & policy", "No topic"]);
    expect(donutSlices(categoryCounts(["Fed holds rates"])).map((s) => s.name)).toEqual(["Economy & policy"]);
  });
});

/** title → its topic by the rule before 2026-12-28 → now. Titles of the outlets' public feeds of that day and invented ones. */
const GEORGIA: [string, string, string][] = [
  // why: "deal" alone was a Business word, and no list knew the OSCE
  ["Azerbaijan and Armenia set to chair OSCE in 2028 and 2030 as Georgia backs four-year deal", "Business", "Politics"],
  ["Georgia lifts block on OSCE chairmanship rotation – what has changed?", "No topic", "Politics"],
  ["Georgia agrees to OSCE leadership rotation after blocking proposal", "No topic", "Politics"],
  ["Tbilisi Drops Opposition to Four-Year OSCE Chairmanship Package", "Politics", "Politics"],
  ["ბაქო OSCE-ს თავმჯდომარეობის საკითხზე მიღწეულ კონსენსუსს მიესალმება", "No topic", "Politics"],
  ["საქართველომ საბოლოოდ მხარი დაუჭირა ეუთო-ს თავმჯდომარეობის პაკეტს, რომელსაც ეწინააღმდეგებოდა", "No topic", "Politics"],
  ["UN human rights office comments on Tbilisi", "Politics", "Politics"],
  ["UN team arrives in Tbilisi", "No topic", "Politics"],
  ["Council of Europe delegation visits Batumi", "No topic", "Politics"],
  ["Peace deal between Baku and Yerevan signed", "Business", "Politics"],
  ["Embassy in Tbilisi closes for the holidays", "No topic", "Politics"],
  ["Leaders of the region meet at a summit in Yerevan", "No topic", "Politics"],
  ["გაეროს წარმომადგენელი თბილისს ეწვია", "No topic", "Politics"],
  ["ევროსაბჭოს დელეგაცია ბათუმში ჩავიდა", "No topic", "Politics"],
  ["საგარეო უწყება განცხადებას ავრცელებს", "No topic", "Politics"],
  ["საელჩო მოქალაქეებს მიმართავს", "No topic", "Politics"],
  // what was right stays right
  ["Parliament adopts the budget law", "Economy & finance", "Economy & finance"],
  ["Georgia increases gas and water tariffs", "Economy & finance", "Economy & finance"],
  ["Georgia’s Chocolate Exports Surge 77.9% in 2026", "Economy & finance", "Economy & finance"],
  ["ქართული ვაშლის ექსპორტი ახალ სეზონზე შემცირდა", "Economy & finance", "Economy & finance"],
  ["ვის და რამდენით გაეზრდება კომუნალური გადასახადები", "Economy & finance", "Economy & finance"],
  ["TBC Bank opens a branch", "Banking", "Banking"],
  ["ბანკმა ახალი ფილიალი გახსნა", "Banking", "Banking"],
  ["Georgia’s Supreme Court leaves in place acquittal of man who spent 9 months in prison", "Politics", "Politics"],
  ["ლავროვი: დასავლეთი სომხეთს რუსეთის წინააღმდეგ იყენებს", "Politics", "Politics"],
  ["სასამართლომ გადაწყვეტილება გამოაცხადა", "Politics", "Politics"],
  // a deal of business stays one
  ["Winemaker signs supply deal with a Polish chain", "Business", "Business"],
  ["Hotel group in $40 million deal for a Batumi site", "Business", "Business"],
  ["Tech firm sold in a deal worth 12 million", "Business", "Business"],
  ["Airline company opens a new route", "Business", "Business"],
  ["კომპანიამ ახალი ქარხანა გახსნა", "Business", "Business"],
  ["სასტუმროს ქსელი ბათუმში ფართოვდება", "Business", "Business"],
  ["Silknet signs $40m deal with Ericsson", "Business", "Business"],
  ["Silknet in €15m deal", "Business", "Business"],
  ["₾40mln deal for a bridge", "Business", "Business"],
  // a summit of businesses is business
  ["Startup summit opens in Tbilisi", "Business", "Business"],
  ["ბიზნეს სამიტი თბილისში გაიმართა", "Business", "Business"],
  // any other agreement shows no topic by the word alone, and is then not in Georgia's list
  ["Theatre and film studio reach a deal", "Business", "No topic"],
  ["Chairman of the board steps down", "No topic", "No topic"],
  ["Snowfall closes a mountain road", "No topic", "No topic"],
  ["გაზის გაძვირების კალკულატორი", "No topic", "No topic"],
];

describe("Georgia's topics", () => {
  it.each(GEORGIA)("%s: was %s, is %s", (title, _was, is) => {
    expect(categorize(title, "georgia")).toBe(is);
  });
  it("of these samples one leaves the list by the new rule, and twelve join it", () => {
    expect(GEORGIA.filter(([, was, is]) => was !== NO_TOPIC.name && is === NO_TOPIC.name).length).toBe(1);
    expect(GEORGIA.filter(([, was, is]) => was === NO_TOPIC.name && is !== NO_TOPIC.name).length).toBe(12);
    expect(onGeorgiaTopics(GEORGIA.map(([title]) => ({ title }))).length).toBe(GEORGIA.filter(([, , is]) => is !== NO_TOPIC.name).length);
  });
});

describe("an advertisement", () => {
  const story = "https://example.test/news/1";
  it.each([
    ["the skin test of 2026-12-28, by its outlet's address for paid posts", "სახის კანის AI დიაგნოსტიკა აპლიკაციაში", "https://netgazeti.ge/commercial/826628/"],
    ["the same with www", "A title", "https://www.netgazeti.ge/commercial/1/"],
    ["an address that names a sponsored post", "A title", "https://example.test/sponsored/a-title"],
    ["partner content", "A title", "https://example.test/2026/partner-content/a-title"],
    ["a label at the start", "Advertorial: a better kitchen", story],
    ["a label at the end", "A better kitchen | Sponsored", story],
    ["a label in brackets", "A better kitchen (Promoted content)", story],
    ["a Georgian label", "რეკლამა: ახალი სამზარეულო", story],
    ["another", "ახალი სამზარეულო – პრომო", story],
    ["a Georgian label after a bar", "ახალი სამზარეულო | რეკლამა", story],
    ["the (R) of the Georgian press", "ახალი სამზარეულო (R)", story],
  ])("%s is one", (_why, title, link) => expect(isAdvert({ title, link })).toBe(true));

  it.each([
    ["news about advertising", "Parliament bans gambling advertising", "https://netgazeti.ge/news/1/"],
    ["news about advertising, in Georgian", "რეკლამა აიკრძალება ტელევიზიით", "https://netgazeti.ge/news/2/"],
    ["a Georgian title that says is with a dash", "კაზინოების მთავარი იარაღი – რეკლამა", "https://netgazeti.ge/news/3/"],
    ["commercial property elsewhere", "Office rents rise", "https://example.test/commercial/office-rents"],
    ["a Republican", "Governor Jane Doe (R)", story],
    ["a word of the story", "Team sponsored by a bank wins the cup", story],
    ["a word inside an address", "A title", "https://example.test/news/sponsored-team-wins"],
    ["a promotion on the field", "Dinamo wins promotion", story],
    ["praise alone: it cannot be told", "Bank thanks its customers", "https://example.test/bank-thanks"],
    ["an address that is none", "A title", "not an address"],
  ])("%s is none", (_why, title, link) => expect(isAdvert({ title, link })).toBe(false));

  it("is left out of a list, and the list given is not changed", () => {
    const items = [{ title: "A", link: "https://netgazeti.ge/commercial/1/" }, { title: "B", link: story }];
    expect(withoutAdverts(items)).toEqual([items[1]]);
    expect(items.length).toBe(2);
  });
});
