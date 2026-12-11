// A stand-in for Supabase during the browser checks (PLAN-0001 T8): it answers the few auth and data-API calls the site
// makes, with the T1 FRED recording as data, so the checks run the same on every machine and in CI with no project,
// no key and no network. Only what the site calls is answered; anything else is a 404 the tests would notice.
import { readFileSync } from "node:fs";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import path from "node:path";
import { parseFredAnswer } from "../lib/observations";
import { DGS10 } from "../lib/registry";

export const FAKE_PORT = 54399;
export const FAKE_URL = `http://127.0.0.1:${FAKE_PORT}`;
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
];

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

const DEMO_PORTFOLIO = "00000000-0000-4000-8000-0000000000d1";
const DEMO_OBSERVATIONS = DEMO_TICKERS.flatMap(([ticker, , start, drift, , seed]) =>
  demoCloses(start, drift, seed).map((p) => ({ series_id: ticker, observation_date: p.date, value: p.value, as_of: "2026-11-29T03:00:00Z" })),
);
const closeOn = (ticker: string, date: string) =>
  DEMO_OBSERVATIONS.filter((o) => o.series_id === ticker && o.observation_date <= date).at(-1)?.value ?? 1;
const year = (n: number) => `${new Date().getUTCFullYear() - n}`;
const DEMO_LOTS = [
  ["VOO", 900, `${year(8)}-03-01`],
  ["VOO", 400, `${year(3)}-06-15`],
  ["MSFT", 600, `${year(6)}-01-10`],
  ["AGG", 1500, `${year(5)}-09-01`],
  ["IEUR", 1800, `${year(4)}-02-03`],
  ["EWJ", 1200, `${year(2)}-05-20`],
].map(([symbol, quantity, buy_date], i) => ({
  id: `00000000-0000-4000-8000-00000000010${i}`, portfolio_id: DEMO_PORTFOLIO, symbol, quantity,
  buy_price: closeOn(String(symbol), String(buy_date)), buy_date,
}));
// D-039 / D-040 screenshots: the six tracked ETFs as made-up random walks and a dozen made-up headlines (sample data,
// newest first), so Overview and News show their cards, snapshot and donut; never real prices or real articles.
const DEMO_ETFS: [string, number, number, number][] = [
  ["SPY", 210, 0.1, 11], ["QQQ", 110, 0.15, 12], ["IWM", 120, 0.05, 13],
  ["GLD", 120, 0.07, 14], ["TLT", 120, -0.02, 15], ["BNO", 15, 0.03, 16],
  // SPEC-0007: the benchmark ETFs not already above (AGG, HYG and IEUR are demo holdings)
  ["IEMG", 50, 0.04, 17], ["EMB", 100, 0.01, 18], ["BIL", 91, 0.0, 19],
];
// SPEC-0007's risk-free rate: a made-up flat 3-month yield of 4 % on every weekday
const DGS3MO_OBSERVATIONS = demoCloses(4, 0, 20).map((p) => ({ series_id: "DGS3MO", observation_date: p.date, value: 4, as_of: "2026-11-29T03:00:00Z" }));
const QUOTE_TYPES: Record<string, [string, string | null]> = {
  VOO: ["ETF", "Large Blend"], MSFT: ["EQUITY", null], AGG: ["ETF", "Intermediate Core Bond"], IEUR: ["ETF", "Europe Stock"],
  EWJ: ["ETF", "Japan Stock"], JNJ: ["EQUITY", null], HYG: ["ETF", "High Yield Bond"],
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
  link: `https://example.test/news/${i + 1}`, title, publisher, category: "top news", source_id: "finnhub", kind: "news", image_url: null,
  published_at: new Date(Date.UTC(2026, 10, 29, 12) - i * 47 * 60_000).toISOString(),
}));

