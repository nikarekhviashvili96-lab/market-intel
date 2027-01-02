// A stand-in for Supabase during the browser checks (PLAN-0001 T8): it answers the few auth and data-API calls the site
// makes, with the T1 FRED recording as data, so the checks run the same on every machine and in CI with no project,
// no key and no network. Only what the site calls is answered; anything else is a 404 the tests would notice.
import { readFileSync } from "node:fs";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import path from "node:path";
import { majorUnits } from "../lib/fx";
import { parseFredAnswer } from "../lib/observations";
import { DGS10 } from "../lib/registry";
import { heldOn } from "../lib/wm/basis";
import { companiesTables, listMeasures, withCompared, withOneOffGains, withPeers, withProposals, withQuarters, withRiver } from "./companies-sample";

// Both ports come from the environment (E2E_FAKE_PORT, E2E_SITE_PORT) with these defaults, so that two runs of the
// browser checks on one machine do not meet.
export const FAKE_PORT = Number(process.env.E2E_FAKE_PORT) || 54399;
export const E2E_SITE_PORT = Number(process.env.E2E_SITE_PORT) || 3100;
export const FAKE_URL = `http://127.0.0.1:${FAKE_PORT}`;
// ADR-0104: the cross-request cache (lib/cached.ts) keeps the site's reads between requests, so whenever a check
// switches this fake's data (the /__fake/… controls below) the fake tells the site, as the ingest workflow does after a
// run: POST /api/revalidate with the bearer value the test server was started with. `quiet=1` on a control leaves the
// site untold — the cache check itself needs that (e2e/cache.spec.ts).
export const E2E_SITE_URL = `http://127.0.0.1:${E2E_SITE_PORT}`;
export const E2E_REVALIDATE_VALUE = "e2e-only-not-a-credential"; // gitleaks:allow — made up for the browser checks
const ALL_TAGS = ["series", "kind:news", "kind:radar", "runs", "digest", "portfolio", "company"];
async function tellSite(params: URLSearchParams): Promise<void> {
  if (params.get("quiet") === "1") return;
  try {
    await fetch(`${E2E_SITE_URL}/api/revalidate`, {
      method: "POST",
      headers: { authorization: `Bearer ${E2E_REVALIDATE_VALUE}`, "content-type": "application/json" },
      body: JSON.stringify({ tags: ALL_TAGS }),
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    // the site is not up (a unit run of this fake): nothing is cached there either
  }
}
export const TEST_EMAIL = "owner@example.test";
export const TEST_PASSWORD = "e2e-password-long"; // gitleaks:allow — a fake password for the fake Supabase below, never a real credential

const USER = {
  id: "00000000-0000-4000-8000-000000000001",
  aud: "authenticated",
  role: "authenticated",
  email: TEST_EMAIL,
  email_confirmed_at: "2026-11-28T00:00:00Z",
  app_metadata: { provider: "email", providers: ["email"] },
  user_metadata: {},
  created_at: "2026-11-28T00:00:00Z",
};

function b64url(value: object): string {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

// An unsigned token in JWT shape: the fake checks it by equality, the site only reads its claims.
const EXP = Math.floor(Date.UTC(2099, 0, 1) / 1000);
const ACCESS_TOKEN = `${b64url({ alg: "HS256", typ: "JWT" })}.${b64url({ sub: USER.id, role: "authenticated", aud: "authenticated", exp: EXP, email: TEST_EMAIL })}.fake`;

const recording = JSON.parse(readFileSync(path.resolve(__dirname, "../../tests/fixtures/fred_dgs10.json"), "utf-8"));
const OBSERVATIONS = parseFredAnswer(recording).points.map((p) => ({
  series_id: DGS10.id,
  observation_date: p.date,
  value: p.value,
  as_of: `${recording.realtime_start}T06:00:00Z`,
}));

// SPEC-0005's screenshots: a made-up demo portfolio — never the owner's holdings. Prices are a deterministic random
// walk over the last ten years of weekdays, so every run draws the same lines.
const DEMO_TICKERS: [string, string, number, number, number | null, number][] = [
  // ticker, name, start price, yearly drift, market cap, seed
  ["VOO", "Vanguard S&P 500 ETF", 190, 0.11, null, 1],
  ["MSFT", "Microsoft Corporation", 60, 0.2, 3.66e12, 2],
  ["AGG", "iShares Core US Aggregate Bond ETF", 108, -0.01, null, 3],
  ["IEUR", "iShares Core MSCI Europe ETF", 42, 0.04, null, 4],
  ["EWJ", "iShares MSCI Japan ETF", 50, 0.05, null, 5],
  ["JNJ", "Johnson & Johnson", 115, 0.04, 3.9e11, 6],
  ["HYG", "iShares iBoxx $ High Yield Corporate Bond ETF", 87, -0.005, null, 7],
  // SPEC-0010: a London stock in pounds (made-up prices, stored in major units as ingest stores them)
  ["BGEO.L", "Lion Finance Group PLC (sample)", 20, 0.18, 5.33e9, 8],
];
// SPEC-0010: each demo ticker's currency, exchange and country (all US dollars but BGEO.L)
const DEMO_CURRENCY: Record<string, [string, string, string | null]> = { "BGEO.L": ["GBP", "LSE", "United Kingdom"] };
const ccyOf = (t: string) => DEMO_CURRENCY[t] ?? ["USD", "NYSEArca", t === "MSFT" || t === "JNJ" ? "United States" : null];

function demoCloses(start: number, drift: number, seed: number): { date: string; value: number }[] {
  let s = seed * 7919;
  const rand = () => ((s = (s * 48271) % 2147483647) / 2147483647) - 0.5;
  const out: { date: string; value: number }[] = [];
  const end = new Date();
  end.setUTCDate(end.getUTCDate() - 1);
  let value = start;
  for (let d = new Date(Date.UTC(end.getUTCFullYear() - 10, end.getUTCMonth(), end.getUTCDate())); d <= end; d.setUTCDate(d.getUTCDate() + 1)) {
    if (d.getUTCDay() === 0 || d.getUTCDay() === 6) continue;
    value *= 1 + drift / 252 + rand() * 0.024;
    out.push({ date: d.toISOString().slice(0, 10), value: Math.round(value * 100) / 100 });
  }
  return out;
}

export const DEMO_PORTFOLIO = "00000000-0000-4000-8000-0000000000d1";
const DEMO_OBSERVATIONS = DEMO_TICKERS.flatMap(([ticker, , start, drift, , seed]) =>
  demoCloses(start, drift, seed).map((p) => ({ series_id: ticker, observation_date: p.date, value: p.value, as_of: "2026-11-29T03:00:00Z" })),
);
const closeOn = (ticker: string, date: string) =>
  DEMO_OBSERVATIONS.filter((o) => o.series_id === ticker && o.observation_date <= date).at(-1)?.value ?? 1;
const year = (n: number) => `${new Date().getUTCFullYear() - n}`;
/** The date itself, or the Friday before a weekend. The demo lots' years move with the clock: a buy on a Saturday or Sunday
 *  would carry Friday's close and enter on Monday, a gap the demo portfolio is not meant to have (seen on 2027-01-01). */
const weekday = (date: string) => {
  const d = new Date(`${date}T00:00:00Z`);
  while (d.getUTCDay() === 0 || d.getUTCDay() === 6) d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
};
const DEMO_LOTS = [
  ["VOO", 900, `${year(8)}-03-01`],
  ["VOO", 400, `${year(3)}-06-15`],
  ["MSFT", 600, `${year(6)}-01-10`],
  ["AGG", 1500, `${year(5)}-09-01`],
  ["IEUR", 1800, `${year(4)}-02-03`],
  ["EWJ", 1200, `${year(2)}-05-20`],
  ["BGEO.L", 900, `${year(3)}-04-14`],
].map(([symbol, quantity, date]) => [symbol, quantity, weekday(String(date))]).map(([symbol, quantity, buy_date], i) => ({
  id: `00000000-0000-4000-8000-00000000010${i}`, portfolio_id: DEMO_PORTFOLIO, symbol, quantity,
  buy_price: closeOn(String(symbol), String(buy_date)), buy_date,
}));

// ---------------------------------------------------------------- SPEC-0015: the Sell demo portfolio (PLAN-0003 T15)
// A SECOND made-up portfolio, beside the demo portfolio above (which stays the first one and the one every page
// opens by default). It holds the spec's own hand-worked cases, so a page test can assert the spec's figures:
//
//   ZDIV  the dividend case (§5, AC-1511, H07/H20): 10 bought at 100; that day's raw close 100, adjusted close 85;
//         a dividend of 15 on the ex-date; the latest close 110 (raw = adjusted).
//         → cost paid 1 000, market value 1 100, price gain +100, adjustments +150, total gain +250, +29.41 %.
//   ZSPL  the split case (§5, AC-1512, H08): 10 bought at 200; that day's raw close 200, adjusted close 100; a 2:1
//         split after it; the latest close 105. → 20 shares at 100, value 2 100, +5.00 %, gain +100. Not sold.
//   ZMAIN the main example (§5, AC-1501/AC-1502, H01–H03): 10 bought at 100 (close 100), then closes 110, 111 from
//         the sale's day, 115 last; THE ONE SALE: 4 sold at 112. → realised +48, 6 held worth 690, unrealised +90.
//   ZNOB  a lot without a raw close (REQ-1516, AC-1516): 10 bought at 50, closes 50 then 55, and NO price-basis row
//         → "adjusted basis unavailable".
//
// Dates move with the clock like the demo walks: SELL_DAYS are the last 520 weekdays, the newest one yesterday (or
// the last weekday before it). Every date below is one of them, so each entry lands on its own date.
export const SELL_PORTFOLIO = "00000000-0000-4000-8000-0000000000d2";
export const SELL_PORTFOLIO_NAME = "Sell cases (sample data)";
const SELL_DAYS = demoCloses(1, 0, 1).map((p) => p.date).slice(-520);
const LAST = SELL_DAYS.length - 1;
/** From `from` on the first day to exactly `to` on the last, in even steps, two decimals. */
const ramp = (from: number, to: number, n: number) => Array.from({ length: n }, (_, i) => (i === n - 1 ? to : Math.round((from + ((to - from) * i) / (n - 1)) * 100) / 100));
type SellDay = { date: string; adjusted: number; raw: number | null; split: number; dividend: number };
const DIV_EX = 260; // ZDIV's ex-dividend day
const SPLIT_EX = 270; // ZSPL's split ex-date
const MAIN_BUY = 270;
const MAIN_SALE = 400;
const NOB_BUY = 320;
const SELL_SERIES: Record<string, { name: string; days: SellDay[] }> = {
  ZDIV: {
    name: "Dividend case (sample)",
    // before the ex-date the price is 100 and its adjusted close 85 (ratio 0.85); on the ex-date the price drops by
    // the dividend of 15 to 85 and the two meet; then it rises evenly to 110
    days: [
      ...SELL_DAYS.slice(0, DIV_EX).map((date) => ({ date, adjusted: 85, raw: 100, split: 1, dividend: 0 })),
      ...ramp(85, 110, SELL_DAYS.length - DIV_EX).map((v, i) => ({ date: SELL_DAYS[DIV_EX + i], adjusted: v, raw: v, split: 1, dividend: i === 0 ? 15 : 0 })),
    ],
  },
  ZSPL: {
    name: "Split case (sample)",
    // before the ex-date the price is 200 and its adjusted close 100; from the ex-date (ratio 2) both rise 100 → 105
    days: [
      ...SELL_DAYS.slice(0, SPLIT_EX).map((date) => ({ date, adjusted: 100, raw: 200, split: 1, dividend: 0 })),
      ...ramp(100, 105, SELL_DAYS.length - SPLIT_EX).map((v, i) => ({ date: SELL_DAYS[SPLIT_EX + i], adjusted: v, raw: v, split: i === 0 ? 2 : 1, dividend: 0 })),
    ],
  },
  ZMAIN: {
    name: "Main example (sample)",
    // the spec's four days stretched over a year: 100 on the buy day, 110 until the sale, 111 from the sale's day, 115 last
    days: SELL_DAYS.slice(MAIN_BUY).map((date, k) => {
      const i = MAIN_BUY + k;
      const v = i === MAIN_BUY ? 100 : i < MAIN_SALE ? 110 : i < LAST ? 111 : 115;
      return { date, adjusted: v, raw: v, split: 1, dividend: 0 };
    }),
  },
  ZNOB: {
    name: "No raw close (sample)",
    days: SELL_DAYS.slice(NOB_BUY).map((date, k) => ({ date, adjusted: NOB_BUY + k < LAST ? 50 : 55, raw: null, split: 1, dividend: 0 })),
  },
};
/** The Sell demo portfolio as the tests may name it: ids, dates and the entered figures (see the cases above). */
export const SELL_DEMO = {
  id: SELL_PORTFOLIO,
  name: SELL_PORTFOLIO_NAME,
  lastDate: SELL_DAYS[LAST],
  lots: [
    { id: "00000000-0000-4000-8000-000000000201", symbol: "ZDIV", quantity: 10, buy_price: 100, buy_date: SELL_DAYS[0] },
    { id: "00000000-0000-4000-8000-000000000202", symbol: "ZSPL", quantity: 10, buy_price: 200, buy_date: SELL_DAYS[10] },
    { id: "00000000-0000-4000-8000-000000000203", symbol: "ZMAIN", quantity: 10, buy_price: 100, buy_date: SELL_DAYS[MAIN_BUY] },
    { id: "00000000-0000-4000-8000-000000000204", symbol: "ZNOB", quantity: 10, buy_price: 50, buy_date: SELL_DAYS[NOB_BUY] },
  ],
  sales: [
    { id: "00000000-0000-4000-8000-000000000301", symbol: "ZMAIN", quantity: 4, sale_price: 112, sale_date: SELL_DAYS[MAIN_SALE] },
  ],
  dividendExDate: SELL_DAYS[DIV_EX],
  splitExDate: SELL_DAYS[SPLIT_EX],
} as const;
const SELL_OBSERVATIONS = Object.entries(SELL_SERIES).flatMap(([series_id, s]) =>
  s.days.map((d) => ({ series_id, observation_date: d.date, value: d.adjusted, as_of: "2026-11-29T03:00:00Z" })),
);
// PLAN-0003 T23: a THIRD made-up portfolio holding the dividend case's single lot and nothing else (10 ZDIV at 100,
// adjusted entry 85, latest close 110), so a page test can compare one lot's return on the Portfolios tab with the
// Analytics tab's time-weighted return since inception: both +29.41 % (REQ-1508 c, AC-1503a).
export const ONE_LOT_PORTFOLIO = "00000000-0000-4000-8000-0000000000d3";
export const ONE_LOT_PORTFOLIO_NAME = "One lot (sample data)";
const ONE_LOT = { id: "00000000-0000-4000-8000-000000000205", portfolio_id: ONE_LOT_PORTFOLIO, symbol: "ZDIV", quantity: 10, buy_price: 100, buy_date: SELL_DAYS[0] };
const SELL_LOTS = SELL_DEMO.lots.map((l) => ({ ...l, portfolio_id: SELL_PORTFOLIO }));
const SELL_SALES = SELL_DEMO.sales.map((s) => ({ ...s, portfolio_id: SELL_PORTFOLIO, user_id: USER.id, created_at: `${s.sale_date}T12:00:00Z` }));
// `markets.price_basis_latest` (ADR-0105): one row per series and date — the raw close, the split ratio (1 without a
// split) and the dividend (0 without one). The Sell tickers carry the cases above (ZNOB none at all). The first demo
// portfolio's tickers get raw close = stored close, no split and no dividend on every date, so on the adjusted basis
// every figure of that portfolio is what it was before SPEC-0015. A ticker added by a test (the add flow) and the
// benchmark ETFs have no row.
const basisRow = (series_id: string, observation_date: string, raw_close: number, split_ratio = 1, dividend = 0) => ({
  series_id, observation_date, raw_close, split_ratio, dividend, as_of: "2026-11-29T03:00:00Z", source_id: "yahoo",
});
const PRICE_BASIS = [
  ...DEMO_OBSERVATIONS.map((o) => basisRow(o.series_id, o.observation_date, o.value)),
  ...Object.entries(SELL_SERIES).flatMap(([id, s]) => s.days.flatMap((d) => (d.raw === null ? [] : [basisRow(id, d.date, d.raw, d.split, d.dividend)]))),
];

// D-039 / D-040 screenshots: the six tracked ETFs as made-up random walks and a dozen made-up headlines (sample data,
// newest first), so Overview and News show their cards, snapshot and donut; never real prices or real articles.
const DEMO_ETFS: [string, number, number, number][] = [
  ["SPY", 210, 0.1, 11], ["QQQ", 110, 0.15, 12], ["IWM", 120, 0.05, 13],
  ["GLD", 120, 0.07, 14], ["TLT", 120, -0.02, 15], ["BNO", 15, 0.03, 16],
  // SPEC-0007: the benchmark ETFs not already above (AGG, HYG and IEUR are demo holdings)
  ["IEMG", 50, 0.04, 17], ["EMB", 100, 0.01, 18], ["BIL", 91, 0.0, 19],
  // SPEC-0010: the new benchmark ETFs (EWJ is a demo holding)
  ["EWU", 30, 0.03, 24], ["EFA", 60, 0.05, 25],
];
// SPEC-0010: made-up NBG rates (GEL per USD and per GBP), one per weekday plus Saturday — NBG's rate set on Friday
// applies from Saturday — gently waving, so the demo GBP holding has an FX return
const FX_OBSERVATIONS = ([["NBGGELUSD", 2.7, 0.08], ["NBGGELGBP", 3.4, 0.25]] as const).flatMap(([id, mid, amp]) =>
  demoCloses(1, 0, 23).map((p, i) => ({
    series_id: id, observation_date: p.date, value: Math.round((mid + amp * Math.sin(i / (id === "NBGGELGBP" ? 180 : 260))) * 10000) / 10000,
    as_of: "2026-11-29T03:00:00Z",
  })),
);
// SPEC-0007's risk-free rate: a made-up flat 3-month yield of 4 % on every weekday
const DGS3MO_OBSERVATIONS = demoCloses(4, 0, 20).map((p) => ({ series_id: "DGS3MO", observation_date: p.date, value: 4, as_of: "2026-11-29T03:00:00Z" }));
// D-065: a made-up US CPI, one level a month for ten years, rising 2.5 % a year (the what-if's real return)
const CPI_OBSERVATIONS = demoCloses(1, 0, 21)
  .filter((p, i, a) => i === 0 || a[i - 1].date.slice(0, 7) !== p.date.slice(0, 7))
  .map((p, i) => ({ series_id: "CPIAUCSL", observation_date: `${p.date.slice(0, 7)}-01`, value: Math.round(250 * 1.025 ** (i / 12) * 1000) / 1000, as_of: "2026-11-29T03:00:00Z" }));
const QUOTE_TYPES: Record<string, [string, string | null]> = {
  VOO: ["ETF", "Large Blend"], MSFT: ["EQUITY", null], AGG: ["ETF", "Intermediate Core Bond"], IEUR: ["ETF", "Europe Stock"],
  EWJ: ["ETF", "Japan Stock"], JNJ: ["EQUITY", null], HYG: ["ETF", "High Yield Bond"], "BGEO.L": ["EQUITY", null],
};
const ETF_OBSERVATIONS = DEMO_ETFS.flatMap(([ticker, start, drift, seed]) =>
  demoCloses(start, drift, seed).map((p) => ({ series_id: ticker, observation_date: p.date, value: p.value, as_of: "2026-11-29T03:00:00Z" })),
);
const SAMPLE_HEADLINES = [
  ["Stocks edge higher as Treasury yields ease before the jobs report", "Sample Wire"],
  ["Fed officials signal patience on further rate cuts", "Sample Wire"],
  ["Chipmaker beats quarterly earnings estimates, raises guidance", "Sample Daily"],
  ["Oil slips as crude inventories rise for a third week", "Sample Wire"],
  ["Inflation cools in November, core prices steady", "Sample Daily"],
  ["Retailer announces acquisition of a smaller rival", "Sample Daily"],
  ["Dollar firms against the yen after central bank meeting", "Sample Wire"],
  ["Local festival draws record crowds this weekend", "Sample Gazette"],
  ["Gold holds near record as investors weigh growth risks", "Sample Wire"],
  ["Carmaker CEO outlines plans for a new factory", "Sample Daily"],
  ["Unemployment claims fall to a two-month low", "Sample Wire"],
  ["Small caps lag as bond market volatility returns", "Sample Daily"],
].map(([title, publisher], i) => ({
  link: `https://example.test/news/${i + 1}`, title, publisher, category: "top news", source_id: "finnhub", kind: "news", region: "global", image_url: null,
  published_at: new Date(Date.UTC(2026, 10, 29, 12) - i * 47 * 60_000).toISOString(),
}));

// SPEC-0021 (News → Investing): made-up headlines. MORE_GLOBAL are Finnhub's, older than the twelve above, so that Global
// keeps twelve after the split. SAMPLE_INVESTING are the four outlets' own: one title is Finnhub's sixth headline again,
// a little newer (one card per title), and one has nothing a general outlet is shown for.
const MORE_GLOBAL = [
  "Finance ministers discuss a global minimum tax", "Tariffs on farm goods stay in place", "Storm closes roads in the north",
  "Jobless benefits rules change in spring", "World leaders gather for a climate summit", "GDP growth steady in the third quarter",
  "Museum reopens after a long repair",
].map((title, i) => ({
  link: `https://example.test/news/${101 + i}`, title, publisher: "Sample Wire", category: "top news", source_id: "finnhub", kind: "news", region: "global",
  image_url: null, published_at: new Date(Date.UTC(2026, 10, 28, 12) - i * 47 * 60_000).toISOString(),
}));
const investingItem = (source_id: string, publisher: string, title: string, slug: string, published_at: string) => ({
  link: `https://example.test/investing/${slug}`, title, publisher, category: "News", source_id, kind: "news", region: "investing", image_url: null, published_at,
});
const SAMPLE_INVESTING = ([
  ["semafor", "Semafor", "Retailer Announces Acquisition of a Smaller Rival!"],
  ["semafor", "Semafor", "Sample: Shares fall after a weak forecast"],
  ["semafor", "Semafor", "Sample: Toolmaker files for IPO"],
  ["semafor", "Semafor", "Sample: Parliament sets a date"],
  ["pewire", "Private Equity Wire", "Sample: Fund Alpha closes at a record size"],
  ["pewire", "Private Equity Wire", "Sample: Buyout of a parcel company agreed"],
  ["hedgeweek", "Hedgeweek", "Sample: Hedge funds trim their positions"],
  ["altcredit", "Alternative Credit Investor", "Sample: Private credit lender opens an office"],
] as const).map(([source_id, publisher, title], i) => investingItem(source_id, publisher, title, String(i + 1), new Date(Date.UTC(2026, 10, 29, 11, 30) - i * 53 * 60_000).toISOString()));
const INVESTING_SOURCES = [["semafor", "Semafor"], ["pewire", "Private Equity Wire"], ["hedgeweek", "Hedgeweek"],
  ["altcredit", "Alternative Credit Investor"]].map(([id, name]) => ({ id, name, shareable: false }));
const RUN_STATUS: Record<string, unknown>[] = [{ source_id: "fred", result: "success" }];
// The left-out headlines of the last days, switched on for a test's own length through POST /__fake/news?leftout=1 and off
// again with leftout=0: one per sort of REQ-2105 (three of them Finnhub's), and one nine days old, which is not counted.
// With them one outlet's last run is a failed one. many=1: 201 older headlines more, for the 200 a tab shows.
let leftOutNews = false;
let manyNews = false;
// D-739 (topic photos): a day of pictures, switched on for a test's own length through POST /__fake/news?pictures=1 and off
// again by any call without it. Half of Finnhub's headlines are a wire's whose items all carry one and the same address (its
// logo), each title ending in the wire's name; two others have a picture of their own; six more are of topics the samples
// above lack. Georgia gets the OSCE story, and an advertisement at the address its outlet gives paid posts.
let newsPictures = false;
export const WIRE_LOGO = "https://static2.finnhub.io/sample/wire.png";
export const OWN_PICTURES = ["https://image.cnbcfm.com/sample/one.jpg", "https://image.cnbcfm.com/sample/two.jpg"];
export const ADVERT_TITLE = "Sample: კანის ტესტი ბანკის აპლიკაციაში – გაიგეთ ერთი სელფით!";
export const OSCE_TITLE = "Sample: Azerbaijan and Armenia to chair the OSCE as Georgia backs a four-year deal";
const pictureItems = () => [
  ...["Oil tanker traffic slows in the strait", "Foreign ministers meet for talks in Vienna", "Ceasefire holds for a second week",
    "Software makers agree on a common standard", "Airline adds winter routes", "Local museum reopens its east wing"].map((title, i) => ({
    link: `https://example.test/news/${201 + i}`, title: `Sample: ${title} - Reuters`, publisher: "Reuters", category: "top news", source_id: "finnhub", kind: "news",
    region: "global", image_url: WIRE_LOGO, published_at: new Date(Date.UTC(2026, 10, 29, 12, 20) - i * 31 * 60_000).toISOString(),
  })),
  ...[[OSCE_TITLE, "OC Media", "ocmedia", "https://example.test/georgia/osce"], [ADVERT_TITLE, "Netgazeti", "netgazeti", "https://netgazeti.ge/commercial/1/"]].map(([title, publisher, source_id, link], i) => ({
    link, title, publisher, category: "News", source_id, kind: "news", region: "georgia", image_url: null, published_at: new Date(Date.now() - 8 * 86_400_000 - i * 3_600_000).toISOString(),
  })),
];
const pictured = (r: Record<string, unknown>): Record<string, unknown> => {
  if (r.source_id !== "finnhub" || !/^https:\/\/example\.test\/news\/\d+$/.test(String(r.link)) || Number(String(r.link).split("/").at(-1)) > 200) return r;
  if (r.publisher === "Sample Wire") return { ...r, publisher: "Reuters", title: `${r.title} - Reuters`, image_url: WIRE_LOGO };
  const own = ["https://example.test/news/5", "https://example.test/news/8"].indexOf(String(r.link));
  return own < 0 ? r : { ...r, image_url: OWN_PICTURES[own] };
};
const manyItems = () => Array.from({ length: 201 }, (_, i) =>
  investingItem("pewire", "Private Equity Wire", `Sample: Fund ${i + 1} closes`, `many-${i + 1}`, new Date(Date.UTC(2026, 10, 20) - i * 3_600_000).toISOString()));
export const LEFT_OUT_TITLES = ["Sample: 5 dividend stocks to buy now", "Sample: What a market rally means for your portfolio", "Sample: Hedge fund Beta hires a risk chief",
  "Sample: Private equity awards open for entry", "Sample: Millionaires share their market habits", "Sample: Best ETFs as markets fell"];
const leftOutItems = () =>
  LEFT_OUT_TITLES.map((title, i) => {
    const at = new Date(Date.now() - (i === 5 ? 9 * 24 : 3 + i) * 3_600_000).toISOString();
    return i < 3
      ? { link: `https://example.test/news/left-${i}`, title, publisher: "Sample Wire", category: "top news", source_id: "finnhub", kind: "news", region: "global", image_url: null, published_at: at }
      : investingItem(i === 3 ? "pewire" : "semafor", i === 3 ? "Private Equity Wire" : "Semafor", title, `left-${i}`, at);
  });

// SPEC-0008's screenshots: two made-up digests in the sectioned shape (sample text and numbers, newest first), one
// older bulleted digest that the site leaves out, and sample judgements of six headlines.
const tile = (id: string, name: string, value: string, change: string | null, extra: Record<string, unknown> = {}) => ({
  id, name, value, change,
  direction: change === null ? null : change.startsWith("+") ? "up" : change.startsWith("-") ? "down" : "flat",
  unusual: false, ...extra,
});
const NETS = [17, -15, 30, 8, -40, 22, 5, -10, 45, 12, -25, 0, 35, -5];
// SPEC-0009's "What the market thinks": made-up tone counts and positions (sample numbers, not CFTC data)
const position = (asset: string, market: string, group: string, net: number, pct: number, change: number) => ({
  asset, market, group, report_date: "2026-11-25", report_text: "Nov 25", net, side: net > 0 ? "long" : net < 0 ? "short" : "flat",
  net_text: `${Math.abs(net).toLocaleString("en-US")} contracts`, percentile: pct,
  percentile_text: `${pct}${pct % 10 === 1 && pct !== 11 ? "st" : pct % 10 === 2 && pct !== 12 ? "nd" : pct % 10 === 3 && pct !== 13 ? "rd" : "th"} percentile`,
  crowding: pct > 70 ? "long" : pct < 30 ? "short" : "neutral",
  crowding_text: pct > 70 ? "crowded long" : pct < 30 ? "crowded short" : "neutral",
  weeks: 156, change, change_text: change ? `${change > 0 ? "+" : "-"}${Math.abs(change).toLocaleString("en-US")}` : "0",
});
const tone = (b: number, n: number, br: number) => {
  const count = b + n + br;
  const net = count >= 3 ? Math.round(((b - br) / count) * 100) : null;
  return { label: net === null ? null : net >= 20 ? "Bullish" : net <= -20 ? "Bearish" : "Neutral", count,
    counts: { Bullish: b, Neutral: n, Bearish: br }, net };
};
const view = (id: string, name: string, news: ReturnType<typeof tone>, pos: ReturnType<typeof position> | null) => ({
  id, name, news, positioning: pos,
  overall: news.label === null || pos === null ? null
    : news.label === "Bullish" && pos.crowding === "long" ? "up" : news.label === "Bearish" && pos.crowding === "short" ? "down"
    : news.label === "Neutral" && pos.crowding === "neutral" ? "neutral" : "mixed",
});
const SAMPLE_ASSETS = [
  view("SPX", "S&P 500", tone(3, 1, 0), position("S&P 500", "E-mini S&P 500, CME", "leveraged funds", -248360, 31, 3_870)),
  view("NDX", "Nasdaq-100", tone(2, 1, 0), position("Nasdaq-100", "Nasdaq Mini, CME", "leveraged funds", 12_450, 64, -1_210)),
  view("GOLD", "Gold", tone(3, 0, 0), position("Gold", "Gold, COMEX", "non-commercial", 151_238, 78, -6_111)),
  view("UST", "US Treasuries", tone(1, 1, 2), position("US Treasuries", "10-Year T-Note, CBOT", "leveraged funds", -812_400, 12, -15_300)),
  view("USD", "US Dollar", tone(0, 1, 0), position("US Dollar", "US Dollar Index, ICE Futures U.S.", "leveraged funds", 4_120, 55, 0)),
  view("OIL", "Oil", tone(0, 1, 3), position("Oil", "WTI crude oil (physical), NYMEX", "non-commercial", 98_700, 9, -12_480)),
  view("BTC", "Bitcoin", tone(0, 0, 0), position("Bitcoin", "Bitcoin, CME", "leveraged funds", -1_830, 40, 220)),
];
const VIXES = [17.85, 21.4, 16.2, 15.1, 24.6, 19.3, 14.2, 13.8, 18.9, 22.7, 31.2, 26.5, 17.1, 16.6];
const UPS = [7, 4, 10, 8, 2, 9, 6, 5, 11, 7, 3, 6, 9, 6];
const bandOf = (v: number) => (v < 15 ? "calm" : v < 20 ? "normal" : v <= 30 ? "elevated" : "stress");
// fourteen made-up data dates, newest first
const SAMPLE_DATES = NETS.map((_, i) => new Date(Date.UTC(2026, 10, 28) - i * 86_400_000).toISOString().slice(0, 10));
const ctx = (w: string, m: string, ytd: string, pct: string, lo: string, hi: string) => `1W ${w} · 1M ${m} · YTD ${ytd} · ${pct} percentile of 1Y range (${lo}–${hi})`;
const sampleEngine = (i: number) => ({
  close_date: SAMPLE_DATES[i],
  news_to: new Date(Date.parse(`${SAMPLE_DATES[i]}T00:00:00Z`) + 2 * 86_400_000 + 12 * 3_600_000 + 10 * 60_000).toISOString(),
  changes: i + 1 < NETS.length
    ? {
        since_close_date: SAMPLE_DATES[i + 1],
        net: { now: NETS[i], prev: NETS[i + 1], delta: NETS[i] - NETS[i + 1] },
        vix_band: { now: bandOf(VIXES[i]), prev: bandOf(VIXES[i + 1]), now_level: VIXES[i].toFixed(2), prev_level: VIXES[i + 1].toFixed(2) },
        breadth: { now: `${UPS[i]} of 13 up`, prev: `${UPS[i + 1]} of 13 up` },
      }
    : null,
  sections: {
    equities: [tile("SPY", "S&P 500 (SPY)", "602.15", "+0.42%", { context: ctx("+1.10%", "+2.35%", "+15.20%", "92nd", "480.10", "610.40") }),
      tile("QQQ", "Nasdaq 100 (QQQ)", "521.30", "+0.61%", { context: ctx("+1.40%", "+3.05%", "+18.75%", "95th", "402.00", "525.10") }),
      tile("IWM", "Russell 2000 (IWM)", "231.04", "-0.35%", { context: ctx("-0.80%", "+0.95%", "+6.10%", "71st", "190.20", "245.70") })],
    rates_fx: [tile("DGS2", "2-Year Treasury", "3.60%", "-3 bp", { context: ctx("-8 bp", "-15 bp", "-62 bp", "18th", "3.48%", "4.32%") }),
      tile("DGS10", "10-Year Treasury", "4.12%", "-6 bp", { context: ctx("-11 bp", "-19 bp", "-45 bp", "24th", "3.95%", "4.79%") }),
      tile("2s10s", "US 2s10s Spread", "52 bp", "-3 bp", { context: ctx("-3 bp", "-4 bp", "+17 bp", "88th", "21 bp", "61 bp") }),
      tile("NBGGELUSD", "GEL per USD", "2.7012", "0.00%", { context: ctx("+0.05%", "-0.12%", "-1.40%", "35th", "2.6810", "2.7590") })],
    commodities: [tile("GLD", "Gold (GLD)", "245.60", "+1.85%", { unusual: true, context: ctx("+2.60%", "+4.10%", "+28.40%", "99th", "180.30", "245.60") }),
      tile("BNO", "Brent Oil (BNO)", "29.85", "-2.93%", { context: ctx("-4.20%", "-6.75%", "-9.10%", "12th", "28.70", "35.40") })],
    macro: [
      { id: "CPIAUCSL", name: "US CPI", value: "2.9% YoY", change: null, direction: null, previous: "3.0% YoY", period: "2026-10-01", new: false },
      { id: "PAYEMS", name: "US Nonfarm Payrolls", value: "+119k", change: null, direction: null, previous: "+100k", period: "2026-11-01", new: true },
      { id: "UNRATE", name: "US Unemployment Rate", value: "4.50%", change: "+10 bp", direction: "up", previous: "4.40%", period: "2026-11-01", new: true },
    ],
  },
  vix: { level_text: VIXES[i].toFixed(2), band: bandOf(VIXES[i]) },
  breadth: { up: UPS[i], down: 12 - UPS[i], flat: 1, total: 13, text: `${UPS[i]} of 13 up` },
  sentiment: {
    counts: { Bullish: 3, Neutral: 1, Bearish: 2 }, total: 6, net: NETS[i],
    top_bullish: [1, 5, 3].map((n) => ({ title: SAMPLE_HEADLINES[n - 1].title, link: `https://example.test/news/${n}`, confidence: 0.7 })),
    top_bearish: [4, 12].map((n) => ({ title: SAMPLE_HEADLINES[n - 1].title, link: `https://example.test/news/${n}`, confidence: 0.7 })),
  },
  causes: {
    n0000sample: { title: SAMPLE_HEADLINES[3].title, link: "https://example.test/news/4" },
    n0000second: { title: SAMPLE_HEADLINES[11].title, link: "https://example.test/news/12" },
  },
  assets: SAMPLE_ASSETS,
});
const SHORT = {
  equities: { text: "Sample text: the S&P 500 rose 0.42% and the Nasdaq 100 0.61%; small caps slipped 0.35%.", cause_id: null },
  rates_fx: { text: "Sample text: the 10-year yield fell 6 bp to 4.12%. The lari held at 2.7012.", cause_id: null },
  commodities: { text: "Sample text: gold rose 1.85%, an unusual move; Brent fell 2.93% on rising inventories.", cause_id: "n0000sample" },
  macro: { text: "Sample text: payrolls grew by 119k and unemployment rose to 4.50%, both new since the last digest.", cause_id: null },
};
const FULL = {
  sections: {
    equities: { text: "Sample text: the S&P 500 rose 0.42% to 602.15 and the Nasdaq 100 added 0.61%. Small caps slipped 0.35%, so the gain was narrow. Over the month the S&P 500 is up 2.35% and 15.20% this year. It sits at the 92nd percentile of its 1-year range.", cause_id: null },
    rates_fx: { text: "Sample text: the 10-year yield fell 6 bp to 4.12%, and the 2-year 3 bp to 3.60%. The 2s10s spread narrowed 3 bp to 52 bp. Yields are 45 bp lower this year. The lari was flat at 2.7012.", cause_id: null },
    commodities: { text: "Sample text: gold rose 1.85%, an unusual move that puts it at the top of its 1-year range. Brent fell 2.93% as inventories rose for a third week. Brent is down 9.10% this year.", cause_id: "n0000sample" },
    macro: { text: "Sample text: payrolls grew by 119k, up from 100k. Unemployment rose 10 bp to 4.50%. CPI inflation was 2.9% YoY, unchanged since the last release.", cause_id: null },
  },
  our_read: { text: "Sample text: gold at its 1-year high while stocks also rose is not a classic flight to safety. Falling yields with a flat lari point to easing at home rather than dollar strength. Breadth of 7 of 13 up is weaker than the index move suggests, so the rally is narrow.", cause_id: null },
  risks: [
    { text: "Sample text: a 10-year yield back above 4.12% would undo the week's easing.", cause_id: null },
    { text: "Sample text: further inventory builds could push Brent below its 1-year low of 28.70.", cause_id: "n0000second" },
  ],
};
const MARKET_READ = { text: "Sample text: gold at its 1-year high while stocks also rose is not a classic flight to safety. Breadth of 7 of 13 up says the rally is narrow.", cause_id: null };
const digestRow = (id: number, i: number, createdAt: string, headline: string, full: boolean) => ({
  id, digest_date: SAMPLE_DATES[i], created_at: createdAt, model: "sample", status: "ok",
  body: { headline, sections: SHORT, watch_next: "Sample text: Friday's payrolls report and whether the 10-year holds near 4.12%.",
    full: full ? FULL : null, market_read: full ? MARKET_READ : null, engine: sampleEngine(i) },
});
const SAMPLE_DIGESTS = [
  // one digest per data date (REQ-811): the newest was replaced in place by a Regenerate at 12:40
  digestRow(100, 0, "2026-11-30T12:40:00Z", "Sample digest: stocks edge up while yields ease before payrolls", true),
  ...SAMPLE_DATES.slice(1).map((d, k) =>
    // the oldest one predates the full texts: the page shows its short texts
    digestRow(98 - k, k + 1, new Date(Date.parse(`${d}T02:40:00Z`) + 2 * 86_400_000).toISOString(), `Sample digest for the close of ${d}`, k + 1 < SAMPLE_DATES.length - 1),
  ),
  {
    // the first, bulleted shape (before 2026-12-11): never shown
    id: 0, digest_date: "2026-11-01", created_at: "2026-11-01T02:40:00Z", model: "sample", status: "ok",
    body: { headline: "Sample digest in the old shape", bullets: ["a", "b", "c", "d"], watch_next: "Sample." },
  },
];
const SAMPLE_SENTIMENT = (
  [
    [1, "Bullish", "Lower yields support equity valuations (sample)."],
    [2, "Neutral", "Patience on cuts was expected (sample)."],
    [3, "Bullish", "An earnings beat lifts the chip sector (sample)."],
    [4, "Bearish", "Rising inventories point to weaker oil demand (sample)."],
    [5, "Bullish", "Cooler inflation leaves room for easing (sample)."],
    [12, "Bearish", "Bond volatility weighs on small caps (sample)."],
  ] as const
).map(([n, label, reason]) => ({
  item_link: `https://example.test/news/${n}`, digest_id: 100, label, confidence: 0.7, assets: ["SPY"], reason,
}));

const DEMO_GENERAL = "00000000-0000-4000-8000-0000000000e1";
const DEMO_SECOND = "00000000-0000-4000-8000-0000000000e2";
// The Radar's screenshots: made-up regulator items (sample data), one or more per theme the rules know.
const SAMPLE_RADAR = [
  ["fsb", "FSB", "Sample: report on resolvability of banks and bail-in execution"],
  ["ecb", "ECB", "Sample: supervisory priorities for the coming year"],
  ["bis", "BIS", "Sample: stablecoins and the future of tokenised payments"],
  ["eba", "EBA", "Sample: guidelines on liquidity risk and funding plans"],
  ["boe", "BoE", "Sample: climate transition plans for insurers"],
  ["fed", "Fed", "Sample: capital requirements and stress test results"],
  ["ecb", "ECB", "Sample: speech on the digital euro and instant payments"],
  ["eba", "EBA", "Sample: report on money laundering and terrorist financing risks"],
  ["boe", "BoE", "Sample: consumer duty and fair value for mortgage customers"],
  ["bis", "BIS", "Sample: annual economic report"],
  // SPEC-0013: the new institutions and themes, so the grid, the theme tabs and the pager have something to show
  ["srb", "SRB", "Sample: SRB confirms banks meet their MREL targets", "News"],
  ["fdic", "FDIC", "Sample: speech on deposit insurance reform", "Speech"],
  ["fdic", "FDIC", "Sample: Financial Institution Letter on payment stablecoin issuers", "Letter"],
  ["bis", "BIS", "Sample: artificial intelligence and financial stability", "Speech"],
  ["worldbank", "World Bank", "Sample: Global Economic Prospects, January", "Publication"],
  ["eib", "EIB", "Sample: EIB signs a loan for battery storage and grid upgrades", "Press release"],
  ["adb", "ADB", "Sample: ADB appoints a vice-president", "Press release"],
  ["aiib", "AIIB", "Sample: AIIB commits funds for climate mitigation", "News"],
  ["fed", "Fed", "Sample: Federal Reserve issues FOMC statement", "Monetary Policy"],
  ["ecb", "ECB", "Sample: supervisors' guide on AI models in banks", "Publication"],
  ["boe", "BoE", "Sample: Bank rate maintained, Monetary Policy Summary", "News"],
].map(([source_id, publisher, title, category], i) => ({
  link: `https://example.test/radar/${i + 1}`, title, publisher, category: category ?? "Press release", source_id, kind: "radar", image_url: null,
  published_at: new Date(Date.UTC(2026, 10, 28, 12) - i * 5 * 3_600_000).toISOString(),
  as_of: new Date(Date.UTC(2026, 10, 28, 12) - i * 5 * 3_600_000).toISOString(), // stored the moment it was published
}));

// SPEC-0016 AC-1621 ("Radar with two themes on page 3"): 30 more made-up items in two themes, older than the ones
// above, served only while a test has switched them on (POST /__fake/radar-extra?on=1) — every other check keeps its
// 21 publications.
const EXTRA_RADAR = Array.from({ length: 30 }, (_, i) => ({
  link: `https://example.test/radar/extra-${i + 1}`,
  title: i % 2 ? `Sample extra ${i + 1}: capital buffers and leverage ratio` : `Sample extra ${i + 1}: climate scenario analysis`,
  publisher: i % 2 ? "BIS" : "ECB", category: "Publication", source_id: i % 2 ? "bis" : "ecb", kind: "radar", image_url: null,
  published_at: new Date(Date.UTC(2026, 10, 20, 12) - i * 3 * 3_600_000).toISOString(),
}));
let radarExtra = false;

// SPEC-0016 AC-1631 (the home page, Today): what a test switches for its own length through POST /__fake/today and
// puts back afterwards — every other check keeps the sample data above.
//   role=owner|viewer|none   who the signed-in account is. A viewer is answered as row-level security answers one
//                            (ADR-0101): the registry and the run tables as they are, observations and feed items of
//                            shareable sources only, and nothing of the digests, the quotes or the portfolio schema.
//   digest=sample|none|today the stored digests: the samples (the newest written in November), none at all, or the
//                            samples with one more written a minute ago.
//   radar=1|0                eleven more Radar items published from one hour to eighty hours ago.
type FakeRole = "owner" | "viewer" | "none";
let fakeRole: FakeRole = "owner";
let digestMode: "sample" | "none" | "today" = "sample";
let radarFresh = false;
const FRESH_HOURS = [1, 2, 3, 5, 8, 12, 20, 30, 47, 60, 80];
const freshRadar = () =>
  FRESH_HOURS.map((h, i) => ({
    link: `https://example.test/radar/fresh-${i + 1}`,
    title: i % 2 ? `Sample fresh ${i + 1}: liquidity coverage and funding plans` : `Sample fresh ${i + 1}: stablecoin reserve rules`,
    publisher: i % 2 ? "EBA" : "BIS", category: "Press release", source_id: i % 2 ? "eba" : "bis", kind: "radar", image_url: null,
    published_at: new Date(Date.now() - h * 3_600_000).toISOString(),
  }));
// Written on the current Tbilisi day, whatever the minute the checks run in: a minute ago, but never before the first
// second of today in Tbilisi (UTC+4 the whole year, no summer time) — "a minute ago" alone is yesterday's digest in the
// first minute after Tbilisi's midnight — and never after now (the first second of the day).
const TBILISI_AHEAD = 4 * 3_600_000;
const todaysDigest = () => {
  const now = Date.now();
  const dayStart = Math.floor((now + TBILISI_AHEAD) / 86_400_000) * 86_400_000 - TBILISI_AHEAD;
  const written = new Date(Math.min(now, Math.max(now - 60_000, dayStart + 1_000))).toISOString();
  return { ...digestRow(101, 0, written, "Sample digest written today: gold leads while stocks pause", true), digest_date: written.slice(0, 10) };
};
// SPEC-0017 AC-1703 (the Economy pages' "before" record): a late day, switched on for a test's own length through
// POST /__fake/economy?late=1 and off again with late=0 — every other check keeps the sample data as it is.
//   late=1   the Pension Fund's net assets stopped arriving two weeks ago and its registry row calls that late (so its
//            tile is stale), and no Georgia headline is stored (the news block's "nothing loaded" state).
// The tile hidden from viewers needs no switch: the National Bank's source is not shareable (GEORGIA_SOURCES below).
let economyLate = false;
const LATE_SERIES = "PFGNAV";
const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);
function lateRows(key: string, rows: Record<string, unknown>[]): Record<string, unknown>[] {
  if (key === "core.series") return rows.map((r) => (r.id === LATE_SERIES ? { ...r, stale_after_business_days: 2 } : r));
  if (key === "markets.observations_latest") return rows.filter((r) => r.series_id !== LATE_SERIES || String(r.observation_date) < daysAgo(14));
  if (key === "markets.feed_items") return rows.filter((r) => r.region !== "georgia");
  return rows;
}

// D-102 (the Economy pages' exact figures): the United States' five series, switched on for a test's own length through
// POST /__fake/economy?us=1 and off again by any call without it — every other check keeps the sample data as it is
// (without the switch the US page shows "Not in the registry", which is what the "before" record holds).
//   us=1   the registry rows of CPIAUCSL, CPILFESL, DFF, UNRATE and PAYEMS, and observations on FIXED dates ending in
//          November 2026 (made-up numbers, not FRED's), so the page's figures are the same on every day the checks run.
// What e2e/economy.spec.ts expects on the page is worked out by hand from the numbers below:
//   CPIAUCSL  Nov 2024 300.000 · Oct 2025 309.000 · Nov 2025 310.000 · Oct 2026 318.888 · Nov 2026 319.300
//             → year on year: Nov 2026 3.0 %, Oct 2026 3.2 %, Nov 2025 3.33 %
//   DFF       4.83 to Dec 10, 2025 · 4.33 from Dec 11, 2025 to Nov 29, 2026 · 4.08 on Nov 30, 2026
//   UNRATE    4.0 in every month but Nov 2025 3.7 · Oct 2026 3.9 · Nov 2026 4.1
//   PAYEMS    +100 a month but Nov 2025 +200 · Oct 2026 +150 · Nov 2026 −70 (thousands)
let economyUs = false;
const US_FIRST = [2024, 1] as const; // January 2024 … November 2026: 35 months
const US_MONTHS = Array.from({ length: 35 }, (_, i) => new Date(Date.UTC(US_FIRST[0], US_FIRST[1] - 1 + i, 1)).toISOString().slice(0, 10));
const US_CPI: Record<string, number> = { "2024-11-01": 300, "2025-10-01": 309, "2025-11-01": 310, "2026-10-01": 318.888, "2026-11-01": 319.3 };
const US_UNRATE: Record<string, number> = { "2025-11-01": 3.7, "2026-10-01": 3.9, "2026-11-01": 4.1 };
const US_JOBS: Record<string, number> = { "2025-11-01": 200, "2026-10-01": 150, "2026-11-01": -70 };
const US_ROW = (id: string, short_title: string, units: string, unit_symbol: string, frequency: string) => ({
  id, source_id: "fred", title: `${short_title} (sample data)`, short_title, units, unit_symbol, frequency,
  stale_after_business_days: 9999, credit_line: "Sample: FRED", definition: "Sample data for the browser checks", transformation: "none",
  source_url: "https://example.test/",
});
const US_ROWS = [
  US_ROW("CPIAUCSL", "US CPI", "Index 1982-1984=100", "", "Monthly"),
  US_ROW("CPILFESL", "US Core CPI", "Index 1982-1984=100", "", "Monthly"),
  US_ROW("DFF", "Fed Funds Rate", "Percent", "%", "Daily"),
  US_ROW("UNRATE", "US Unemployment Rate", "Percent", "%", "Monthly"),
  US_ROW("PAYEMS", "US Nonfarm Payrolls", "Thousands of Persons", "", "Monthly"),
];
const usDays = (from: string, to: string) => {
  const out: string[] = [];
  for (let d = new Date(`${from}T00:00:00Z`); d.toISOString().slice(0, 10) <= to; d.setUTCDate(d.getUTCDate() + 1)) out.push(d.toISOString().slice(0, 10));
  return out;
};
const usObs = (series_id: string, points: { date: string; value: number }[]) =>
  points.map((p) => ({ series_id, observation_date: p.date, value: p.value, as_of: "2026-12-01T03:00:00Z" }));
const US_OBSERVATIONS = [
  ...usObs("CPIAUCSL", US_MONTHS.map((date, i) => ({ date, value: US_CPI[date] ?? 290 + i * 0.5 }))),
  ...usObs("CPILFESL", US_MONTHS.map((date, i) => ({ date, value: 295 + i * 0.6 }))),
  ...usObs("DFF", usDays("2025-11-01", "2026-11-30").map((date) => ({ date, value: date <= "2025-12-10" ? 4.83 : date <= "2026-11-29" ? 4.33 : 4.08 }))),
  ...usObs("UNRATE", US_MONTHS.map((date) => ({ date, value: US_UNRATE[date] ?? 4 }))),
  ...usObs("PAYEMS", US_MONTHS.map((date, i, all) => ({ date, value: 155_000 + all.slice(1, i + 1).reduce((sum, m) => sum + (US_JOBS[m] ?? 100), 0) }))),
];
const US_IDS = new Set(US_ROWS.map((r) => r.id));
function usRows(key: string, rows: Record<string, unknown>[]): Record<string, unknown>[] {
  if (key === "core.series") return [...rows.filter((r) => !US_IDS.has(String(r.id))), ...US_ROWS];
  if (key === "markets.observations_latest") return [...rows.filter((r) => !US_IDS.has(String(r.series_id))), ...US_OBSERVATIONS];
  return rows;
}

// PLAN-0005 T9 (the key line on a phone): a figure of Georgia's key line that is late, switched on for a test's own
// length through POST /__fake/economy?stalekey=1 and off again by any call without it.
//   stalekey=1   the GEL per USD rate stopped arriving two weeks ago and its registry row calls that late, so its tile
//                in the key line carries the "stale" mark — the tallest state such a tile has.
//   stalekey=long   the same for the figure with the longest title, "Georgia Real GDP, YoY" (D-132).
let economyStaleKey: string | null = null;
const STALE_KEY_SERIES: Record<string, string> = { "1": "NBGGELUSD", long: "GEOSTATGDPYOY" };
function staleKeyRows(stale: string, key: string, rows: Record<string, unknown>[]): Record<string, unknown>[] {
  if (key === "core.series") return rows.map((r) => (r.id === stale ? { ...r, stale_after_business_days: 2 } : r));
  if (key === "markets.observations_latest") return rows.filter((r) => r.series_id !== stale || String(r.observation_date) < daysAgo(14));
  return rows;
}

// SPEC-0023 (the home page, Today): more switches of POST /__fake/today, each for a test's own length and put back
// by the test (e2e/today.spec.ts afterEach).
//   story=plain|picture|host|nocause|unsafe   the newest digest's cited item. plain: the samples as they are (an item
//        without a picture). picture: the Market read cites headline 12, which has a picture on an allowed host, while
//        a section cites headline 4. host: the same with the picture on a host that is not allowed. nocause: nothing is
//        cited. unsafe: headline 12's title holds markup and its link is a javascript: address; the picture is allowed.
//   seven=all|gaps|none   the seven companies of "Magnificent 7". all: each has its closes. gaps: Tesla's newest close is
//        missing (its last one is a day older), Nvidia's closes stopped two weeks ago, Meta has none. none: no close at all.
//   lari=default|full|stale   full: the euro's rate is stored too, and the dollar has a rate that applies from the day
//        after tomorrow. stale: the dollar's rate stopped arriving two weeks ago and its registry row calls that late.
//   nofund=1|0   the bond fund (TLT) has no stored close.
//   latefund=1|0 the bond fund's closes stopped two weeks ago and its registry row calls that late.
//   watch=lists|none   none: the owner's lists hold no ticker.
//   rates=none|pce|cpi|all   all: both of the next two, so every series the block can read is stored. The two US lines of "Policy rates and inflation" (Georgia's are always stored). pce: the
//        Federal Reserve's target rate (4.75, then 4.25 for the last hundred days) and the PCE index, 3 % a year, both
//        from the FRED source that is not shared. cpi: only the effective rate (4.12) and the CPI, 4 % a year, both shared.
//   storyread=ok|slow|fail   the read of the one news item the main story cites (the picture's read): slow answers
//        after eight seconds, fail answers with an error; every other read is as it was.
type Story = "plain" | "picture" | "host" | "nocause" | "unsafe" | "logo"; // logo: the cited item carries the wire's logo (pictures=1)
let story: Story = "plain";
let storyRead: "ok" | "slow" | "fail" = "ok";
const STORY_READ_SLOW_MS = 8_000;
let seven: "all" | "gaps" | "none" = "all";
let lari: "default" | "full" | "stale" = "default";
let noFund = false;
let lateFund = false;
let watch: "lists" | "none" = "lists";
let rates: "none" | "pce" | "cpi" | "all" = "none";
const RATES_ROW = (id: string, source_id: string, units: string, frequency: string) => ({ ...US_ROW(id, id, units, "", frequency), source_id, credit_line: `Sample: ${source_id}` });
function ratesSeries(): Record<string, unknown>[] {
  const pce = [RATES_ROW("PCEPI", "fred-third-party", "Index 2017=100", "Monthly"), RATES_ROW("DFEDTARU", "fred-third-party", "Percent", "Daily")];
  const cpi = [RATES_ROW("CPIAUCSL", "fred", "Index 1982-1984=100", "Monthly"), RATES_ROW("DFF", "fred", "Percent", "Daily")];
  return { none: [], pce, cpi, all: [...pce, ...cpi] }[rates];
}
function ratesObservations(): Record<string, unknown>[] {
  if (rates === "none") return [];
  const yearly = (growth: number) => monthsFrom(monthsBack(75), 75, (i) => 100 * growth ** (i / 12));
  const daily = (value: (ago: number) => number) => Array.from({ length: 2200 }, (_, i) => ({ date: daysAgo(2200 - i), value: value(2200 - i) }));
  const pce = [...usObs("PCEPI", yearly(1.03)), ...usObs("DFEDTARU", daily((ago) => (ago > 100 ? 4.75 : 4.25)))];
  const cpi = [...usObs("CPIAUCSL", yearly(1.04)), ...usObs("DFF", daily(() => 4.12))];
  return { pce, cpi, all: [...pce, ...cpi] }[rates];
}
/** story=unsafe: the Radar's two newest items carry markup in the title, one with a plain http address, one with a
 *  javascript: one. */
const unsafeRadar = () =>
  ["http://example.test/radar/plain", "javascript:alert(2)"].map((link, i) => ({
    link, title: UNSAFE_TITLE, publisher: "BIS", category: "Press release", source_id: "bis", kind: "radar", image_url: null,
    published_at: new Date(Date.now() - (i + 1) * 60_000).toISOString(),
  }));
export const STORY_PICTURE = "https://s.yimg.com/sample/story.jpg";
export const UNSAFE_TITLE = 'Sample <img src="x" onerror="alert(1)"><b>bold</b> headline';
const UNSAFE_LINK = "javascript:alert(1)";
const STORY_LINK = "https://example.test/news/12";
type Cited = { cause_id: string | null };
function storyDigest(row: Record<string, unknown>): Record<string, unknown> {
  const body = row.body as { sections?: Record<string, Cited>; market_read?: Cited | null; engine?: { causes: Record<string, { title: string; link: string }> } };
  if (story === "plain" || !body.sections || !body.engine) return row;
  if (story === "nocause") {
    const sections = Object.fromEntries(Object.entries(body.sections).map(([k, v]) => [k, { ...v, cause_id: null }]));
    return { ...row, body: { ...body, sections, market_read: body.market_read ? { ...body.market_read, cause_id: null } : null } };
  }
  const causes = story === "unsafe" ? { ...body.engine.causes, n0000second: { title: UNSAFE_TITLE, link: UNSAFE_LINK } } : body.engine.causes;
  return { ...row, body: { ...body, market_read: body.market_read ? { ...body.market_read, cause_id: "n0000second" } : null, engine: { ...body.engine, causes } } };
}
function storyItem(row: Record<string, unknown>): Record<string, unknown> {
  if (row.link !== STORY_LINK || story === "plain" || story === "nocause") return row;
  if (story === "logo") return { ...row, publisher: "Reuters", title: `${row.title} - Reuters`, image_url: WIRE_LOGO };
  if (story === "host") return { ...row, image_url: "https://pictures.example.test/story.jpg" };
  return story === "unsafe" ? { ...row, image_url: STORY_PICTURE, title: UNSAFE_TITLE, link: UNSAFE_LINK } : { ...row, image_url: STORY_PICTURE };
}
/** The six of the seven that are no demo ticker (MSFT is): in the registry as the migration of 2026-12-28 writes them. */
const SEVEN_EXTRA: [string, string, string, number][] = [
  ["AAPL", "Apple Inc.", "apple.com", 231], ["GOOGL", "Alphabet Inc.", "abc.xyz", 176], ["AMZN", "Amazon.com, Inc.", "aboutamazon.com", 205],
  ["META", "Meta Platforms, Inc.", "meta.com", 1580], ["NVDA", "NVIDIA Corporation", "nvidia.com", 139], ["TSLA", "Tesla, Inc.", "tesla.com", 342],
];
const SEVEN_ROWS = SEVEN_EXTRA.map(([id, title, site]) => ({
  id, source_id: "yahoo", title, short_title: id, units: "USD, adjusted close", unit_symbol: "", frequency: "Daily", stale_after_business_days: 2,
  credit_line: "Sample: Yahoo Finance", currency: "USD", exchange: "NasdaqGS", instrument_type: "EQUITY", website: `https://www.${site}`, fund_family: null,
}));
const SEVEN_OBSERVATIONS = SEVEN_EXTRA.flatMap(([id, , , start], i) =>
  demoCloses(start, 0, i + 20).slice(-70).map((p) => ({ series_id: id, observation_date: p.date, value: p.value, as_of: "2026-11-29T03:00:00Z" })));
function sevenCloses(rows: Record<string, unknown>[]): Record<string, unknown>[] {
  const there = new Set(rows.map((r) => r.series_id));
  const all = [...rows, ...SEVEN_OBSERVATIONS.filter((r) => !there.has(r.series_id))];
  if (seven === "all") return all;
  const ids = new Set<unknown>(["MSFT", ...SEVEN_EXTRA.map(([id]) => id)]);
  if (seven === "none") return all.filter((r) => !ids.has(r.series_id));
  const newest = SEVEN_OBSERVATIONS.at(-1)!.observation_date;
  return all.filter((r) => r.series_id !== "META" && (r.series_id !== "TSLA" || r.observation_date !== newest) && (r.series_id !== "NVDA" || String(r.observation_date) < daysAgo(14)));
}
function todayRows(key: string, stored: Record<string, unknown>[]): Record<string, unknown>[] {
  const own = new Set(ratesSeries().map((r) => r.id)); // the switch's rows stand in for the samples' own of the same series
  const rows: Record<string, unknown>[] =
    key === "core.series" ? [...stored.filter((r) => !own.has(r.id)), ...ratesSeries(), ...SEVEN_ROWS.filter((r) => !stored.some((s) => s.id === r.id))]
    : key === "markets.observations_latest" ? [...stored.filter((r) => !own.has(r.series_id)), ...ratesObservations()]
    : stored;
  if (key === "core.series" && lari === "stale") return rows.map((r) => (r.id === "NBGGELUSD" ? { ...r, stale_after_business_days: 2 } : r));
  if (key === "core.series" && lateFund) return rows.map((r) => (r.id === "TLT" ? { ...r, stale_after_business_days: 2 } : r));
  if (key === "portfolio.watchlist" && watch === "none") return [];
  if (key === "markets.feed_items") return [...(story === "unsafe" ? unsafeRadar() : []), ...rows.map(storyItem)];
  if (key === "markets.digests") return rows.map(storyDigest);
  if (key !== "markets.observations_latest") return rows;
  let out = rows;
  if (lateFund) out = out.filter((r) => r.series_id !== "TLT" || String(r.observation_date) < daysAgo(14));
  out = sevenCloses(out);
  if (noFund) out = out.filter((r) => r.series_id !== "TLT");
  if (lari === "stale") out = out.filter((r) => r.series_id !== "NBGGELUSD" || String(r.observation_date) < daysAgo(14));
  if (lari === "full") out = [...out, ...obs("NBGGELEUR", FX_OBSERVATIONS.filter((o) => o.series_id === "NBGGELUSD").map((o) => ({ date: o.observation_date, value: Math.round(o.value * 11_000) / 10_000 }))), ...obs("NBGGELUSD", [{ date: daysAgo(-2), value: 9.9999 }])];
  return out;
}

// SPEC-0018 step B / PLAN-0010 T7–T8: the five countries of the group "emerging-markets", switched on for a test's own
// length through POST /__fake/economy?emerging=1 and off again by any call without it.
//   emerging=1   country news of three outlets (EMERGING_NEWS below), and seven sources and their 30 series, as the migrations 20261225000400 and 20261226002300 (the dram's rate) register them, with made-up numbers.
//                Four banks are not shareable (Uzbekistan's, the Kyrgyz Republic's, Armenia's, Azerbaijan's), so a
//                viewer has Kazakhstan alone: each of the other four has two key figures for a viewer, and no page.
// Without the switch none of the series is in the registry, which is the live site before the first run.
let economyEmerging = false;
type EmergingRate = { id: string; source: string; bank: string; short: string; units: string; last: number };
const EMERGING: { iso: string; name: string; rate: EmergingRate | null }[] = [
  { iso: "KAZ", name: "Kazakhstan", rate: { id: "NBKKZTUSD", source: "nbk", bank: "National Bank of Kazakhstan", short: "KZT per USD", units: "Kazakhstani tenge per US dollar", last: 543.21 } },
  { iso: "UZB", name: "Uzbekistan", rate: { id: "CBUUZSUSD", source: "cbu", bank: "Central Bank of Uzbekistan", short: "UZS per USD", units: "Uzbek soum per US dollar", last: 12345.67 } },
  { iso: "KGZ", name: "Kyrgyzstan", rate: { id: "NBKRKGSUSD", source: "nbkr", bank: "National Bank of the Kyrgyz Republic", short: "KGS per USD", units: "Kyrgyz som per US dollar", last: 98.7654 } },
  { iso: "ARM", name: "Armenia", rate: { id: "CBAAMDUSD", source: "cba", bank: "Central Bank of Armenia", short: "AMD per USD", units: "Armenian dram per US dollar", last: 387.65 } },
  { iso: "AZE", name: "Azerbaijan", rate: { id: "CBARAZNUSD", source: "cbar", bank: "Central Bank of Azerbaijan", short: "AZN per USD", units: "Azerbaijani manat per US dollar", last: 1.7654 } },
];
export const EMERGING_OWNER_ONLY = EMERGING.flatMap((c) => (c.rate && c.rate.source !== "nbk" ? [{ country: c.name, id: c.rate.id, credit: `Sample: ${c.rate.bank}` }] : []));
// PLAN-0013 T6: country news (region "em"), made-up headlines of an outlet of each of SPEC-0018's groups — N1 (shareable),
// N2 and N3 (the owner's alone) — for two countries, with the stored result of the feeds run's rule. Kazakhstan has ten that
// pass, so its page leaves out the two oldest; one is 31 days old and one failed the topic rule. The other three have none.
const EMERGING_OUTLETS = { n1: ["eurasianet", "Eurasianet"], n2: ["kursiv", "Kursiv Media"], n3: ["timesca", "The Times of Central Asia"] } as const;
const emergingItem = (outlet: keyof typeof EMERGING_OUTLETS, country: string, title: string, days: number, topic_pass = true) => ({
  link: `https://example.test/em/${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`, title, publisher: EMERGING_OUTLETS[outlet][1], category: "News",
  source_id: EMERGING_OUTLETS[outlet][0], kind: "news", region: "em", image_url: null, countries: [country], topic_pass,
  published_at: new Date(Date.now() - days * 86_400_000 - 3_600_000).toISOString(),
});
/** The headlines that pass for a country, newest first: [title, its outlet's group]. */
export const EMERGING_NEWS: Record<"Kazakhstan" | "Uzbekistan", [string, keyof typeof EMERGING_OUTLETS][]> = {
  Kazakhstan: [
    ["Sample: Kazakh inflation slows in the shared outlet", "n1"], ["Sample: Almaty bank opens in the second outlet", "n2"], ["Sample: Tenge steadies in the personal outlet", "n3"],
    ...Array.from({ length: 7 }, (_, i): [string, "n2"] => [`Sample: Astana budget story number ${i + 1}`, "n2"]),
  ],
  Uzbekistan: [["Sample: Uzbek exports rise in the shared outlet", "n1"], ["Sample: Tashkent bonds sold in the second outlet", "n2"], ["Sample: Samarkand loan agreed in the personal outlet", "n3"]],
};
export const EMERGING_OUTLET_NAMES = { n1: EMERGING_OUTLETS.n1[1], n2: EMERGING_OUTLETS.n2[1], n3: EMERGING_OUTLETS.n3[1] };
/** Stored for Kazakhstan and never on its page: too old, or of no topic the rule passes. */
export const EMERGING_NOT_SHOWN = ["Sample: Kazakh tax story of last month", "Sample: Astana opera opens its season"];
const emergingNews = () => [
  ...EMERGING_NEWS.Kazakhstan.map(([title, outlet], i) => emergingItem(outlet, "kz", title, 8 + i)),
  ...EMERGING_NEWS.Uzbekistan.map(([title, outlet], i) => emergingItem(outlet, "uz", title, 8 + i)),
  emergingItem("n1", "kz", EMERGING_NOT_SHOWN[0], 31),
  emergingItem("n1", "kz", EMERGING_NOT_SHOWN[1], 7, false),
];
const emergingSources = () => [
  ...Object.entries(EMERGING_OUTLETS).map(([group, [id, name]]) => ({ id, name, shareable: group === "n1" })),
  { id: "imf", name: "International Monetary Fund", shareable: true }, { id: "wbdata", name: "The World Bank - Open Data", shareable: true },
  ...EMERGING.flatMap((c) => (c.rate ? [{ id: c.rate.source, name: c.rate.bank, shareable: c.rate.source === "nbk" }] : [])),
];
const emergingSeries = () =>
  EMERGING.flatMap(({ iso, name, rate }) => [
    GEO_ROW(`IMFCPIYOY${iso}`, "imf", `${name} CPI, YoY`, "Percent change from a year earlier", "%", "Monthly", "Sample: IMF prices"),
    GEO_ROW(`WBGDPGROWTH${iso}`, "wbdata", `${name} Real GDP growth`, "Percent change from a year earlier", "%", "Annual", "Sample: World Bank"),
    GEO_ROW(`WBUNEMP${iso}`, "wbdata", `${name} Unemployment, modelled ILO estimate`, "Percent", "%", "Annual", "Sample: World Bank"),
    GEO_ROW(`IMFWEOGDPF${iso}`, "imf", `${name} Real GDP growth, IMF forecast`, "Percent change from a year earlier", "%", "Annual", "Sample: IMF outlook"),
    GEO_ROW(`IMFWEOCPIF${iso}`, "imf", `${name} Inflation, IMF forecast`, "Percent change from a year earlier", "%", "Annual", "Sample: IMF outlook"),
    ...(rate ? [GEO_ROW(rate.id, rate.source, rate.short, rate.units, "", "Daily", `Sample: ${rate.bank}`)] : []),
  ]);
const emergingObservations = () => {
  const year = new Date().getUTCFullYear();
  const yearly = (from: number, to: number, value: (i: number) => number) =>
    Array.from({ length: to - from + 1 }, (_, i) => ({ date: `${from + i}-01-01`, value: Math.round(value(i) * 100) / 100 }));
  return EMERGING.flatMap(({ iso, rate }, c) => [
    ...obs(`IMFCPIYOY${iso}`, monthsFrom(monthsBack(100), 100, (i) => 7 + c + 3 * Math.sin(i / 11))),
    ...obs(`WBGDPGROWTH${iso}`, yearly(year - 11, year - 1, (i) => 4 + c / 2 + 2 * Math.cos(i))),
    ...obs(`WBUNEMP${iso}`, yearly(year - 11, year - 1, (i) => 5 + c - i / 10)),
    ...obs(`IMFWEOGDPF${iso}`, yearly(year, year + 5, (i) => 4.2 + c / 2 + i / 10)),
    ...obs(`IMFWEOCPIF${iso}`, yearly(year, year + 5, (i) => 8.4 + c / 2 - i / 10)),
    ...(rate ? obs(rate.id, Array.from({ length: 300 }, (_, i) => ({ date: daysAgo(300 - i), value: Math.round(rate.last * (1 - (299 - i) / 5000) * 10000) / 10000 }))) : []),
  ]);
};
function emergingRows(key: string, rows: Record<string, unknown>[]): Record<string, unknown>[] {
  if (key === "core.sources") return [...rows, ...emergingSources()];
  if (key === "core.series") return [...rows, ...emergingSeries()];
  if (key === "markets.observations_latest") return [...rows, ...emergingObservations()];
  if (key === "markets.feed_items") return [...rows, ...emergingNews()];
  return rows;
}

// SPEC-0018 step B2 / PLAN-0012 T5 (AC-1825): the five policy rates read from the central banks' own pages, switched on
// for a test's own length through POST /__fake/economy?emerging=1&policy=1 and off again by any call without it.
//   policy=1   five sources of their own (as the migration 20261225001000 registers them: none is shareable), five
//              series "Per decision" with the registry's stale rule 3, MADE-UP histories, and each source's newest
//              successful run: Kazakhstan's page was last read 1 day ago, Armenia's 4 days ago (so its rate is stale),
//              the others' 1 day ago. Kazakhstan's and Armenia's pages give no date (the figure reads "read …");
//              Uzbekistan's one row is two years old ("in force from …") and is still shown.
// Without the switch none of it is in the registry, the observations or the runs — every other check's data.
let economyPolicy = false;
export const POLICY_RATES = [
  { country: "Kazakhstan", id: "NBKPOLICYRATE", source: "nbkpolicy", credit: "Sample: National Bank of Kazakhstan, base rate page", readDaysAgo: 1, rows: [[800, 14.25], [400, 16.5], [60, 15.75]] },
  { country: "Uzbekistan", id: "CBUPOLICYRATE", source: "cbupolicy", credit: "Sample: Central Bank of Uzbekistan, policy rate page", readDaysAgo: 1, rows: [[730, 14]] },
  { country: "Kyrgyzstan", id: "NBKRPOLICYRATE", source: "nbkrpolicy", credit: "Sample: National Bank of the Kyrgyz Republic, policy rate page", readDaysAgo: 1, rows: [[500, 13], [90, 12]] },
  { country: "Armenia", id: "CBAPOLICYRATE", source: "cbapolicy", credit: "Sample: Central Bank of Armenia, policy rate page", readDaysAgo: 4, rows: [[900, 7.75], [200, 7.25]] },
  { country: "Azerbaijan", id: "CBARPOLICYRATE", source: "cbarpolicy", credit: "Sample: Central Bank of Azerbaijan, refinancing rate page", readDaysAgo: 1, rows: [[300, 7.25], [45, 6.5]] },
] as const;
/** The day `n` days ago, as the fake's policy rows and runs are dated. */
export const policyDay = (n: number) => daysAgo(n);
function policyRows(key: string, rows: Record<string, unknown>[]): Record<string, unknown>[] {
  if (key === "core.sources") return [...rows, ...POLICY_RATES.map((p) => ({ id: p.source, name: p.credit.replace("Sample: ", ""), shareable: false }))];
  if (key === "core.series") {
    return [...rows, ...POLICY_RATES.map((p) => ({ ...GEO_ROW(p.id, p.source, `${p.country} Policy rate`, "Percent", "%", "Per decision", p.credit), stale_after_business_days: 3 }))];
  }
  if (key === "markets.observations_latest") return [...rows, ...POLICY_RATES.flatMap((p) => obs(p.id, p.rows.map(([ago, value]) => ({ date: daysAgo(ago), value }))))];
  if (key === "core.last_success") return [...rows, ...POLICY_RATES.map((p) => ({ source_id: p.source, ended_at: `${daysAgo(p.readDaysAgo)}T03:10:00Z` }))];
  return rows;
}

// SPEC-0024 / PLAN-0015 T2: the Euro area, the United Kingdom and Japan, switched on for a test's own length through
// POST /__fake/economy?three=1 and off again by any call without it.
//   three=1   the 18 series of the migrations 20261226001500, 20261226001600 and 20261226001700 with MADE-UP numbers
//             (sample data, no source's figures), and their sources: 'fred-third-party' and 'ecbdata' are not
//             shareable, 'imf' is. The newest values are fixed, so the checks can name them:
//             USD per EUR 1.0876 · USD per GBP 1.2654 · JPY per USD 156.78 · unemployment 6.3 / 4.4 / 2.6 %.
// Without the switch none of the series is in the registry.
let economyThree = false;
const THREE_SOURCES = [
  { id: "fred-third-party", name: "FRED (third-party series)", shareable: false },
  { id: "ecbdata", name: "European Central Bank - Data Portal statistics", shareable: false },
  { id: "imf", name: "International Monetary Fund", shareable: true },
];
type ThreeRow = [id: string, source: string, short: string, units: string, symbol: string, frequency: string];
const THREE_SERIES: ThreeRow[] = [
  ["CP0000EZCCM086NEST", "fred-third-party", "Euro Area HICP, changing composition", "Index 2025=100", "", "Monthly"],
  ["00XEFDEZCCM086NEST", "fred-third-party", "Euro Area core HICP", "Index 2025=100", "", "Monthly"],
  ["ECBDFR", "fred-third-party", "ECB deposit facility rate", "Percent", "%", "Daily"],
  ["ECBUNEMPEA", "ecbdata", "Euro Area Unemployment Rate", "Percent", "%", "Monthly"],
  ["CLVMNACSCAB1GQEA", "fred-third-party", "Euro Area Real GDP", "Millions of Chained 2010 Euros", "", "Quarterly"],
  ["DEXUSEU", "fred-third-party", "USD per EUR", "U.S. Dollars to One Euro", "", "Daily"],
  ["IMFCPIYOYGBR", "imf", "UK CPI, YoY", "Percent change from a year earlier", "%", "Monthly"],
  ["IUDSOIA", "fred-third-party", "SONIA", "Percent", "%", "Daily"],
  ["LRHUTTTTGBM156S", "fred-third-party", "UK Unemployment Rate", "Percent", "%", "Monthly"],
  ["NGDPRSAXDCGBQ", "fred-third-party", "UK Real GDP", "Millions of Domestic Currency", "", "Quarterly"],
  ["DEXUSUK", "fred-third-party", "USD per GBP", "U.S. Dollars to One U.K. Pound Sterling", "", "Daily"],
  ["IRLTLT01GBM156N", "fred-third-party", "UK 10-Year Yield", "Percent", "%", "Monthly"],
  ["IMFCPIYOYJPN", "imf", "Japan CPI, YoY", "Percent change from a year earlier", "%", "Monthly"],
  ["IRSTCI01JPM156N", "fred-third-party", "Japan call money rate", "Percent", "%", "Monthly"],
  ["LRHUTTTTJPM156S", "fred-third-party", "Japan Unemployment Rate", "Percent", "%", "Monthly"],
  ["JPNRGDPEXP", "fred-third-party", "Japan Real GDP", "Billions of Chained 2015 Yen", "", "Quarterly"],
  ["DEXJPUS", "fred-third-party", "JPY per USD", "Japanese Yen to One U.S. Dollar", "", "Daily"],
  ["IRLTLT01JPM156N", "fred-third-party", "Japan 10-Year Yield", "Percent", "%", "Monthly"],
];
const threeCredit = (source: string) => `Sample: ${THREE_SOURCES.find((s) => s.id === source)!.name}`;
const threeSeries = () => THREE_SERIES.map(([id, source, short, units, symbol, frequency]) => GEO_ROW(id, source, short, units, symbol, frequency, threeCredit(source)));
/** The three pages' series a viewer may not read, with their credit lines: what a viewer's answer must hold nothing
 *  of (e2e/three-economies.spec.ts). */
export const THREE_OWNER_ONLY = {
  ids: THREE_SERIES.filter(([, source]) => source !== "imf").map(([id]) => id),
  credits: [...new Set(THREE_SERIES.filter(([, source]) => source !== "imf").map(([, source]) => threeCredit(source)))],
};
/** The newest value of each exchange rate and unemployment rate, as the pages show them. */
export const THREE_SHOWN = {
  "euro-area": { rate: "1.0876", jobs: "6.3%" },
  "united-kingdom": { rate: "1.2654", jobs: "4.4%" },
  japan: { rate: "156.78", jobs: "2.6%" },
} as const;
const threeObservations = () => {
  const N = 134; // months: 11 years and two more, so a 10-year chart of a change on a year is full
  const start = monthsBack(N);
  const monthly = (n: number, value: (i: number) => number) => monthsFrom(monthsBack(n), n, value);
  // (the newest day is yesterday, and its value is the one the checks name)
  const days = (n: number, value: (ago: number) => number) => Array.from({ length: n }, (_, i) => ({ date: daysAgo(n - i), value: Math.round(value(n - i - 1) * 10_000) / 10_000 }));
  const quarter = new Date();
  const quarters = (level: number, growth: number) =>
    Array.from({ length: 13 }, (_, i) => ({
      date: new Date(Date.UTC(quarter.getUTCFullYear(), Math.floor(quarter.getUTCMonth() / 3) * 3 - 3 * (13 - i), 1)).toISOString().slice(0, 10),
      value: Math.round(level * growth ** (i / 4)),
    }));
  const steps = (ago: number, top: number) => Math.round((top - 1 + Math.sin(ago / 520)) * 4) / 4;
  const last = (n: number, i: number, value: number, before: number) => (i === n - 1 ? value : before);
  return [
    ...obs("CP0000EZCCM086NEST", monthsFrom(start, N, (i) => 80 * 1.024 ** (i / 12) + Math.sin(i / 7))),
    ...obs("00XEFDEZCCM086NEST", monthsFrom(start, N, (i) => 82 * 1.021 ** (i / 12) + Math.sin(i / 9) / 2)),
    ...obs("ECBDFR", days(3700, (ago) => steps(ago, 2.5))),
    ...obs("ECBUNEMPEA", monthly(40, (i) => last(40, i, 6.3, 6.4 + Math.sin(i / 5) / 5))),
    ...obs("CLVMNACSCAB1GQEA", quarters(2_900_000, 1.013)),
    ...obs("DEXUSEU", days(430, (ago) => 1.0876 - ago / 9000 + Math.sin(ago / 23) / 150)),
    ...obs("IMFCPIYOYGBR", monthsFrom(start, N, (i) => 3.1 + 1.6 * Math.sin(i / 13))),
    ...obs("IUDSOIA", days(3700, (ago) => steps(ago, 4.2) + 0.03)),
    ...obs("LRHUTTTTGBM156S", monthly(40, (i) => last(40, i, 4.4, 4.2 + Math.sin(i / 6) / 5))),
    ...obs("NGDPRSAXDCGBQ", quarters(640_000, 1.011)),
    ...obs("DEXUSUK", days(430, (ago) => 1.2654 - ago / 8000 + Math.sin(ago / 19) / 120)),
    ...obs("IRLTLT01GBM156N", monthly(16, (i) => 4.3 + i / 40)),
    ...obs("IMFCPIYOYJPN", monthsFrom(start, N, (i) => 1.6 + 1.2 * Math.sin(i / 15))),
    ...obs("IRSTCI01JPM156N", monthsFrom(start, N, (i) => (i < 90 ? -0.05 : i < 115 ? 0.1 : 0.48))),
    ...obs("LRHUTTTTJPM156S", monthly(40, (i) => last(40, i, 2.6, 2.5 + Math.sin(i / 4) / 10))),
    ...obs("JPNRGDPEXP", quarters(555_000, 1.008)),
    ...obs("DEXJPUS", days(430, (ago) => 156.78 - ago / 60 + Math.sin(ago / 17))),
    ...obs("IRLTLT01JPM156N", monthly(16, (i) => 1.5 + i / 45)),
  ];
};
function threeRows(key: string, rows: Record<string, unknown>[]): Record<string, unknown>[] {
  // (the emerging switch stores 'imf' too: a source is one row)
  if (key === "core.sources") return [...rows, ...THREE_SOURCES.filter((s) => !rows.some((r) => r.id === s.id))];
  if (key === "core.series") return [...rows, ...threeSeries()];
  if (key === "markets.observations_latest") return [...rows, ...threeObservations()];
  return rows;
}

/** The rows of a table as the signed-in account may read them. */
function readableRows(key: string, rows: Record<string, unknown>[]): Record<string, unknown>[] {
  let out = economyLate ? lateRows(key, rows) : rows;
  if (economyEmerging) out = emergingRows(key, out);
  // (a viewer's observations are filtered below by a registry that does not hold these five: none reaches a viewer)
  if (economyPolicy) out = policyRows(key, out);
  if (economyThree) out = threeRows(key, out);
  if (economyStaleKey) out = staleKeyRows(economyStaleKey, key, out);
  if (economyUs) out = usRows(key, out);
  if (analysisPictures && key === "markets.country_analyses") out = PICTURE_ANALYSES;
  if (key === "markets.feed_items") out = [...(radarFresh ? freshRadar() : []), ...(leftOutNews ? leftOutItems() : []), ...(manyNews ? manyItems() : []), ...(newsPictures ? [...pictureItems(), ...out.map(pictured)] : out), ...(radarExtra ? EXTRA_RADAR : [])];
  if (key === "markets.digests") out = digestMode === "none" ? [] : digestMode === "today" ? [todaysDigest(), ...out] : out;
  out = todayRows(key, out);
  if (fakeRole === "owner") return out;
  if (fakeRole === "none") return [];
  if (key.startsWith("core.")) return out;
  const withEmerging = (table: string) => (economyEmerging ? emergingRows(table, TABLES[table]) : TABLES[table]);
  const also = (table: string) => (economyThree ? threeRows(table, withEmerging(table)) : withEmerging(table));
  const shareable = new Set(also("core.sources").filter((s) => s.shareable).map((s) => String(s.id)));
  if (key === "markets.feed_items") return out.filter((r) => shareable.has(String(r.source_id)));
  if (key === "markets.observations_latest") {
    const registry = [...(economyUs ? usRows("core.series", also("core.series")) : also("core.series")), ...ratesSeries()];
    const sourceOf = new Map(registry.map((s) => [String(s.id), String(s.source_id)]));
    return out.filter((r) => shareable.has(sourceOf.get(String(r.series_id)) ?? ""));
  }
  // ADR-0105 `price_basis_read_app`: the same readers as the adjusted close of the same series — a viewer reads a
  // shareable source's rows only (and never an owner-only ticker's; every row here is Yahoo's, which is not shareable)
  if (key === "markets.price_basis_latest") return out.filter((r) => shareable.has(String(r.source_id)));
  // the digests, the sentiment, the quotes and everything in the portfolio schema — lots and sales — are the owner's
  return [];
}

// SPEC-0013: News → AI — made-up items from the AI sources (sample text, not real posts)
const SAMPLE_AI = [
  ["Sample: OpenAI introduces a new reasoning model", "OpenAI", "openai"],
  ["Sample: Google DeepMind publishes protein research", "Google DeepMind", "deepmind"],
  ["Sample: Regulators weigh rules for AI chatbots", "MIT Technology Review", "mittr"],
  ["Sample: Banks test generative AI for compliance checks", "Ars Technica", "arstechnica"],
  ["Sample: Hyperscalers raise data centre spending again", "The Verge", "theverge"],
  ["Sample: A lab opens its model weights", "The Verge", "theverge"],
  ["Sample: How people use AI assistants at work", "MIT Technology Review", "mittr"],
  ["Sample: Ten new games to stream this week", "NVIDIA", "nvidia"], // fails the AI rule: on no tab (SPEC-0020 REQ-2011)
].map(([title, publisher, source_id], i) => ({
  link: `https://example.test/ai/${i + 1}`, title, publisher, category: "News", source_id, kind: "news", region: "ai",
  image_url: null, published_at: new Date(Date.UTC(2026, 10, 29, 11) - i * 61 * 60_000).toISOString(),
}));
const AI_SOURCES = [["openai", "OpenAI"], ["deepmind", "Google DeepMind"], ["mittr", "MIT Technology Review"],
  ["arstechnica", "Ars Technica"], ["theverge", "The Verge"], ["nvidia", "NVIDIA"]].map(([id, name]) => ({ id, name, shareable: false }));

// SPEC-0012's screenshots: the Georgia page and News → Georgia with made-up figures and headlines (sample data, never
// the real NBG, Geostat or Pension Fund numbers or real articles).
const GEO_ROW = (id: string, source_id: string, short_title: string, units: string, unit_symbol: string, frequency: string, credit: string) => ({
  id, source_id, title: `${short_title} (sample data)`, short_title, units, unit_symbol, frequency,
  stale_after_business_days: 9999, credit_line: credit, definition: "Sample data for the browser checks", transformation: "none",
  source_url: "https://example.test/",
});
const GEORGIA_ROWS = [
  GEO_ROW("NBGPOLICYRATE", "nbg", "Georgia Policy Rate", "Percent", "%", "Per decision", "Sample: National Bank of Georgia"),
  GEO_ROW("NBGGELUSD", "nbg", "GEL per USD", "Georgian lari per US dollar", "", "Daily", "Sample: National Bank of Georgia"),
  GEO_ROW("NBGGELEUR", "nbg", "GEL per EUR", "Georgian lari per euro", "", "Daily", "Sample: National Bank of Georgia"),
  GEO_ROW("GEOSTATCPIYOY", "geostat", "Georgia CPI, YoY", "Percent change from a year earlier", "%", "Monthly", "Sample: Geostat"),
  GEO_ROW("GEOSTATUNEMP", "geostat", "Georgia Unemployment", "Percent", "%", "Annual", "Sample: Geostat"),
  GEO_ROW("GEOSTATGDPYOY", "geostat", "Georgia Real GDP, YoY", "Percent change from a year earlier", "%", "Quarterly", "Sample: Geostat"),
  GEO_ROW("PFGNAV", "pfg", "Pension Fund Net Assets", "Georgian lari", "", "Daily", "Sample: Pension Fund of Georgia"),
  GEO_ROW("PFGUNITCONS", "pfg", "Conservative portfolio", "Georgian lari per unit", "", "Daily", "Sample: Pension Fund of Georgia"),
  GEO_ROW("PFGUNITBAL", "pfg", "Balanced portfolio", "Georgian lari per unit", "", "Daily", "Sample: Pension Fund of Georgia"),
  GEO_ROW("PFGUNITDYN", "pfg", "Dynamic portfolio", "Georgian lari per unit", "", "Daily", "Sample: Pension Fund of Georgia"),
  GEO_ROW("PFGPARTICIPANTS", "pfg", "Pension participants", "Persons", "", "Monthly", "Sample: Pension Fund of Georgia"),
];
const obs = (series_id: string, points: { date: string; value: number }[]) =>
  points.map((p) => ({ series_id, observation_date: p.date, value: p.value, as_of: "2026-11-29T03:00:00Z" }));
const monthsFrom = (start: string, n: number, value: (i: number) => number) =>
  Array.from({ length: n }, (_, i) => {
    const [y, m] = start.split("-").map(Number);
    const d = new Date(Date.UTC(y, m - 1 + i, 1));
    return { date: d.toISOString().slice(0, 10), value: Math.round(value(i) * 100) / 100 };
  });
const unitWalk = (from: string, drift: number, seed: number) =>
  demoCloses(10, drift, seed).filter((p) => p.date >= from).map((p, i, a) => ({ date: p.date, value: Math.round((10 * p.value) / a[0].value * 10000) / 10000 }));
const GEORGIA_OBSERVATIONS = [
  ...obs("NBGPOLICYRATE", [["2016-01-27", 8], ["2019-09-04", 7.5], ["2021-03-17", 9.5], ["2023-05-10", 10.5], ["2024-05-01", 8], ["2026-10-21", 8]].map(([date, value]) => ({ date: String(date), value: Number(value) }))),
  // no NBGGELEUR observations: e2e/watchlist-add.spec.ts adds a euro stock and expects the add flow to ask NBG for the
  // rate of the day; the GEL per EUR tile shows its empty state here instead
  ...obs("GEOSTATCPIYOY", monthsFrom(monthsBack(130), 130, (i) => 3 + 4 * Math.sin(i / 14))),
  ...obs("GEOSTATUNEMP", [2021, 2022, 2023, 2024, 2025].map((y, i) => ({ date: `${y}-01-01`, value: [20.6, 17.3, 16.4, 13.9, 13.9][i] }))),
  ...obs("GEOSTATGDPYOY", monthsFrom("2023-01-01", 12, (i) => 6 + 3 * Math.sin(i)).filter((_, i) => i % 3 === 0)
    .concat(monthsFrom("2024-01-01", 36, (i) => 7 + 2 * Math.cos(i / 2)).filter((_, i) => i % 3 === 0))),
  ...obs("PFGNAV", demoCloses(3e9, 0.18, 31).filter((p) => p.date >= "2019-01-07")),
  ...obs("PFGUNITCONS", unitWalk("2019-01-07", 0.1, 32)),
  ...obs("PFGUNITBAL", unitWalk("2023-08-07", 0.12, 33)),
  ...obs("PFGUNITDYN", unitWalk("2023-08-07", 0.13, 34)),
  ...obs("PFGPARTICIPANTS", monthsFrom(monthsBack(26), 26, (i) => 1_560_000 + i * 9_000)),
];
function monthsBack(n: number): string {
  const d = new Date();
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - n, 1)).toISOString().slice(0, 10);
}
const SAMPLE_GEORGIA = [
  ["Sample: Parliament adopts the budget for next year", "JAMnews", "jamnews"],
  ["Sample: National Bank keeps the policy rate unchanged", "OC Media", "ocmedia"],
  ["Sample: საპარლამენტო ოპოზიცია ახალ კანონს აპროტესტებს", "Netgazeti", "netgazeti"],
  ["Sample: Local bank reports record deposits", "JAMnews", "jamnews"],
  ["Sample: Airline company opens a new route to Kutaisi", "Forbes Georgia", "forbesge"],
  ["Sample: ინფლაცია ნოემბერში შემცირდა", "Netgazeti", "netgazeti"],
  // of none of Georgia's four topics: stored, but the Georgia pages leave it out (owner, 2026-12-20)
  ["Sample: Snowfall closes a mountain road", "OC Media", "ocmedia"],
  // SPEC-0016 REQ-1651: an item from Google News carries its own publisher (the oldest, so the newest five stay)
  ["Sample: Tbilisi hosts a regional investment forum", "Sample Agency", "googlenews"],
].map(([title, publisher, source_id], i) => ({
  link: `https://example.test/georgia/${i + 1}`, title, publisher, category: "News", source_id, kind: "news", region: "georgia",
  // nine days old on whatever day the checks run: inside the 30 days a country's page looks back (SPEC-0018 REQ-1809),
  // and old enough to be dated by its day and not as "2h ago"
  image_url: null, published_at: new Date(Date.now() - 9 * 86_400_000 - i * 83 * 60_000).toISOString(),
}));
const GEORGIA_SOURCES = [
  { id: "nbg", name: "National Bank of Georgia", shareable: false }, { id: "geostat", name: "Geostat", shareable: true },
  { id: "pfg", name: "Pension Fund of Georgia", shareable: true },
  ...[["1tv", "1TV"], ["ocmedia", "OC Media"], ["jamnews", "JAMnews"], ["netgazeti", "Netgazeti"], ["forbesge", "Forbes Georgia"],
    ["googlenews", "Google News"]]
    .map(([id, name]) => ({ id, name, shareable: false })),
];
/** D-102: the Georgia page's series whose source is not shareable, with their credit lines — what a viewer's answer
 *  must hold nothing of (e2e/economy-numbers.spec.ts). Read from the sample rows above, so a source that stops being
 *  shareable is covered without a change to the check. */
const HIDDEN_SOURCES = new Set(GEORGIA_SOURCES.filter((s) => !s.shareable).map((s) => s.id));
// the pound's rate (the exchange-rate card, 2026-12-26) is a row of its own, outside the recorded twelve: it is hidden
// from a viewer like the dollar's and the euro's, so the raw-answer check covers it too
const POUND_ROW = GEO_ROW("NBGGELGBP", "nbg", "GEL per GBP", "Georgian lari per GBP", "", "Daily", "Sample: National Bank of Georgia");
const HIDDEN_ROWS = [...GEORGIA_ROWS, POUND_ROW].filter((r) => HIDDEN_SOURCES.has(r.source_id));
export const NOT_SHAREABLE_GEORGIA = {
  ids: HIDDEN_ROWS.map((r) => r.id),
  credits: [...new Set(HIDDEN_ROWS.map((r) => r.credit_line))],
};

// what ties each demo logo to its company (lib/logos.ts): the real websites and fund issuers Yahoo gives
const DEMO_PROFILE: Record<string, { website?: string; fund_family?: string }> = {
  MSFT: { website: "https://www.microsoft.com" }, JNJ: { website: "https://www.jnj.com" }, "BGEO.L": { website: "https://lionfinancegroup.uk" },
  VOO: { fund_family: "Vanguard" }, AGG: { fund_family: "iShares" }, IEUR: { fund_family: "iShares" }, EWJ: { fund_family: "iShares" }, HYG: { fund_family: "iShares" },
};