// SPEC-0008's screenshots: two made-up digests in the sectioned shape (sample text and numbers, newest first), one
// older bulleted digest that the site leaves out, and sample judgements of six headlines.
const tile = (id: string, name: string, value: string, change: string | null, extra: Record<string, unknown> = {}) => ({
  id, name, value, change,
  direction: change === null ? null : change.startsWith("+") ? "up" : change.startsWith("-") ? "down" : "flat",
  unusual: false, ...extra,
});
const sampleEngine = (closeDate: string) => ({
  close_date: closeDate,
  sections: {
    equities: [tile("SPY", "S&P 500 (SPY)", "602.15", "+0.42%"), tile("QQQ", "Nasdaq 100 (QQQ)", "521.30", "+0.61%"),
      tile("IWM", "Russell 2000 (IWM)", "231.04", "-0.35%")],
    rates_fx: [tile("DGS2", "2-Year Treasury", "3.60%", "-3 bp"), tile("DGS10", "10-Year Treasury", "4.12%", "-6 bp"),
      tile("2s10s", "US 2s10s Spread", "52 bp", "-3 bp"), tile("NBGGELUSD", "GEL per USD", "2.7012", "0.00%")],
    commodities: [tile("GLD", "Gold (GLD)", "245.60", "+1.85%", { unusual: true }), tile("BNO", "Brent Oil (BNO)", "29.85", "-2.93%")],
    macro: [
      { id: "CPIAUCSL", name: "US CPI", value: "2.9% YoY", change: null, direction: null, previous: "3.0% YoY", period: "2026-10-01", new: false },
      { id: "PAYEMS", name: "US Nonfarm Payrolls", value: "+119k", change: null, direction: null, previous: "+100k", period: "2026-11-01", new: true },
      { id: "UNRATE", name: "US Unemployment Rate", value: "4.50%", change: "+10 bp", direction: "up", previous: "4.40%", period: "2026-11-01", new: true },
    ],
  },
  vix: { level_text: "17.85", band: "normal" },
  breadth: { up: 7, down: 5, flat: 1, total: 13, text: "7 of 13 up" },
  sentiment: {
    counts: { Bullish: 3, Neutral: 1, Bearish: 2 }, total: 6, net: 17,
    top_bullish: [1, 5, 3].map((n) => ({ title: SAMPLE_HEADLINES[n - 1].title, link: `https://example.test/news/${n}`, confidence: 0.7 })),
    top_bearish: [4, 12].map((n) => ({ title: SAMPLE_HEADLINES[n - 1].title, link: `https://example.test/news/${n}`, confidence: 0.7 })),
  },
  causes: { n0000sample: { title: SAMPLE_HEADLINES[3].title, link: "https://example.test/news/4" } },
});
const SAMPLE_DIGESTS = [
  {
    id: 2, digest_date: "2026-11-30", created_at: "2026-11-30T02:40:00Z", model: "sample", status: "ok",
    body: {
      headline: "Sample digest: stocks edge up while yields ease before payrolls",
      sections: {
        equities: { text: "Sample text: the S&P 500 rose 0.42% and the Nasdaq 100 0.61%; small caps slipped 0.35%.", cause_id: null },
        rates_fx: { text: "Sample text: the 10-year yield fell 6 bp to 4.12%. The lari held at 2.7012.", cause_id: null },
        commodities: { text: "Sample text: gold rose 1.85%, an unusual move; Brent fell 2.93% on rising inventories.", cause_id: "n0000sample" },
        macro: { text: "Sample text: payrolls grew by 119k and unemployment rose to 4.50%, both new since the last digest.", cause_id: null },
      },
      watch_next: "Sample text: Friday's payrolls report and whether the 10-year holds near 4.12%.",
      engine: sampleEngine("2026-11-28"),
    },
  },
  {
    id: 1, digest_date: "2026-11-29", created_at: "2026-11-29T02:40:00Z", model: "sample", status: "ok",
    body: {
      headline: "Sample digest: a quiet session ahead of the holiday",
      sections: {
        equities: { text: "Sample text one.", cause_id: null },
        rates_fx: { text: "Sample text two.", cause_id: null },
        commodities: { text: "Sample text three.", cause_id: null },
        macro: { text: "Sample text four.", cause_id: null },
      },
      watch_next: "Sample text: next week's inflation data.",
      engine: sampleEngine("2026-11-27"),
    },
  },
  {
    // the first, bulleted shape (before 2026-12-11): never shown
    id: 0, digest_date: "2026-11-28", created_at: "2026-11-28T02:40:00Z", model: "sample", status: "ok",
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
  item_link: `https://example.test/news/${n}`, digest_id: 2, label, confidence: 0.7, assets: ["SPY"], reason,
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
].map(([source_id, publisher, title], i) => ({
  link: `https://example.test/radar/${i + 1}`, title, publisher, category: "Press release", source_id, kind: "radar", image_url: null,
  published_at: new Date(Date.UTC(2026, 10, 28, 12) - i * 5 * 3_600_000).toISOString(),
}));

const quotesOf = () =>
  DEMO_TICKERS.map(([ticker, name, , , cap]) => {
    const year1 = DEMO_OBSERVATIONS.filter((o) => o.series_id === ticker).slice(-252).map((o) => o.value);
    const [quote_type, category] = QUOTE_TYPES[ticker] ?? [null, null];
    return {
      series_id: ticker, as_of: "2026-11-29T03:00:00Z", name, market_cap: cap, low_52w: Math.min(...year1), high_52w: Math.max(...year1),
      quote_type, category,
    };
  });

const TABLES: Record<string, Record<string, unknown>[]> = {
  "core.series": [
    {
      id: DGS10.id, source_id: "fred", title: DGS10.title, short_title: DGS10.shortTitle, definition: DGS10.description,
      units: DGS10.units, unit_symbol: DGS10.unitSymbol, frequency: DGS10.frequency, transformation: "none",
      stale_after_business_days: 2, credit_line: DGS10.creditLine, source_url: DGS10.sourceUrl,
    },
    ...DEMO_TICKERS.map(([id, title]) => ({ id, source_id: "yahoo", title })),
    ...DEMO_ETFS.map(([id]) => ({
      id, source_id: "yahoo", title: `${id} (sample data)`, short_title: id, units: "US dollars", unit_symbol: "",
      frequency: "Daily, Close", stale_after_business_days: 9999, credit_line: "Sample prices for the browser checks",
    })),
  ],
  "core.sources": [
    { id: "fred", shareable: true },
    { id: "finnhub", name: "Finnhub", shareable: false },
    ...[["bis", "Bank for International Settlements"], ["fsb", "Financial Stability Board"], ["ecb", "European Central Bank"],
      ["eba", "European Banking Authority"], ["fed", "Federal Reserve Board"], ["boe", "Bank of England"]].map(([id, name]) => ({ id, name, shareable: false })),
  ],
  "core.run_status": [{ source_id: "fred", result: "success" }],
  "markets.observations_latest": [...OBSERVATIONS, ...DEMO_OBSERVATIONS, ...ETF_OBSERVATIONS, ...DGS3MO_OBSERVATIONS],
  "markets.feed_items": [...SAMPLE_HEADLINES, ...SAMPLE_RADAR],
  "markets.digests": SAMPLE_DIGESTS,
  "markets.news_sentiment": SAMPLE_SENTIMENT,
  "markets.quotes_latest": quotesOf(),
  // SPEC-0006: General holds the seven demo tickers, a second sample list holds two of them
  "portfolio.watchlists": [
    { id: DEMO_GENERAL, name: "General", is_default: true },
    { id: DEMO_SECOND, name: "Big tech (sample)", is_default: false },
  ],
  "portfolio.watchlist": [
    ...["VOO", "MSFT", "JNJ", "IEUR", "EWJ", "AGG", "HYG"].map((symbol, i) => ({ watchlist_id: DEMO_GENERAL, symbol, added_at: `2026-11-0${i + 1}T00:00:00Z` })),
    ...["MSFT", "VOO"].map((symbol, i) => ({ watchlist_id: DEMO_SECOND, symbol, added_at: `2026-12-0${i + 1}T00:00:00Z` })),
  ],
  "portfolio.portfolios": [{ id: DEMO_PORTFOLIO, name: "Demo portfolio (sample data)" }],
  "portfolio.lots": DEMO_LOTS,
  // SPEC-0007: no class overrides; sample targets that add up to 100 %
  "portfolio.asset_classes": [],
  "portfolio.targets": [
    ["us_equity", 55], ["us_ig_bonds", 20], ["europe_equity", 15], ["em_equity", 5], ["cash", 5],
  ].map(([asset_class, target_pct]) => ({ portfolio_id: DEMO_PORTFOLIO, asset_class, target_pct })),
};

const NOT_FILTERS = new Set(["select", "order", "offset", "limit"]);

/** PostgREST's eq., in.(…) and gte. filters, the only ones the site sends; a column a row lacks never filters it. */
function filtered(rows: Record<string, unknown>[], params: URLSearchParams): Record<string, unknown>[] {
  let out = rows;
  for (const [column, spec] of params) {
    if (NOT_FILTERS.has(column)) continue;
    const [op, ...rest] = spec.split(".");
    const arg = rest.join(".");
    const keep = (v: unknown) => {
      if (v === undefined) return true;
      if (op === "eq") return String(v) === arg;
      if (op === "in") return arg.replace(/^\(|\)$/g, "").split(",").map((x) => x.replace(/^"|"$/g, "")).includes(String(v));
      if (op === "gte") return String(v) >= arg;
      return true;
    };
    out = out.filter((r) => keep(r[column]));
  }
  return out;
}

function send(req: IncomingMessage, res: ServerResponse, status: number, body?: unknown) {
  res.writeHead(status, {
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

async function handle(req: IncomingMessage, res: ServerResponse) {
  const url = new URL(req.url ?? "/", FAKE_URL);
  if (req.method === "OPTIONS") return send(req, res, 204);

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

  if (url.pathname === "/rest/v1/rpc/app_role") return authorized(req) ? send(req, res, 200, "owner") : send(req, res, 200, null);

  const table = /^\/rest\/v1\/(\w+)$/.exec(url.pathname)?.[1];
  const schema = String(req.headers["accept-profile"] ?? "public");
  const all = table ? TABLES[`${schema}.${table}`] : undefined;
  const rows = all ? filtered(all, url.searchParams) : undefined;
  if (req.method === "GET" && rows) {
    if (!authorized(req)) return send(req, res, 401, { code: "42501", message: "permission denied" });
    const offset = Number(url.searchParams.get("offset") ?? 0);
    const limit = Number(url.searchParams.get("limit") ?? rows.length);
    const page = rows.slice(offset, offset + limit);
    if (String(req.headers.accept ?? "").includes("vnd.pgrst.object")) {
      return page.length === 1 ? send(req, res, 200, page[0]) : send(req, res, 406, { code: "PGRST116", message: "not one row" });
    }
    return send(req, res, 200, page);
  }
  send(req, res, 404, { message: `the fake Supabase does not answer ${req.method} ${url.pathname}` });
}

export function startFakeSupabase(): Promise<Server> {
  const server = createServer((req, res) => {
    handle(req, res).catch(() => send(req, res, 500, { message: "fake failed" }));
  });
  return new Promise((resolve) => server.listen(FAKE_PORT, "127.0.0.1", () => resolve(server)));
}