const quotesOf = () =>
  DEMO_TICKERS.map(([ticker, name, , , cap]) => {
    const year1 = DEMO_OBSERVATIONS.filter((o) => o.series_id === ticker).slice(-252).map((o) => o.value);
    const [quote_type, category] = QUOTE_TYPES[ticker] ?? [null, null];
    return {
      series_id: ticker, as_of: "2026-11-29T03:00:00Z", name, market_cap: cap, low_52w: Math.min(...year1), high_52w: Math.max(...year1),
      quote_type, category, country: ccyOf(ticker)[2], exchange: ccyOf(ticker)[1], ...(DEMO_PROFILE[ticker] ?? {}),
    };
  });

// SPEC-0018 step D (PLAN-0014 T7): made-up texts of "What is happening" in the shape the job stores
// (ingest/analysis_guard.py `store`; ADR-0114 decision 1) — sample words and numbers, never a real analysis. Kazakhstan
// has two, the newer first (the samples stand in the order the site asks for); every other country has none, which is
// the owner's "no text yet" state. The newer text holds markup and a script as plain characters, one headline with a
// whole https address and three whose addresses must never become links.
export const ANALYSIS_MARK = "SAMPLEANALYSISKZ";
export const ANALYSIS_OLD_MARK = "SAMPLEOLDANALYSISKZ";
export const ANALYSIS_HEADLINE = { title: "Sample headline: a lender opens a branch", href: "https://example.test/analysis/branch", outlet: "Sample Wire" };
export const ANALYSIS_BAD_LINKS = ["http://example.test/analysis/plain", "javascript:alert(1)", ["https://sampleuser", "sampleword"].join(":") + "@example.test/analysis/named"]; // the third holds made-up user-info, joined here so that a secret scanner does not hide it
const SAMPLE_ANALYSES = [
  {
    id: 2, country: "kz", created_at: "2026-12-26T10:05:00Z", model: "sample",
    body: {
      sentences: [
        { text: `${ANALYSIS_MARK}: this is sample text, not an analysis.`, kind: "meaning", item_ids: [], figure_ids: [] },
        { text: "Markup stays text: <b>bold</b> <script>window.__analysis = 1</script> <a href=\"https://example.test/x\">x</a>.", kind: "meaning", item_ids: [], figure_ids: [] },
        { text: "A sample lender opened a branch.", kind: "event", item_ids: ["n1", "n2", "n3", "n4"], figure_ids: [] },
        { text: "No headline of the stored country news was used for this text.", kind: "note", item_ids: [], figure_ids: [] },
      ],
      items: [
        { id: "n1", link: ANALYSIS_HEADLINE.href, title: ANALYSIS_HEADLINE.title, outlet: ANALYSIS_HEADLINE.outlet, source: "samplewire", published_at: "2026-12-20T08:00:00Z" },
        ...ANALYSIS_BAD_LINKS.map((link, i) => ({ id: `n${i + 2}`, link, title: `Sample headline with a bad address ${i + 1}`, outlet: "Bad Wire", source: "badwire", published_at: "2026-12-19T08:00:00Z" })),
      ],
    },
    figures: [],
    sources: ["imf", "worldbank", "samplewire"],
  },
  {
    id: 1, country: "kz", created_at: "2026-12-20T09:00:00Z", model: "sample",
    body: { sentences: [{ text: `${ANALYSIS_OLD_MARK}: an older sample text.`, kind: "meaning", item_ids: [], figure_ids: [] }], items: [] },
    figures: [],
    sources: ["imf"],
  },
];
// For the pictures of the block (e2e/design-leftovers-shots.spec.ts; PLAN-0014 T8), switched on through
// POST /__fake/economy?analysis=pictures and off again by any call without it: made-up texts of the length the job
// writes, so that a picture shows the block as the owner will read it. Kazakhstan: a text whose figures have not
// changed. Uzbekistan: a text that names a figure of an old period, so the page says the figures have changed. Every
// other country: none. No check reads these rows.
let analysisPictures = false;
const pictureAnalysis = (id: number, country: string, name: string, figures: Record<string, unknown>[]) => ({
  id, country, created_at: "2026-12-26T10:05:00Z", model: "sample",
  body: {
    sentences: [
      { text: `Sample text, not an analysis: in this made-up example ${name}'s inflation eased for a third month while growth held near its average of the last ten years.`, kind: "meaning", item_ids: [], figure_ids: [] },
      { text: "The central bank's exchange rate moved little over the month, and the forecast for next year is slightly lower than this year's.", kind: "meaning", item_ids: [], figure_ids: [] },
      { text: "Unemployment was unchanged from the year before.", kind: "meaning", item_ids: [], figure_ids: [] },
      { text: "A sample lender opened a branch, and a sample ministry published its budget for next year.", kind: "event", item_ids: ["p1", "p2"], figure_ids: [] },
      { text: "Taken together, the made-up figures describe an economy that is slowing gently, with prices rising less quickly than a year ago; none of these words is a real finding.", kind: "meaning", item_ids: [], figure_ids: [] },
    ],
    items: [
      { id: "p1", link: `https://example.test/analysis/${country}/branch`, title: "Sample headline: a lender opens a branch in the capital", outlet: "Sample Wire", source: "samplewire", published_at: "2026-12-20T08:00:00Z" },
      { id: "p2", link: `https://example.test/analysis/${country}/budget`, title: "Sample headline: the ministry publishes next year's budget", outlet: "Sample Daily", source: "sampledaily", published_at: "2026-12-19T08:00:00Z" },
    ],
  },
  figures,
  sources: ["imf", "worldbank", "samplewire", "sampledaily"],
});
const PICTURE_ANALYSES = [
  pictureAnalysis(11, "kz", "Kazakhstan", []),
  pictureAnalysis(12, "uz", "Uzbekistan", [{ series: "WBGDPGROWTHUZB", period: "2016-01-01", value: 1 }]),
];

export const TABLES: Record<string, Record<string, unknown>[]> = {
  "core.series": [
    {
      id: DGS10.id, source_id: "fred", title: DGS10.title, short_title: DGS10.shortTitle, definition: DGS10.description,
      units: DGS10.units, unit_symbol: DGS10.unitSymbol, frequency: DGS10.frequency, transformation: "none",
      stale_after_business_days: 2, credit_line: DGS10.creditLine, source_url: DGS10.sourceUrl,
    },
    // the logo profile lives on the registry row (2026-12-15 migration); JNJ's only on its quote, as for a row the
    // daily job has not filled yet (lib/logos.ts logoProfileOf falls back to it)
    ...DEMO_TICKERS.map(([id, title]) => ({
      id, source_id: "yahoo", title, currency: ccyOf(id)[0], exchange: ccyOf(id)[1],
      instrument_type: QUOTE_TYPES[id]?.[0] ?? "EQUITY",
      website: id === "JNJ" ? null : (DEMO_PROFILE[id]?.website ?? null), fund_family: DEMO_PROFILE[id]?.fund_family ?? null,
    })),
    // SPEC-0015: the Sell demo portfolio's four made-up US-dollar tickers
    ...Object.entries(SELL_SERIES).map(([id, s]) => ({
      id, source_id: "yahoo", title: s.name, currency: "USD", exchange: "NYSEArca", instrument_type: "EQUITY", website: null, fund_family: null,
    })),
    POUND_ROW,
    ...GEORGIA_ROWS, // SPEC-0012 (NBGGELUSD among them)
    ...DEMO_ETFS.map(([id]) => ({
      id, source_id: "yahoo", title: `${id} (sample data)`, short_title: id, units: "US dollars", unit_symbol: "",
      frequency: "Daily, Close", stale_after_business_days: 9999, credit_line: "Sample prices for the browser checks",
      fund_family: ({ SPY: "State Street Investment Management", QQQ: "Invesco", GLD: "State Street Investment Management" } as Record<string, string>)[id] ?? null,
    })),
  ],
  "core.sources": [
    { id: "fred", shareable: true },
    { id: "finnhub", name: "Finnhub", shareable: false },
    ...GEORGIA_SOURCES,
    ...[["bis", "Bank for International Settlements"], ["fsb", "Financial Stability Board"], ["ecb", "European Central Bank"],
      ["eba", "European Banking Authority"], ["fed", "Federal Reserve Board"], ["boe", "Bank of England"],
      ["srb", "Single Resolution Board"], ["fdic", "Federal Deposit Insurance Corporation"], ["worldbank", "World Bank"],
      ["adb", "Asian Development Bank"], ["eib", "European Investment Bank"], ["aiib", "Asian Infrastructure Investment Bank"]]
      .map(([id, name]) => ({ id, name, shareable: false })),
    ...AI_SOURCES,
    ...INVESTING_SOURCES,
  ],
  "core.run_status": RUN_STATUS,
  // SPEC-0013 "Updated … Tbilisi": the newest successful run per source (sample times)
  "core.last_success": [
    { source_id: "finnhub", ended_at: "2026-11-29T12:07:00Z" }, { source_id: "bis", ended_at: "2026-11-29T12:06:00Z" },
    { source_id: "srb", ended_at: "2026-11-29T10:06:00Z" }, { source_id: "openai", ended_at: "2026-11-29T12:05:00Z" },
    { source_id: "1tv", ended_at: "2026-11-29T12:05:00Z" }, { source_id: "yahoo", ended_at: "2026-11-28T22:34:00Z" },
    { source_id: "fred", ended_at: "2026-11-28T22:33:00Z" }, { source_id: "altcredit", ended_at: "2026-11-29T12:41:00Z" },
  ],
  "markets.observations_latest": [...OBSERVATIONS, ...DEMO_OBSERVATIONS, ...ETF_OBSERVATIONS, ...DGS3MO_OBSERVATIONS, ...CPI_OBSERVATIONS, ...FX_OBSERVATIONS, ...GEORGIA_OBSERVATIONS, ...SELL_OBSERVATIONS],
  "markets.price_basis_latest": PRICE_BASIS,
  "markets.feed_items": [...SAMPLE_HEADLINES, ...MORE_GLOBAL, ...SAMPLE_RADAR, ...SAMPLE_GEORGIA, ...SAMPLE_AI, ...SAMPLE_INVESTING],
  "markets.digests": SAMPLE_DIGESTS,
  "markets.news_sentiment": SAMPLE_SENTIMENT,
  // SPEC-0019 / ADR-0108: stored issues — none until a check stores one (POST /__fake/issues below); the owner's
  // alone, as row-level security answers (readableRows: nothing for a viewer or an account without a role)
  "markets.issues": [],
  "markets.issue_requests": [],
  "markets.issue_sources": [],
  // SPEC-0025 / ADR-0116 (PLAN-0016 T6): Research's requests and reports, as T3's migration makes them; the owner's alone
  "markets.research_requests": [],
  "markets.research_reports": [],
  // SPEC-0018 step D / ADR-0114 (PLAN-0014 T7): the stored texts of "What is happening" — the owner's alone, as
  // row-level security answers (readableRows: nothing for a viewer or an account without a role)
  "markets.country_analyses": SAMPLE_ANALYSES,
  // SPEC-0026 / ADR-0119 (PLAN-0017 T5): three invented companies, as the job stores them; the owner's alone, as row-level
  // security answers (readableRows: nothing for a viewer or an account without a role)
  ...Object.fromEntries(Object.entries(companiesTables()).map(([table, rows]) => [`companies.${table}`, rows])),
  "companies.peers_current": [],
  "companies.peer_proposals_current": [],
  "companies.peer_choices_current": [],
  "companies.peer_choices": [],
  "companies.listings_current": [],
  "companies.quarters_current": [],
  "companies.traits_current": [],
  "companies.foreign_reports_current": [],
  "companies.list_measures": listMeasures(companiesTables().measures_current),
  "markets.quotes_latest": quotesOf(),
  // SPEC-0006: General holds the seven demo tickers, a second sample list holds two of them
  "portfolio.watchlists": [
    { id: DEMO_GENERAL, name: "General", is_default: true },
    { id: DEMO_SECOND, name: "Big tech (sample)", is_default: false },
  ],
  "portfolio.watchlist": [
    ...["VOO", "MSFT", "JNJ", "IEUR", "EWJ", "AGG", "HYG", "BGEO.L"].map((symbol, i) => ({ watchlist_id: DEMO_GENERAL, symbol, added_at: `2026-11-0${i + 1}T00:00:00Z` })),
    ...["MSFT", "VOO"].map((symbol, i) => ({ watchlist_id: DEMO_SECOND, symbol, added_at: `2026-12-0${i + 1}T00:00:00Z` })),
  ],
  // the demo portfolio first (the pages open the first one), then SPEC-0015's Sell cases
  // `show_on_today` (PLAN-0003 T4): false for every portfolio, as the migration leaves it — the owner flags one
  "portfolio.portfolios": [
    { id: DEMO_PORTFOLIO, name: "Demo portfolio (sample data)", show_on_today: false },
    { id: SELL_PORTFOLIO, name: SELL_PORTFOLIO_NAME, show_on_today: false },
    { id: ONE_LOT_PORTFOLIO, name: ONE_LOT_PORTFOLIO_NAME, show_on_today: false },
  ],
  "portfolio.lots": [...DEMO_LOTS, ...SELL_LOTS, ONE_LOT],
  "portfolio.sales": SELL_SALES,
  // SPEC-0007: no class overrides; sample targets that add up to 100 %
  "portfolio.asset_classes": [],
  // PLAN-0011 T8 (SPEC-0020 REQ-2004): the saved weekly returns — empty, as the migration leaves the table
  "portfolio.weekly_returns": [],
  "portfolio.targets": [
    ["us_equity", 55], ["us_ig_bonds", 20], ["europe_equity", 15], ["em_equity", 5], ["cash", 5],
  ].map(([asset_class, target_pct]) => ({ portfolio_id: DEMO_PORTFOLIO, asset_class, target_pct })),
  // D-065: sample IPS limits for the demo portfolio
  "portfolio.ips": [{ portfolio_id: DEMO_PORTFOLIO, max_volatility_pct: 15, max_drawdown_pct: 25 }],
  "portfolio.ips_ranges": [
    ["us_equity", 40, 60], ["us_ig_bonds", 15, 30], ["europe_equity", 5, 20],
  ].map(([asset_class, min_pct, max_pct]) => ({ portfolio_id: DEMO_PORTFOLIO, asset_class, min_pct, max_pct })),
};

// The Watchlist add flow's outside answers (search, quote, today's NBG rate), made up, so adding a ticker runs with no
// network: the site reads them when E2E_YAHOO_BASE_URL / E2E_NBG_BASE_URL point here (playwright.config.ts).
// [symbol, name, exchange, quote currency, Yahoo type, price in the quote currency]
const FAKE_MARKET: [string, string, string, string, string, number][] = [
  ["AAPL", "Apple Inc. (sample)", "NMS", "USD", "EQUITY", 231.5],
  ["SAP.DE", "SAP SE (sample)", "GER", "EUR", "EQUITY", 241.2],
  ["BARC.L", "Barclays PLC (sample)", "LSE", "GBp", "EQUITY", 312.4],
  ["VWRA.L", "Vanguard FTSE All-World UCITS ETF USD Accumulation (sample)", "LSE", "USD", "ETF", 177.72],
  ["VWRA.SW", "Vanguard FTSE All-World UCITS ETF (sample)", "EBS", "USD", "ETF", 177.1],
  ["BTC-USD", "Bitcoin USD (sample)", "CCC", "USD", "CRYPTOCURRENCY", 91000],
];
const TYPE_DISP: Record<string, string> = { EQUITY: "Equity", ETF: "ETF", CRYPTOCURRENCY: "Cryptocurrency" };
const EXCH_DISP: Record<string, string> = { NMS: "NASDAQ", GER: "XETRA", LSE: "London", EBS: "Swiss", CCC: "CCC" };

function fakeChart(symbol: string, range: string): unknown {
  const m = FAKE_MARKET.find((x) => x[0] === symbol);
  if (!m) return { chart: { result: null, error: { code: "Not Found", description: "No data found, symbol may be delisted" } } };
  const days = range === "1y" ? 252 : 5;
  const closes = demoCloses(m[5], 0.05, symbol.length + 30).slice(-days);
  const scale = m[5] / closes[closes.length - 1].value;
  const values = closes.map((p) => Math.round(p.value * scale * 100) / 100);
  return {
    chart: {
      result: [{
        meta: {
          currency: m[3], symbol, exchangeName: m[2], instrumentType: m[4], regularMarketPrice: m[5], longName: m[1], shortName: m[1].toUpperCase(),
          fiftyTwoWeekHigh: Math.max(...values) * 1.02, fiftyTwoWeekLow: Math.min(...values) * 0.98,
        },
        timestamp: closes.map((p) => Date.parse(`${p.date}T16:00:00Z`) / 1000),
        indicators: { quote: [{ close: values }] },
      }],
      error: null,
    },
  };
}

function fakeSearch(q: string): unknown {
  const want = q.trim().toUpperCase();
  const quotes = FAKE_MARKET.filter(([s, name]) => s.startsWith(want) || name.toUpperCase().includes(want)).map(([symbol, longname, exchange, , quoteType]) => ({
    exchange, shortname: longname.toUpperCase(), quoteType, symbol, index: "quotes", score: 1000, typeDisp: TYPE_DISP[quoteType] ?? quoteType,
    longname, exchDisp: EXCH_DISP[exchange] ?? exchange, isYahooFinance: true,
  }));
  return { explains: [], count: quotes.length, quotes, news: [] };
}

// Yahoo's profile modules for the made-up listings (the real answers of 2026-12-12 for VWRA.L, SAP.DE, AAPL)
const FAKE_PROFILE: Record<string, { website?: string; family?: string }> = {
  "VWRA.L": { family: "Vanguard Group (Ireland) Limited" },
  "SAP.DE": { website: "https://www.sap.com" },
  AAPL: { website: "https://www.apple.com" },
};

// SPEC-0011's company pages for the screenshots: Yahoo's real answers of 2026-12-12 for public tickers (MSFT, BGEO.L,
// ASML.AS, VWRA.L, ^FTSE — web/tests/fixtures/yahoo), so the page shows real figures with no network. The 1-day and
// 5-day charts are the real answers too; the 5-year daily and all-history monthly lines are made up around the real
// price (a deterministic random walk), because the real ones are too large to keep.
const YAHOO_FIXTURES = path.resolve(__dirname, "../tests/fixtures/yahoo");
// D-065: the demo holdings' made-up quoteSummary profiles (Exposures, Costs & income) — sample values, not Yahoo's
const fund = (er: number, y: number) => ({ fundProfile: { feesExpensesInvestment: { annualReportExpenseRatio: { raw: er, fmt: `${er * 100}%` } } }, summaryDetail: { yield: { raw: y, fmt: `${y * 100}%` } } });
const stock = (sector: string, country: string, y: number) => ({ assetProfile: { sector, country }, summaryDetail: { dividendRate: { raw: 1 }, dividendYield: { raw: y, fmt: `${y * 100}%` } } });
const DEMO_SUMMARY: Record<string, unknown> = {
  VOO: fund(0.0003, 0.0125), AGG: fund(0.0003, 0.038), IEUR: fund(0.0009, 0.029), EWJ: fund(0.005, 0.021),
  MSFT: stock("Technology", "United States", 0.0089), "BGEO.L": stock("Financial Services", "United Kingdom", 0.0306),
};

/** A one-file zip (stored, no compression) of a made-up French factor table: a deterministic wave per factor, 1990 on. */
function fakeFrenchZip(five: boolean): Buffer {
  const names = five ? ["Mkt-RF", "SMB", "HML", "RMW", "CMA", "RF"] : ["Mkt-RF", "SMB", "HML", "RF"];
  const now = new Date();
  const lines = ["This file is sample data for the browser checks.", "", `,${names.join(",")}`];
  for (let y = 1990, m = 1, i = 0; y * 100 + m <= now.getUTCFullYear() * 100 + now.getUTCMonth() - 1; m = m === 12 ? 1 : m + 1, y += m === 1 ? 1 : 0, i++) {
    const v = names.map((n, k) => (n === "RF" ? 0.3 : Math.round(300 * Math.sin(i * (0.7 + k * 0.37)) ) / 100).toFixed(2));
    lines.push(`${y}${String(m).padStart(2, "0")},${v.join(",")}`);
  }
  const data = Buffer.from(`${lines.join("\r\n")}\r\n\r\n Annual Factors: January-December \r\n`, "latin1");
  const name = Buffer.from(five ? "F-F_Research_Data_5_Factors_2x3.csv" : "F-F_Research_Data_Factors.csv");
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt32LE(data.length, 18);
  local.writeUInt32LE(data.length, 22);
  local.writeUInt16LE(name.length, 26);
  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt32LE(data.length, 20);
  central.writeUInt32LE(data.length, 24);
  central.writeUInt16LE(name.length, 28);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(1, 8);
  end.writeUInt16LE(1, 10);
  end.writeUInt32LE(central.length + name.length, 12);
  end.writeUInt32LE(local.length + name.length + data.length, 16);
  return Buffer.concat([local, name, data, central, name, end]);
}

const COMPANY_FILES: Record<string, string> = { MSFT: "MSFT", "BGEO.L": "BGEO.L", "ASML.AS": "ASML.AS", "VWRA.L": "VWRA.L", "^FTSE": "FTSE" };
const NEWS_BY_NAME: Record<string, string> = { "Lion Finance Group PLC": "BGEO.L", "ASML Holding N.V.": "ASML.AS" };
function fixture(name: string): unknown | null {
  try {
    return JSON.parse(readFileSync(path.join(YAHOO_FIXTURES, name), "utf-8"));
  } catch {
    return null;
  }
}

function companyChart(symbol: string, params: URLSearchParams): unknown | null {
  const file = COMPANY_FILES[symbol];
  // only the company page's calls (they ask includePrePost=false); the add flow keeps its own made-up answers
  if (!file || params.get("includePrePost") !== "false") return null;
  const range = params.get("range");
  if (range === "1d" || range === "5d") return fixture(`chart-${file}-${range}.json`) ?? fixture(`chart-MSFT-${range}.json`);
  const day = fixture(`chart-${file}-1d.json`) as { chart: { result: { meta: Record<string, unknown> }[] } } | null;
  const meta = day?.chart.result[0].meta ?? { currency: "USD", regularMarketPrice: 100 };
  const price = Number(meta.regularMarketPrice);
  const monthly = range === "max";
  const walk = demoCloses(100, 0.08, symbol.length + 11).filter((_, i, a) => !monthly || i === a.length - 1 || a[i + 1].date.slice(0, 7) !== a[i].date.slice(0, 7));
  const scale = price / walk[walk.length - 1].value;
  return {
    chart: {
      result: [{
        meta,
        timestamp: walk.map((p) => Date.parse(`${p.date}T16:00:00Z`) / 1000),
        indicators: { quote: [{ close: walk.map((p) => Math.round(p.value * scale * 100) / 100) }] },
      }],
      error: null,
    },
  };
}

const FAKE_NBG: Record<string, [number, number]> = { USD: [2.7, 1], EUR: [3.15, 1], GBP: [3.6, 1] };

// the tables the add flow writes, as they start; POST /__fake/reset puts them back between tests
const PRISTINE = { series: [...TABLES["core.series"]], watchlist: [...TABLES["portfolio.watchlist"]], sales: [...TABLES["portfolio.sales"]] };
/** PLAN-0003 T24: `portfolio.set_today_portfolio(p_portfolio)` as the database runs it — the flag leaves every other
 *  portfolio and lands on this one; null only clears it. false: not one of the account's portfolios (nothing changes). */
function flagForToday(id: string | null): boolean {
  const rows = TABLES["portfolio.portfolios"];
  if (id !== null && !rows.some((p) => p.id === id)) return false;
  TABLES["portfolio.portfolios"] = rows.map((p) => ({ ...p, show_on_today: p.id === id }));
  return true;
}
/** PLAN-0017 T7: the rows of Companies as they start, or with invented companies beside ZZTOOL; no peer is chosen. */
function putCompanies(tables: ReturnType<typeof companiesTables>) {
  for (const [table, rows] of Object.entries(tables)) TABLES[`companies.${table}`] = rows;
  TABLES["companies.peers_current"] = [];
  TABLES["companies.quarters_current"] = tables.quarters_current ?? [];
  for (const none of ["peers_current", "peer_proposals_current", "peer_choices_current", "peer_choices", "traits_current", "foreign_reports_current"]) TABLES[`companies.${none}`] = [];
  companyRecords = {};
  TABLES["companies.list_measures"] = listMeasures(tables.measures_current);
  companyListings = [];
  companyHidden = null;
  TABLES["companies.listings_current"] = [];
}
/** A company taken out of the site until a check says that it has been read for a comparison. */
let companyHidden: Record<string, unknown> | null = null;
/** The stored list of the search ([ticker, name, exchange, cik]); empty, as before the job's first run, until a check puts one here. */
let companyListings: [string, string, string | null, string][] = [];
/** What the SEC's record says of a listing, by its number (companies.listing_records), for search_companies. */
let companyRecords: Record<string, Record<string, unknown>> = {};
function resetTables() {
  flagForToday(null);
  TABLES["core.series"] = [...PRISTINE.series];
  TABLES["portfolio.watchlist"] = [...PRISTINE.watchlist];
  TABLES["portfolio.sales"] = [...PRISTINE.sales];
  TABLES["portfolio.weekly_returns"] = [];
  putCompanies(companiesTables());
  TABLES["markets.observations_latest"] = TABLES["markets.observations_latest"].filter((row) => !String(row.series_id).startsWith("ZZ"));
  TABLES["markets.price_basis_latest"] = TABLES["markets.price_basis_latest"].filter((row) => !String(row.series_id).startsWith("ZZ"));
  for (const table of ["issues", "issue_requests", "issue_sources", "research_requests", "research_reports"]) TABLES[`markets.${table}`] = [];
  for (const [table, rows] of Object.entries(companiesTables())) TABLES[`companies.${table}`] = rows;
  issueSeq = 0;
  researchMissing = false;
}
/** PLAN-0017 T9: a wish as the table's defaults and its check keep it, or null for a row the database would refuse. */
function companyWish(ticker: unknown, created_at = new Date().toISOString()): Record<string, unknown> | null {
  if (typeof ticker !== "string" || !/^[A-Z0-9][A-Z0-9.-]{0,14}$/.test(ticker)) return null;
  const n = TABLES["companies.additions"].length + 1;
  return { id: `00000000-0000-4000-8000-0000000009${String(n).padStart(2, "0")}`, created_at, ticker };
}
// PLAN-0016 T6: with `missing=1` Research's two tables answer as the live data API does before T3's migration.
let researchMissing = false;
/** One request as the table's defaults and checks keep it, or null for a row the database would refuse. */
function researchRequest(row: Record<string, unknown>): Record<string, unknown> | null {
  const { country, topic = null, own_topic = null, focus = null, mode, language = "en", standards = [] } = row;
  if (focus !== null && (typeof focus !== "string" || !focus.trim() || focus.length > 400 || /\p{Cc}/u.test(focus))) return null;
  if (typeof country !== "string" || country.trim().length < 2 || country.length > 100 || (topic === null) === (own_topic === null)) return null;
  const n = TABLES["markets.research_requests"].length + 1;
  return { id: `00000000-0000-4000-8000-0000000006${String(n).padStart(2, "0")}`, created_at: new Date().toISOString(), created_by: USER.id, ...row, country, topic, own_topic, focus, mode, language, standards };
}
// PLAN-0006 T11: the id the fake gives the next stored issue, as the table's identity column does
let issueSeq = 0;

// PLAN-0003 T22: the holding check of `portfolio.sales` (SPEC-0015 REQ-1501), as the database's deferred trigger
// decides it — with the site's own `heldOn` (lib/wm/basis.ts, the same rule as `portfolio.held_on`) over this fake's
// lots, the sales as they would be after the write, and the ticker's price-basis rows. null: the write fits. Otherwise
// the sentence the check raises with code PF001: what is held on the written sale's date before it.
function saleRefusal(after: Record<string, unknown>[], written: Record<string, unknown>): string | null {
  const mine = (r: Record<string, unknown>) => r.portfolio_id === written.portfolio_id && r.symbol === written.symbol;
  const rows = PRICE_BASIS.filter((r) => r.series_id === written.symbol);
  const basis = rows.length
    ? {
        firstDate: rows.reduce((m, r) => (r.observation_date < m ? r.observation_date : m), rows[0].observation_date),
        splits: rows.filter((r) => r.split_ratio !== 1).map((r) => ({ date: r.observation_date, ratio: r.split_ratio })),
        rawClose: {},
      }
    : undefined;
  const buys = TABLES["portfolio.lots"].filter(mine).map((l) => ({ quantity: Number(l.quantity), date: String(l.buy_date) }));
  const dated = (rs: Record<string, unknown>[]) => rs.map((s) => ({ quantity: Number(s.quantity), date: String(s.sale_date) }));
  const sales = after.filter(mine);
  for (const s of sales) {
    const held = heldOn(buys, dated(sales), basis, String(s.sale_date));
    if (held === null) return "Split data for this ticker is not loaded yet";
    if (held < -1e-9) {
      const before = heldOn(buys, dated(sales.filter((x) => x.id !== written.id)), basis, String(written.sale_date)) ?? 0;
      return `You hold ${Math.max(0, Math.round(before * 1e6) / 1e6)} on that date`;
    }
  }
  return null;
}
let saleSeq = 0;

// PLAN-0003 T1: the answer the data API was recorded to send when a check of ours refuses a change — the same file the
// database test holds the real data API to (tests/db/test_deferred_check_text.py). Served for a lot edit only while a
// test has switched it on (POST /__fake/refuse-lot-edit?on=1); /__fake/reset switches it off.
const REFUSED_CHECK: unknown = JSON.parse(readFileSync(path.resolve(__dirname, "../tests/fixtures/deferred-check-error.json"), "utf8"));
let refuseLotEdit = false;

const NOT_FILTERS = new Set(["select", "order", "offset", "limit"]);
const MAX_ROWS = 1000;

/** `or=(and(series_id.eq."A",observation_date.in.(d1,d2)),and(…))` — the one `or` the site sends (the price basis of
 *  a portfolio's entries, lib/load-portfolio.ts loadBasis): each series with its own dates. Anything else in an
 *  `or` matches no row, so a filter this fake does not know is noticed instead of answered in full. */
function orFiltered(rows: Record<string, unknown>[], spec: string): Record<string, unknown>[] {
  const wanted = new Map<string, Set<string>>();
  const one = /and\(series_id\.eq\."([^"]*)",observation_date\.in\.\(([^)]*)\)\)/g;
  let rest = spec.replace(/^\(|\)$/g, "");
  for (const m of spec.matchAll(one)) {
    const dates = wanted.get(m[1]) ?? new Set<string>();
    m[2].split(",").forEach((d) => dates.add(d));
    wanted.set(m[1], dates);
    rest = rest.replace(m[0], "");
  }
  if (rest.replace(/,/g, "") !== "") return [];
  return rows.filter((r) => wanted.get(String(r.series_id))?.has(String(r.observation_date)));
}

/** PostgREST's eq., neq., in.(…), gte. and cs.{…} (an array holds these values) filters and the one `or` above, the only ones the site sends; a column a
 *  row lacks never filters it. */
function filtered(rows: Record<string, unknown>[], params: URLSearchParams): Record<string, unknown>[] {
  let out = rows;
  for (const [column, spec] of params) {
    if (NOT_FILTERS.has(column)) continue;
    if (column === "or") {
      out = orFiltered(out, spec);
      continue;
    }
    const [op, ...rest] = spec.split(".");
    const arg = rest.join(".");
    // the list of an in.(…) is read once per request, not once per row: with many series in one read the fake's own
    // work per call would otherwise grow with the list and blur the speed measurement (D-084)
    const among = op === "in" ? new Set(arg.replace(/^\(|\)$/g, "").split(",").map((x) => x.replace(/^"|"$/g, ""))) : null;
    const keep = (v: unknown) => {
      if (v === undefined) return true;
      if (op === "eq") return String(v) === arg;
      if (op === "neq") return String(v) !== arg;
      if (among) return among.has(String(v));
      if (op === "gte") return String(v) >= arg;
      if (op === "cs") return Array.isArray(v) && arg.replace(/^\{|\}$/g, "").split(",").every((x) => v.includes(x));
      return true;
    };
    out = out.filter((r) => keep(r[column]));
  }
  return out;
}

function send(req: IncomingMessage, res: ServerResponse, status: number, body?: unknown, headers: Record<string, string> = {}) {
  res.writeHead(status, {
    ...headers,
    "Access-Control-Allow-Origin": req.headers.origin ?? "*",
    "Access-Control-Allow-Credentials": "true",
    "Access-Control-Allow-Headers": req.headers["access-control-request-headers"] ?? "*",
    "Access-Control-Allow-Methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS",
    "Content-Type": "application/json",
  });
  res.end(body === undefined ? undefined : JSON.stringify(body));
}

function authorized(req: IncomingMessage): boolean {
  return req.headers.authorization === `Bearer ${ACCESS_TOKEN}`;
}

async function readBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  let text = "";
  for await (const chunk of req) text += chunk;
  try {
    return text ? JSON.parse(text) : {};
  } catch {
    return {};
  }
}

// What the site asked for since the last reset (SPEC-0016 REQ-1601, e2e/speed.spec.ts): data-API reads and writes
// (`rest`), auth calls, and the outside stand-ins — Yahoo, NBG, French's library. Counting only; no answer changes.
const COUNTS = { rest: 0, auth: 0, yahoo: 0, nbg: 0, french: 0 };
// A test's own wait per answer (e2e/skeleton.spec.ts: a slowed database), set and cleared through /__fake/latency;
// null leaves FAKE_LATENCY_MS in charge.
let latencyOverride: number | null = null;

// The same calls by what was asked (D-084): data-API calls as `schema.table [filters] offset`, the rest by path —
// so a page's reads can be listed per table and per query shape. Test mode only; reset together with COUNTS.
const DETAIL = new Map<string, number>();

/** "markets.observations_latest [observation_date.gte, series_id.in×3] +1000": the table, its filters, the page's offset. */
export function shapeOf(method: string, schema: string, url: URL): string {
  const rest = /^\/rest\/v1\/(.+)$/.exec(url.pathname);
  if (!rest) return `${method} ${url.pathname}`;
  const filters: string[] = [];
  for (const [column, spec] of url.searchParams) {
    if (NOT_FILTERS.has(column)) continue;
    if (column === "or") {
      filters.push("or"); // its text holds tickers and dates: only that it was sent is counted
      continue;
    }
    const op = spec.split(".")[0];
    filters.push(op === "in" ? `${column}.in×${spec.split(",").length}` : `${column}.${op}`);
  }
  const offset = Number(url.searchParams.get("offset") ?? 0);
  const write = method === "GET" || rest[1].startsWith("rpc/") ? "" : `${method} `;
  return `${write}${schema}.${rest[1]}${filters.length ? ` [${filters.sort().join(", ")}]` : ""}${offset ? ` +${offset}` : ""}`;
}

function count(pathname: string, req: IncomingMessage, url: URL) {
  const shape = shapeOf(req.method ?? "GET", String(req.headers["accept-profile"] ?? req.headers["content-profile"] ?? "public"), url);
  DETAIL.set(shape, (DETAIL.get(shape) ?? 0) + 1);
  if (pathname.startsWith("/yahoo/french/")) COUNTS.french++;
  else if (pathname.startsWith("/yahoo/")) COUNTS.yahoo++;
  else if (pathname.startsWith("/nbg/")) COUNTS.nbg++;
  else if (pathname.startsWith("/auth/")) COUNTS.auth++;
  else if (pathname.startsWith("/rest/")) COUNTS.rest++;
}

async function handle(req: IncomingMessage, res: ServerResponse) {
  const url = new URL(req.url ?? "/", FAKE_URL);
  // the checks' own controls: answered at once, never counted
  if (url.pathname === "/__fake/counts") {
    const now = { ...COUNTS, detail: Object.fromEntries([...DETAIL].sort()) };
    if (req.method === "POST") {
      for (const k of Object.keys(COUNTS) as (keyof typeof COUNTS)[]) COUNTS[k] = 0;
      DETAIL.clear();
    }
    return send(req, res, 200, now);
  }
  if (req.method === "POST" && url.pathname === "/__fake/today") {
    const p = url.searchParams;
    const role = p.get("role");
    const digest = p.get("digest");
    if (role === "owner" || role === "viewer" || role === "none") fakeRole = role;
    if (digest === "sample" || digest === "none" || digest === "today") digestMode = digest;
    if (p.has("radar")) radarFresh = p.get("radar") === "1";
    if (p.has("story")) story = p.get("story") as Story;
    if (p.has("storyread")) storyRead = p.get("storyread") as typeof storyRead;
    if (p.has("seven")) seven = p.get("seven") as typeof seven;
    if (p.has("lari")) lari = p.get("lari") as typeof lari;
    if (p.has("nofund")) noFund = p.get("nofund") === "1";
    if (p.has("latefund")) lateFund = p.get("latefund") === "1";
    if (p.has("watch")) watch = p.get("watch") as typeof watch;
    if (p.has("rates")) rates = p.get("rates") as typeof rates;
    // the portfolio flagged "Show on Today": an id, or "none" (the state after the migration)
    if (p.has("flag")) flagForToday(p.get("flag") === "none" ? null : p.get("flag"));
    await tellSite(p);
    return send(req, res, 204);
  }
  // PLAN-0011 T8: what the site saved in portfolio.weekly_returns, for a check to count and compare (never counted)
  if (req.method === "GET" && url.pathname === "/__fake/weekly-returns") return send(req, res, 200, TABLES["portfolio.weekly_returns"]);
  if (req.method === "POST" && url.pathname === "/__fake/news") {
    leftOutNews = url.searchParams.get("leftout") === "1";
    manyNews = url.searchParams.get("many") === "1";
    newsPictures = url.searchParams.get("pictures") === "1";
    TABLES["core.run_status"] = leftOutNews ? [...RUN_STATUS, { source_id: "hedgeweek", result: "failed", ended_at: "2026-11-29T12:00:00Z" }] : RUN_STATUS;
    await tellSite(url.searchParams);
    return send(req, res, 204);
  }
  if (req.method === "POST" && url.pathname === "/__fake/economy") {
    economyLate = url.searchParams.get("late") === "1";
    economyUs = url.searchParams.get("us") === "1";
    economyStaleKey = STALE_KEY_SERIES[url.searchParams.get("stalekey") ?? ""] ?? null;
    economyEmerging = url.searchParams.get("emerging") === "1";
    economyPolicy = url.searchParams.get("policy") === "1";
    economyThree = url.searchParams.get("three") === "1";
    analysisPictures = url.searchParams.get("analysis") === "pictures";
    await tellSite(url.searchParams);
    return send(req, res, 204);
  }
  if (req.method === "POST" && url.pathname === "/__fake/latency") {
    const ms = url.searchParams.get("ms");
    latencyOverride = ms === null ? null : Number(ms);
    await tellSite(url.searchParams); // a slowed database is only seen by a read that is not answered from the cache
    return send(req, res, 204);
  }
  if (req.method !== "OPTIONS") count(url.pathname, req, url);
  // the timing check's stand-in for the network between the site and Supabase (e2e/timing.spec.ts); 0 otherwise
  const latency = latencyOverride ?? Number(process.env.FAKE_LATENCY_MS ?? 0);
  if (latency > 0) await new Promise((r) => setTimeout(r, latency));
  if (req.method === "OPTIONS") return send(req, res, 204);
  // storyread: only the read of one news item by its link (lib/load-feed.ts loadNewsItem)
  if (storyRead !== "ok" && req.method === "GET" && url.pathname === "/rest/v1/feed_items" && url.searchParams.get("link")?.startsWith("eq.")) {
    if (storyRead === "fail") return send(req, res, 500, { message: "sample failure of the cited item's read", code: "XX000" });
    await new Promise((r) => setTimeout(r, STORY_READ_SLOW_MS));
  }

  // the outside answers of the add flow, each with its own wait: FAKE_YAHOO_MS and FAKE_NBG_MS, stand-ins for the
  // round trips (measured from here 2026-12-11: Yahoo 0.23–0.41 s, NBG 0.03–0.05 s)
  if (url.pathname.startsWith("/yahoo/") || url.pathname.startsWith("/nbg/")) {
    const outside = Number((url.pathname.startsWith("/nbg/") ? process.env.FAKE_NBG_MS : process.env.FAKE_YAHOO_MS) ?? 0);
    if (outside > 0) await new Promise((r) => setTimeout(r, outside));
    const chart = /^\/yahoo\/v8\/finance\/chart\/([^/]+)$/.exec(url.pathname);
    if (chart) {
      const company = companyChart(decodeURIComponent(chart[1]), url.searchParams);
      if (company) return send(req, res, 200, company);
      const body = fakeChart(decodeURIComponent(chart[1]), url.searchParams.get("range") ?? "5d");
      return send(req, res, (body as { chart: { error: unknown } }).chart.error ? 404 : 200, body);
    }
    if (url.pathname === "/yahoo/v1/finance/search") {
      const q = url.searchParams.get("q") ?? "";
      // the company page asks for news only (quotesCount=0): the saved answers, by symbol or by the company's name
      if (url.searchParams.get("quotesCount") === "0") {
        const named = NEWS_BY_NAME[q];
        const news = named ? fixture(`search-news-name-${named}.json`) : COMPANY_FILES[q] ? fixture(`search-news-${COMPANY_FILES[q]}.json`) : null;
        return send(req, res, 200, news ?? { explains: [], count: 0, quotes: [], news: [] });
      }
      return send(req, res, 200, fakeSearch(q));
    }
    const ts = /^\/yahoo\/ws\/fundamentals-timeseries\/v1\/finance\/timeseries\/([^/]+)$/.exec(url.pathname);
    if (ts) {
      const file = COMPANY_FILES[decodeURIComponent(ts[1])];
      return send(req, res, 200, (file && fixture(`timeseries-${file}.json`)) ?? { timeseries: { result: [], error: null } });
    }
    // Yahoo's session for quoteSummary (lib/yahoo-summary.ts): a cookie, a crumb, then the profile modules
    if (url.pathname === "/yahoo/fc") {
      res.writeHead(404, { "Set-Cookie": "A3=d=fake; Path=/; HttpOnly" });
      return res.end();
    }
    if (url.pathname === "/yahoo/v1/test/getcrumb") {
      res.writeHead(String(req.headers.cookie ?? "").includes("A3=d=fake") ? 200 : 403, { "Content-Type": "text/plain" });
      return res.end("fakecrumb1");
    }
    const summary = /^\/yahoo\/v10\/finance\/quoteSummary\/([^/]+)$/.exec(url.pathname);
    if (summary) {
      if (url.searchParams.get("crumb") !== "fakecrumb1") return send(req, res, 401, { finance: { error: { code: "Unauthorized" } } });
      const file = COMPANY_FILES[decodeURIComponent(summary[1])];
      if (file && (url.searchParams.get("modules") ?? "").includes("price")) return send(req, res, 200, fixture(`quotesummary-${file}.json`));
      // D-065 Exposures and Costs & income: made-up profiles of the demo holdings (sector, country, expense ratio, yield)
      const demo = (url.searchParams.get("modules") ?? "").includes("summaryDetail") ? DEMO_SUMMARY[decodeURIComponent(summary[1])] : undefined;
      if (demo) return send(req, res, 200, { quoteSummary: { result: [demo], error: null } });
      const p = FAKE_PROFILE[decodeURIComponent(summary[1])];
      return p
        ? send(req, res, 200, { quoteSummary: { result: [{ assetProfile: { website: p.website }, fundProfile: { family: p.family } }], error: null } })
        : send(req, res, 404, { quoteSummary: { result: null, error: { code: "Not Found" } } });
    }
    // D-065 factor exposure: Kenneth French's monthly factors as a made-up zipped CSV (E2E_FRENCH_BASE_URL points here)
    const french = /^\/yahoo\/french\/(F-F_Research_Data_(?:5_Factors_2x3|Factors)_CSV\.zip)$/.exec(url.pathname);
    if (french) {
      res.writeHead(200, { "Content-Type": "application/zip" });
      return res.end(fakeFrenchZip(french[1].includes("5_Factors")));
    }
    if (url.pathname.startsWith("/nbg/gw/api/ct/monetarypolicy/currencies/en/json")) {
      const codes = url.searchParams.getAll("currencies").filter((c) => FAKE_NBG[c]);
      return send(req, res, 200, [{ date: new Date().toISOString(), currencies: codes.map((code) => ({ code, quantity: FAKE_NBG[code][1], rate: FAKE_NBG[code][0] })) }]);
    }
    return send(req, res, 404, { message: "not found" });
  }
  if (req.method === "POST" && url.pathname === "/__fake/radar-extra") {
    radarExtra = url.searchParams.get("on") === "1";
    await tellSite(url.searchParams);
    return send(req, res, 204);
  }
  // PLAN-0006 T11: store one issue, as the newsletter job's insert does (the site itself never writes one). The body
  // is the row's columns; the fake adds the id and answers it. The site is NOT told — the pages that show issues are
  // not in the cross-request cache, and e2e/newsletters.spec.ts holds them to that. /__fake/reset empties the table.
  if (req.method === "POST" && url.pathname === "/__fake/issues") {
    const row = await readBody(req);
    const id = ++issueSeq;
    // its request, asked for (`asked_at`) when the check says so, else the moment the issue was written
    const request = `00000000-0000-4000-8000-0000000005${String(id).padStart(2, "0")}`;
    const stored = { kind: "regulatory", status: "ok", origin: "scheduled", created_at: new Date().toISOString(), ...row, request_id: request, id };
    TABLES["markets.issues"].push(stored);
    TABLES["markets.issue_requests"].push({ id: request, kind: stored.kind, created_at: row.asked_at ?? stored.created_at, created_by: null });
    return send(req, res, 200, { id });
  }
  // PLAN-0016 T6: store one Research request ({request}) and, when given, its report ({report}), as a run does; or
  // switch the two tables off (?missing=1). /__fake/reset empties them and switches them on again.
  if (req.method === "POST" && url.pathname === "/__fake/research") {
    if (url.searchParams.has("missing")) {
      researchMissing = url.searchParams.get("missing") === "1";
      return send(req, res, 204);
    }
    const { request, report } = (await readBody(req)) as { request: Record<string, unknown>; report?: Record<string, unknown> };
    const row = researchRequest(request)!;
    TABLES["markets.research_requests"].push(row);
    if (!report) return send(req, res, 200, { request: row.id });
    const id = TABLES["markets.research_reports"].length + 1;
    TABLES["markets.research_reports"].push({ status: "ok", reason: null, model: "sample", body: null, documents: [], created_at: row.created_at, ...report, id, request_id: row.id });
    return send(req, res, 200, { request: row.id, id });
  }
  // PLAN-0017 T9: what stands in the tables of Companies, as the site and the job leave it, the newest first as the site asks: a
  // wish ({wish: ticker, minutes: how long ago}), the job's answer to the newest wish ({reading}), a company ({company}). The site's
  // own insert is answered below. /__fake/reset puts the sample back.
  if (req.method === "POST" && url.pathname === "/__fake/companies") {
    const { wish, minutes = 0, reading, company, listings, closes, basis, hide, revealed, comparison = false, traits, records, foreign } = (await readBody(req)) as { /** A company becomes one from abroad, its report's row and the currency of its amounts given. */ foreign?: { ticker: string; currency: string; report: Record<string, unknown>; note: string }; /** What the job found a company to be: [ticker, trait, value, standing, source]. */ traits?: [string, string, string | null, string, string][]; records?: typeof companyRecords; /** The raw daily closes of the invented companies, each with its row in the registry: [ticker, day, close]; the word replaces the one before. */ basis?: [string, string, number][]; comparison?: boolean; hide?: string; revealed?: boolean; closes?: [string, string, number][]; listings?: typeof companyListings; wish?: string; minutes?: number; reading?: Record<string, unknown>; company?: Record<string, unknown> };
    const [additions, readings] = [TABLES["companies.additions"], TABLES["companies.readings"]];
    if (records) companyRecords = records;
    if (traits) TABLES["companies.traits_current"] = traits.map(([ticker, trait, value, standing, source]) => ({ company_id: TABLES["companies.company_list"].find((row) => row.ticker === ticker)!.id, trait, value, standing, source, created_by: null, created_at: "2027-01-02T00:00:00Z" }));
    if (foreign) {
      const one = TABLES["companies.company_list"].find((row) => row.ticker === foreign.ticker)!;
      TABLES["companies.company_list"] = TABLES["companies.company_list"].map((row) => (row === one ? { ...row, accounting_rules: "ifrs" } : row));
      for (const table of ["companies.measures_current", "companies.figures_current"])
        TABLES[table] = TABLES[table].map((row) => (row.company_id !== one.id || row.currency !== "USD" ? row : row.close_day ? { ...row, notes: [...((row.notes as string[] | null) ?? []), foreign.note] } : { ...row, currency: foreign.currency }));
      TABLES["companies.quarters_current"] = TABLES["companies.quarters_current"].filter((row) => row.company_id !== one.id);
      TABLES["companies.foreign_reports_current"] = [{ company_id: one.id, ...foreign.report }];
    }
    if (wish) additions.unshift({ ...companyWish(wish, new Date(Date.now() - minutes * 60_000).toISOString())!, for_comparison: comparison });
    if (company) TABLES["companies.company_list"].push(company);
    if (listings) {
      companyListings = listings;
      TABLES["companies.listings_current"] = listings.map(([ticker, name, exchange, cik]) => ({ source: "sec", ticker, name, exchange, cik }));
    }
    if (hide) {
      companyHidden = TABLES["companies.company_list"].find((row) => row.ticker === hide)!;
      TABLES["companies.company_list"] = TABLES["companies.company_list"].filter((row) => row !== companyHidden);
    }
    if (revealed && companyHidden) TABLES["companies.company_list"] = [...TABLES["companies.company_list"], { ...companyHidden, for_comparison: true }];
    if (closes) TABLES["markets.observations_latest"] = [...TABLES["markets.observations_latest"].filter((row) => !String(row.series_id).startsWith("ZZ")), ...closes.map(([series_id, observation_date, value]) => ({ series_id, observation_date, value, as_of: observation_date + "T23:00:00Z" }))];
    if (basis) {
      const others = (key: string, id: string) => TABLES[key].filter((row) => !String(row[id]).startsWith("ZZ"));
      TABLES["markets.price_basis_latest"] = [...others("markets.price_basis_latest", "series_id"), ...basis.map((row) => basisRow(...row))];
      TABLES["core.series"] = [...others("core.series", "id"), ...[...new Set(basis.map(([ticker]) => ticker))].map((id) => ({ id, source_id: "yahoo", title: id, currency: "USD", instrument_type: "EQUITY" }))];
    }
    const at = new Date().toISOString();
    if (reading) readings.unshift({ id: 9_000 + readings.length, addition_id: additions[0].id, company_id: revealed ? companyHidden!.id : null, started_at: at, ended_at: at, detail: null, ...reading });
    return send(req, res, 200, { additions: additions.map((r) => r.ticker), tool: TABLES["companies.company_list"][0].cik });
  }
  // "Add": only the owner's insert, under the owner's own name and of these two columns, reaches the table (grants and row rule)
  if (req.method === "POST" && url.pathname === "/rest/v1/additions" && req.headers["content-profile"] === "companies") {
    if (!authorized(req)) return send(req, res, 401, { code: "42501", message: "permission denied" });
    const asked = await readBody(req);
    if (fakeRole !== "owner" || asked.created_by !== USER.id || Object.keys(asked).some((k) => !["ticker", "created_by", "for_comparison"].includes(k))) return send(req, res, 403, { code: "42501", message: "new row violates row-level security policy" });
    const row = companyWish(asked.ticker);
    if (!row) return send(req, res, 400, { code: "23514", message: "new row violates a check constraint" });
    TABLES["companies.additions"].unshift({ ...row, for_comparison: asked.for_comparison === true });
    return send(req, res, 201, String(req.headers.accept ?? "").includes("vnd.pgrst.object") ? row : [row]);
  }
  if (researchMissing && /^\/rest\/v1\/research_/.test(url.pathname)) {
    return send(req, res, 404, { code: "PGRST205", message: "Could not find the table in the schema cache", details: null, hint: null });
  }
  // "Save request": only the owner's insert, under the owner's own name, reaches the table (row-level security)
  if (req.method === "POST" && url.pathname === "/rest/v1/research_requests" && req.headers["content-profile"] === "markets") {
    if (!authorized(req)) return send(req, res, 401, { code: "42501", message: "permission denied" });
    const asked = await readBody(req);
    if (fakeRole !== "owner" || asked.created_by !== USER.id) return send(req, res, 403, { code: "42501", message: "new row violates row-level security policy" });
    const row = researchRequest(asked);
    if (!row) return send(req, res, 400, { code: "23514", message: "new row violates a check constraint" });
    TABLES["markets.research_requests"].push(row);
    return send(req, res, 201, String(req.headers.accept ?? "").includes("vnd.pgrst.object") ? row : [row]);
  }
  // PLAN-0016 T8, "Delete": the owner's alone — for anyone else the row rule leaves no row, and nothing is an error —, and
  // a request whose report is still there is refused by the report's reference to it
  const research = /^\/rest\/v1\/(research_requests|research_reports)$/.exec(url.pathname)?.[1];
  // the page names the parts of a stored body it wants (`form:body->form`): the answer holds those and nothing else of it
  const parts = [...(url.searchParams.get("select") ?? "").matchAll(/(\w+):body->(\w+)/g)];
  if (req.method === "GET" && research === "research_reports" && parts.length) {
    if (!authorized(req)) return send(req, res, 401, { code: "42501", message: "permission denied" });
    const rows = fakeRole === "owner" ? filtered(TABLES["markets.research_reports"], url.searchParams) : [];
    return send(req, res, 200, rows.map(({ body, ...row }) => ({ ...row, ...Object.fromEntries(parts.map(([, alias, key]) => [alias, (body as Record<string, unknown> | null)?.[key] ?? null])) })));
  }
  if (req.method === "DELETE" && research && req.headers["content-profile"] === "markets") {
    if (!authorized(req)) return send(req, res, 401, { code: "42501", message: "permission denied" });
    const name = `markets.${research}`;
    const hit = fakeRole === "owner" ? filtered(TABLES[name], url.searchParams) : [];
    if (research === "research_requests" && TABLES["markets.research_reports"].some((r) => hit.some((h) => h.id === r.request_id))) {
      return send(req, res, 409, { code: "23503", message: "update or delete on table violates foreign key constraint", details: null, hint: null });
    }
    TABLES[name] = TABLES[name].filter((r) => !hit.includes(r));
    return send(req, res, 200, hit);
  }
  if (req.method === "POST" && url.pathname === "/__fake/refuse-lot-edit") {
    refuseLotEdit = url.searchParams.get("on") === "1";
    return send(req, res, 204);
  }
  // PLAN-0017 T7: ?n= invented companies of ZZTOOL's industry and one of another; /__fake/reset takes them away
  if (req.method === "POST" && url.pathname === "/__fake/peers") {
    putCompanies(withPeers(companiesTables(), Number(url.searchParams.get("n") ?? 6)));
    // D-761 point 3: ?proposed=1 also a proposal of the job from the whole SEC list, most of it not on the site
    if (url.searchParams.get("proposed")) {
      const { proposals, listings } = withProposals(TABLES["companies.company_list"]);
      TABLES["companies.peer_proposals_current"] = proposals;
      companyListings = listings;
      TABLES["companies.listings_current"] = listings.map(([ticker, name, exchange, cik]) => ({ source: "sec", ticker, name, exchange, cik }));
    }
    return send(req, res, 204);
  }
  // PLAN-0017 T8: three more invented companies for Compare, and a year of invented closes for three of the four ordinary ones
  // (ZZLOSS has no stored price); /__fake/reset takes them away
  if (req.method === "POST" && url.pathname === "/__fake/compare") {
    putCompanies(withCompared(companiesTables()));
    // the last number: how many of the newest closes are missing (ZZMILL's stopped six weeks ago, so its line ends early)
    const closes = [["ZZTOOL", 60, 0.12, 71, 0], ["ZZFORG", 140, 0.3, 72, 0], ["ZZMILL", 40, -0.1, 73, 30]] as const;
    TABLES["markets.observations_latest"] = [
      ...TABLES["markets.observations_latest"].filter((row) => !String(row.series_id).startsWith("ZZ")),
      ...closes.flatMap(([ticker, start, drift, seed, cut]) => demoCloses(start, drift, seed).slice(-400).slice(0, 400 - cut).map((p) => ({ series_id: ticker, observation_date: p.date, value: p.value, as_of: "2026-11-29T03:00:00Z" }))),
    ];
    return send(req, res, 204);
  }
  // SPEC-0028 REQ-2849, the cash river: one more invented company, whose business used cash; /__fake/reset takes it away
  if (req.method === "POST" && url.pathname === "/__fake/river") {
    putCompanies(withRiver(companiesTables()));
    return send(req, res, 204);
  }
  // the owner's order of 2026-12-31, "periods never mix": two more with their quarters; /__fake/reset takes them away
  if (req.method === "POST" && url.pathname === "/__fake/quarters") {
    putCompanies(withQuarters(withCompared(companiesTables())));
    return send(req, res, 204);
  }
  // the owner's order of 2026-12-30: ZZTOOL with invented one-off gains; /__fake/reset takes them away
  if (req.method === "POST" && url.pathname === "/__fake/one-off-gains") {
    putCompanies(withOneOffGains(companiesTables()));
    return send(req, res, 204);
  }
  if (req.method === "POST" && url.pathname === "/__fake/reset") {
    refuseLotEdit = false;
    resetTables();
    await tellSite(url.searchParams);
    return send(req, res, 204);
  }

  if (url.pathname === "/auth/v1/token" && url.searchParams.get("grant_type") === "password") {
    const body = await readBody(req);
    if (body.email !== TEST_EMAIL || body.password !== TEST_PASSWORD) {
      return send(req, res, 400, { code: 400, error_code: "invalid_credentials", msg: "Invalid login credentials" });
    }
    return send(req, res, 200, {
      access_token: ACCESS_TOKEN, token_type: "bearer", expires_in: EXP - Math.floor(Date.now() / 1000),
      expires_at: EXP, refresh_token: "fake-refresh", user: USER,
    });
  }
  if (url.pathname === "/auth/v1/user") return authorized(req) ? send(req, res, 200, USER) : send(req, res, 401, { code: 401, error_code: "bad_jwt", msg: "invalid JWT" });
  if (url.pathname === "/auth/v1/logout") return send(req, res, 204);

  if (url.pathname === "/rest/v1/rpc/app_role") return send(req, res, 200, authorized(req) && fakeRole !== "none" ? fakeRole : null);

  // ADR-0106: markets.closes(p_ids, p_since) — one JSON value {series_id: [[date, value], …]} with the
  // caller's own rights, so it holds exactly what this account reads from markets.observations_latest: everything
  // for the owner, shareable sources for a viewer, {} without a role. The function's limits are answered as the
  // data API answers a raised 22023: status 400.
  if (req.method === "POST" && url.pathname === "/rest/v1/rpc/closes" && req.headers["content-profile"] === "markets") {
    if (!authorized(req)) return send(req, res, 401, { code: "42501", message: "permission denied for schema markets" });
    const b = await readBody(req);
    const ids = b.p_ids;
    const since = b.p_since;
    const refuse = (message: string) => send(req, res, 400, { code: "22023", message, details: null, hint: null });
    if (!Array.isArray(ids) || typeof since !== "string") return refuse("markets.closes: ids and since are both required");
    if (ids.length > 40) return refuse(`markets.closes: at most 40 ids in one call, got ${ids.length}`);
    const floor = new Date(Date.now() - 5479 * 86_400_000).toISOString().slice(0, 10);
    if (since < floor) return refuse(`markets.closes: since may be at most 15 years back, got ${since}`);
    const wanted = new Set(ids.map(String));
    const answer: Record<string, [string, unknown][]> = {};
    for (const r of readableRows("markets.observations_latest", TABLES["markets.observations_latest"])) {
      const id = String(r.series_id);
      const date = String(r.observation_date);
      if (wanted.has(id) && date >= since) (answer[id] ??= []).push([date, r.value]);
    }
    for (const points of Object.values(answer)) points.sort((a, b2) => (a[0] < b2[0] ? -1 : a[0] > b2[0] ? 1 : 0));
    return send(req, res, 200, answer);
  }

  // companies.search_companies (20270102000100) is search_listings with what the SEC's record says beside each row; search_listings (20261231000100): the ticker, the start of the name, the start of a word of it; the owner's alone
  if (req.method === "POST" && ["/rest/v1/rpc/search_listings", "/rest/v1/rpc/search_companies"].includes(url.pathname) && req.headers["content-profile"] === "companies") {
    if (!authorized(req)) return send(req, res, 401, { code: "42501", message: "permission denied" });
    const typed = String((await readBody(req)).p_query);
    const plain = (text: string) => text.toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim();
    const rank = ([ticker, name]: (typeof companyListings)[number]) => (plain(ticker) === typed ? 1 : plain(ticker).startsWith(typed) ? 2 : plain(name).startsWith(typed) ? 3 : ` ${plain(name)}`.includes(` ${typed}`) ? 4 : 0);
    const found = fakeRole === "owner" ? companyListings.filter((one) => rank(one)).sort((a, b) => rank(a) - rank(b)).slice(0, 8) : [];
    return send(req, res, 200, found.map(([ticker, name, exchange, cik]) => {
      const site = TABLES["companies.company_list"].find((row) => row.cik === cik);
      return { source: "sec", ticker, name, exchange, site_id: site?.id ?? null, site_ticker: site?.ticker ?? null, ...(url.pathname.endsWith("search_companies") ? (companyRecords[String(cik)] ?? {}) : {}) };
    }));
  }

  // the add flow's writes (SPEC-0010 REQ-1011): register a checked ticker and put it in a list
  if (req.method === "POST" && (url.pathname === "/rest/v1/rpc/watch_symbol" || url.pathname === "/rest/v1/rpc/track_symbol")) {
    if (!authorized(req)) return send(req, res, 401, { code: "42501", message: "permission denied" });
    const b = await readBody(req);
    const symbol = String(b.p_symbol);
    const series = TABLES["core.series"];
    if (!series.some((s) => s.id === symbol)) {
      series.push({ id: symbol, source_id: "yahoo", title: b.p_name, currency: majorUnits(String(b.p_quote_currency))?.currency ?? "USD", exchange: b.p_exchange, instrument_type: b.p_type });
    }
    if (url.pathname.endsWith("track_symbol")) return send(req, res, 200, null);
    const list = String(b.p_list ?? DEMO_GENERAL);
    const rows = TABLES["portfolio.watchlist"];
    if (rows.some((r) => r.watchlist_id === list && r.symbol === symbol)) return send(req, res, 200, false);
    rows.push({ watchlist_id: list, symbol, added_at: new Date().toISOString() });
    return send(req, res, 200, true);
  }
  // PLAN-0003 T24: "Show on Today" — the database's function, with the caller's own rights: only the owner has
  // portfolios, so for anyone else it changes nothing and raises as the function does (22023 → status 400)
  if (req.method === "POST" && url.pathname === "/rest/v1/rpc/set_today_portfolio" && req.headers["content-profile"] === "portfolio") {
    if (!authorized(req)) return send(req, res, 401, { code: "42501", message: "permission denied" });
    const b = await readBody(req);
    const id = b.p_portfolio === null || b.p_portfolio === undefined ? null : String(b.p_portfolio);
    const refuse = () => send(req, res, 400, { code: "22023", message: "not one of your portfolios", details: null, hint: null });
    if (fakeRole !== "owner") return id === null ? send(req, res, 204) : refuse();
    return flagForToday(id) ? send(req, res, 204) : refuse();
  }
  // logos at Add: the profile kept on the ticker's registry row (portfolio.set_logo_profile)
  if (req.method === "POST" && url.pathname === "/rest/v1/rpc/set_logo_profile") {
    if (!authorized(req)) return send(req, res, 401, { code: "42501", message: "permission denied" });
    const b = await readBody(req);
    TABLES["core.series"] = TABLES["core.series"].map((s) =>
      s.id === b.p_symbol ? { ...s, website: b.p_website ?? s.website ?? null, fund_family: b.p_fund_family ?? s.fund_family ?? null } : s);
    return send(req, res, 200, null);
  }
  if (req.method === "POST" && url.pathname === "/rest/v1/watchlist") {
    if (!authorized(req)) return send(req, res, 401, { code: "42501", message: "permission denied" });
    const b = await readBody(req);
    const list = String(b.watchlist_id ?? DEMO_GENERAL);
    const rows = TABLES["portfolio.watchlist"];
    if (rows.some((r) => r.watchlist_id === list && r.symbol === b.symbol)) return send(req, res, 409, { code: "23505", message: "duplicate" });
    rows.push({ watchlist_id: list, symbol: b.symbol, added_at: new Date().toISOString() });
    return send(req, res, 201);
  }

  // PLAN-0003 T1: a lot edit refused by a check of ours in the database — the data API's recorded answer, as it is
  // (status 400). Only while a test has switched it on; otherwise a lot edit is not answered here, as before.
  if (refuseLotEdit && req.method === "PATCH" && url.pathname === "/rest/v1/lots" && req.headers["content-profile"] === "portfolio") {
    if (!authorized(req)) return send(req, res, 401, { code: "42501", message: "permission denied" });
    return send(req, res, 400, REFUSED_CHECK);
  }

  // PLAN-0003 T22: sale writes (insert, update, delete), per role as row-level security decides: only the owner's
  // write reaches the table. A viewer's insert is refused (42501); a viewer's update or delete sees no row and changes
  // nothing. A write the holding check refuses is answered with the recorded shape of the data API (status 400, code
  // PF001) carrying the check's own sentence, and nothing is saved.
  if (url.pathname === "/rest/v1/sales" && req.headers["content-profile"] === "portfolio" && (req.method === "POST" || req.method === "PATCH" || req.method === "DELETE")) {
    if (!authorized(req)) return send(req, res, 401, { code: "42501", message: "permission denied for table sales", details: null, hint: null });
    if (fakeRole !== "owner") {
      if (req.method === "POST") return send(req, res, 403, { code: "42501", message: 'new row violates row-level security policy for table "sales"', details: null, hint: null });
      return send(req, res, 204);
    }
    const sales = TABLES["portfolio.sales"];
    const body = req.method === "DELETE" ? {} : await readBody(req);
    let after: Record<string, unknown>[];
    let written: Record<string, unknown> | undefined;
    if (req.method === "POST") {
      written = {
        id: `00000000-0000-4000-8000-0000000004${String(++saleSeq).padStart(2, "0")}`,
        portfolio_id: body.portfolio_id, symbol: body.symbol, quantity: body.quantity, sale_price: body.sale_price, sale_date: body.sale_date,
        user_id: USER.id, created_at: new Date().toISOString(),
      };
      // as the table's own rules: a known portfolio, positive numbers
      if (!TABLES["portfolio.portfolios"].some((p) => p.id === written!.portfolio_id) || !(Number(body.quantity) > 0) || !(Number(body.sale_price) > 0)) {
        return send(req, res, 400, { code: "23514", message: "new row violates a constraint of sales", details: null, hint: null });
      }
      after = [...sales, written];
    } else {
      const hit = new Set(filtered(sales, url.searchParams));
      if (req.method === "DELETE") {
        after = sales.filter((s) => !hit.has(s));
        // a delete only frees shares: nothing to refuse
      } else {
        after = sales.map((s) => (hit.has(s) ? { ...s, ...body, id: s.id, portfolio_id: s.portfolio_id, user_id: s.user_id } : s));
        written = after.find((s) => [...hit].some((h) => h.id === s.id));
      }
    }
    const refusal = written ? saleRefusal(after, written) : null;
    if (refusal) return send(req, res, 400, { ...(REFUSED_CHECK as object), message: refusal });
    TABLES["portfolio.sales"] = after;
    return send(req, res, req.method === "POST" ? 201 : 204);
  }

  // the owner's order of 2026-12-30: a company read for a comparison is put on his list (companies.list_marks), his alone and in his own name
  if (req.method === "POST" && url.pathname === "/rest/v1/list_marks" && req.headers["content-profile"] === "companies") {
    if (!authorized(req)) return send(req, res, 401, { code: "42501", message: "permission denied for table list_marks" });
    const row = await readBody(req);
    if (fakeRole !== "owner" || row.created_by !== USER.id || Object.keys(row).sort().join() !== "company_id,created_by") return send(req, res, 403, { code: "42501", message: "new row violates row-level security policy" });
    TABLES["companies.company_list"] = TABLES["companies.company_list"].map((one) => (one.id === row.company_id ? { ...one, for_comparison: false } : one));
    return send(req, res, 201);
  }

  // SPEC-0028 REQ-2806: his word on what a company is, as companies.traits and its rules decide it: his alone, in his own name, with no standing and no
  // source given; the view traits_current then shows it in place of what the rule found
  if (req.method === "POST" && url.pathname === "/rest/v1/traits" && req.headers["content-profile"] === "companies") {
    if (!authorized(req)) return send(req, res, 401, { code: "42501", message: "permission denied for table traits", details: null, hint: null });
    const row = await readBody(req);
    if (fakeRole !== "owner" || row.created_by !== USER.id || Object.keys(row).sort().join() !== "company_id,created_by,trait,value") {
      return send(req, res, 403, { code: "42501", message: 'new row violates row-level security policy for table "traits"', details: null, hint: null });
    }
    const name = "companies.traits_current";
    TABLES[name] = [...TABLES[name].filter((r) => r.company_id !== row.company_id || r.trait !== row.trait), { ...row, standing: "confirmed", source: null, created_at: new Date().toISOString() }];
    return send(req, res, 201);
  }

  // PLAN-0017 T6: the owner's choice of a playbook, as companies.industries and its rule decide it: his alone and in his own name, with
  // no reason and no time given; the view industries_current then shows it in place of the proposal
  if (req.method === "POST" && url.pathname === "/rest/v1/industries" && req.headers["content-profile"] === "companies") {
    if (!authorized(req)) return send(req, res, 401, { code: "42501", message: "permission denied for table industries", details: null, hint: null });
    const row = await readBody(req);
    if (fakeRole !== "owner" || row.created_by !== USER.id || Object.keys(row).some((k) => !["company_id", "created_by", "playbook", "second_playbook"].includes(k))) {
      return send(req, res, 403, { code: "42501", message: 'new row violates row-level security policy for table "industries"', details: null, hint: null });
    }
    const name = "companies.industries_current";
    TABLES[name] = [...TABLES[name].filter((r) => r.company_id !== row.company_id), { second_playbook: null, ...row, reason: null }];
    return send(req, res, 201);
  }

  // PLAN-0017 T7: his set of peers, all rows by one statement, as companies.peers and its rules decide it; the view peers_current shows the newest set
  if (req.method === "POST" && url.pathname === "/rest/v1/peers" && req.headers["content-profile"] === "companies") {
    if (!authorized(req)) return send(req, res, 401, { code: "42501", message: "permission denied for table peers", details: null, hint: null });
    const set = [await readBody(req)].flat() as Record<string, unknown>[];
    if (fakeRole !== "owner" || set.some((row) => row.created_by !== USER.id || Object.keys(row).some((k) => !["company_id", "created_by", "place", "peer_id"].includes(k)))) {
      return send(req, res, 403, { code: "42501", message: 'new row violates row-level security policy for table "peers"', details: null, hint: null });
    }
    if (set.some((row) => row.peer_id === row.company_id || !(Number(row.place) >= 1 && Number(row.place) <= 6)) || new Set(set.map((row) => row.peer_id)).size !== set.length) {
      return send(req, res, 400, { code: "23514", message: "new row violates a check constraint of peers", details: null, hint: null });
    }
    TABLES["companies.peers_current"] = [...TABLES["companies.peers_current"].filter((row) => row.company_id !== set[0].company_id), ...set];
    return send(req, res, 201);
  }

  // D-761 point 3: his words on single peers, as companies.peer_choices and its rules decide them; the view shows the newest of each
  if (req.method === "POST" && url.pathname === "/rest/v1/peer_choices" && req.headers["content-profile"] === "companies") {
    if (!authorized(req)) return send(req, res, 401, { code: "42501", message: "permission denied for table peer_choices", details: null, hint: null });
    const said = [await readBody(req)].flat() as Record<string, unknown>[];
    if (fakeRole !== "owner" || said.some((row) => row.created_by !== USER.id || Object.keys(row).sort().join() !== "choice,company_id,created_by,peer_cik")) {
      return send(req, res, 403, { code: "42501", message: 'new row violates row-level security policy for table "peer_choices"', details: null, hint: null });
    }
    const name = "companies.peer_choices_current";
    const now = new Date().toISOString();
    TABLES[name] = [...TABLES[name].filter((row) => !said.some((one) => one.company_id === row.company_id && one.peer_cik === row.peer_cik)), ...said.map((row) => ({ ...row, created_at: now }))];
    TABLES["companies.peer_choices"].push(...said.map((row) => ({ ...row, created_at: now })));
    return send(req, res, 201);
  }

  // PLAN-0011 T8 (SPEC-0020 REQ-2004, ADR-0107): the insert of one week's two percentages, as the table and its
  // row-level rule decide it (supabase/migrations/20261225000900_spec0020_weekly_returns.sql): the owner alone; the
  // week a Friday that is over; one row per week — a second one is refused as a duplicate (23505); the account and the
  // time are the database's to fill in. There is no update and no delete: nothing here answers one.
  if (req.method === "POST" && url.pathname === "/rest/v1/weekly_returns" && req.headers["content-profile"] === "portfolio") {
    if (!authorized(req)) return send(req, res, 401, { code: "42501", message: "permission denied for table weekly_returns", details: null, hint: null });
    if (fakeRole !== "owner") return send(req, res, 403, { code: "42501", message: 'new row violates row-level security policy for table "weekly_returns"', details: null, hint: null });
    const body = await readBody(req);
    const week = String(body.week);
    const [portfolio_pct, benchmark_pct] = [Number(body.portfolio_pct), Number(body.benchmark_pct)];
    const friday = /^\d{4}-\d{2}-\d{2}$/.test(week) && new Date(`${week}T00:00:00Z`).getUTCDay() === 5;
    if (Object.keys(body).some((k) => !["week", "portfolio_pct", "benchmark_pct"].includes(k))) {
      return send(req, res, 403, { code: "42501", message: "permission denied for table weekly_returns", details: null, hint: null });
    }
    if (!friday || !(portfolio_pct >= -100) || !(benchmark_pct >= -100) || !Number.isFinite(portfolio_pct) || !Number.isFinite(benchmark_pct)) {
      return send(req, res, 400, { code: "23514", message: "new row violates a check constraint of weekly_returns", details: null, hint: null });
    }
    if (!(week < new Date().toISOString().slice(0, 10))) {
      return send(req, res, 403, { code: "42501", message: 'new row violates row-level security policy for table "weekly_returns"', details: null, hint: null });
    }
    const rows = TABLES["portfolio.weekly_returns"];
    if (rows.some((r) => r.week === week)) return send(req, res, 409, { code: "23505", message: 'duplicate key value violates unique constraint "weekly_returns_pkey"', details: null, hint: null });
    const row = { user_id: USER.id, week, portfolio_pct, benchmark_pct, computed_at: new Date().toISOString() };
    rows.push(row);
    return send(req, res, 201, String(req.headers.prefer ?? "").includes("return=representation") ? [row] : undefined);
  }

  // SPEC-0028 (PLAN-0019 T9b), the kept valuations: their tables are not there, as on a site whose database has not been changed yet
  if (/^\/rest\/v1\/kept_valuation(s|_names)$/.test(url.pathname)) {
    return send(req, res, 404, { code: "PGRST205", message: "Could not find the table in the schema cache", details: null, hint: null });
  }

  const table = /^\/rest\/v1\/(\w+)$/.exec(url.pathname)?.[1];
  const schema = String(req.headers["accept-profile"] ?? "public");
  const stored = table ? TABLES[`${schema}.${table}`] : undefined;
  const all = stored ? readableRows(`${schema}.${table}`, stored) : undefined;
  const rows = all ? filtered(all, url.searchParams) : undefined;
  // the samples stand in the order the site asks for; the issues a check stores are put in it here, or a read of only
  // the newest one would get the first one stored
  if (rows && table === "issues" && url.searchParams.get("order") === "created_at.desc") rows.sort((a, b) => Date.parse(String(b.created_at)) - Date.parse(String(a.created_at)));
  if (req.method === "GET" && rows) {
    if (!authorized(req)) return send(req, res, 401, { code: "42501", message: "permission denied" });
    const offset = Number(url.searchParams.get("offset") ?? 0);
    // as the real data API: never more than MAX_ROWS rows in one answer, whatever was asked (supabase/config.toml
    // max_rows) — a read that does not page loses rows here too, and a test's figure shows it
    const limit = Math.min(Number(url.searchParams.get("limit") ?? rows.length), MAX_ROWS);
    const page = rows.slice(offset, offset + limit);
    if (String(req.headers.accept ?? "").includes("vnd.pgrst.object")) {
      return page.length === 1 ? send(req, res, 200, page[0]) : send(req, res, 406, { code: "PGRST116", message: "not one row" });
    }
    // `Prefer: count=exact` (lib/paged.ts): the total goes in Content-Range, as PostgREST sends it
    const counted = String(req.headers.prefer ?? "").includes("count=exact");
    const range = page.length ? `${offset}-${offset + page.length - 1}` : "*";
    return send(req, res, 200, page, counted ? { "Content-Range": `${range}/${rows.length}` } : {});
  }
  send(req, res, 404, { message: `the fake Supabase does not answer ${req.method} ${url.pathname}` });
}

/** `port`: the browser checks use FAKE_PORT; a unit test that starts its own fake (tests/load-sell.test.ts) names
 *  another one, so it can run while the browser checks do. */
export function startFakeSupabase(port: number = FAKE_PORT): Promise<Server> {
  const server = createServer((req, res) => {
    handle(req, res).catch(() => send(req, res, 500, { message: "fake failed" }));
  });
  return new Promise((resolve) => server.listen(port, "127.0.0.1", () => resolve(server)));
}
