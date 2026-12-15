// SPEC-0007 REQ-701, SPEC-0010 REQ-1016: the asset classes, each with its USD-listed benchmark ETF, and a ticker's
// default class: a fixed list of well-known ETFs, then Yahoo's fund category, then a company's country, then the
// exchange suffix. The owner's override wins over the default. The same rows are markets.benchmark_etfs in the database
// (supabase/migrations/20261211000100_*, 20261213000100_*).

export const ASSET_CLASSES = [
  { key: "us_equity", label: "US equity", etf: "SPY" },
  { key: "us_ig_bonds", label: "US IG bonds", etf: "AGG" },
  { key: "us_high_yield", label: "US high yield", etf: "HYG" },
  { key: "europe_equity", label: "Europe equity", etf: "IEUR" },
  { key: "uk_equity", label: "UK equity", etf: "EWU" },
  { key: "dev_ex_us_equity", label: "Developed ex-US equity", etf: "EFA" },
  { key: "japan_equity", label: "Japan equity", etf: "EWJ" },
  { key: "em_equity", label: "EM equity", etf: "IEMG" },
  { key: "em_bonds", label: "EM bonds", etf: "EMB" },
  { key: "gold_commodities", label: "Gold / commodities", etf: "GLD" },
  { key: "cash", label: "Cash", etf: "BIL" },
] as const;

export type AssetClass = (typeof ASSET_CLASSES)[number]["key"];
export const CLASS_KEYS: readonly AssetClass[] = ASSET_CLASSES.map((c) => c.key);
export const BENCHMARK_ETFS: readonly string[] = ASSET_CLASSES.map((c) => c.etf);

export const isAssetClass = (v: unknown): v is AssetClass => typeof v === "string" && (CLASS_KEYS as readonly string[]).includes(v);
export const classInfo = (key: AssetClass) => ASSET_CLASSES.find((c) => c.key === key)!;

const KNOWN: Record<string, AssetClass> = {
  SPY: "us_equity", VOO: "us_equity", IVV: "us_equity", VTI: "us_equity", QQQ: "us_equity", IWM: "us_equity",
  AGG: "us_ig_bonds", BND: "us_ig_bonds", TLT: "us_ig_bonds", IEF: "us_ig_bonds", LQD: "us_ig_bonds", GOVT: "us_ig_bonds",
  HYG: "us_high_yield", JNK: "us_high_yield", USHY: "us_high_yield",
  IEUR: "europe_equity", VGK: "europe_equity", EZU: "europe_equity", FEZ: "europe_equity",
  EWU: "uk_equity", FLGB: "uk_equity", EFA: "dev_ex_us_equity", IEFA: "dev_ex_us_equity", VEA: "dev_ex_us_equity",
  EWJ: "japan_equity", DXJ: "japan_equity", BBJP: "japan_equity",
  IEMG: "em_equity", EEM: "em_equity", VWO: "em_equity",
  EMB: "em_bonds", VWOB: "em_bonds", PCY: "em_bonds",
  GLD: "gold_commodities", IAU: "gold_commodities", SLV: "gold_commodities", BNO: "gold_commodities", DBC: "gold_commodities",
  USO: "gold_commodities", PDBC: "gold_commodities",
  BIL: "cash", SGOV: "cash", SHV: "cash", USFR: "cash",
  // SPEC-0016 REQ-1652: the two Georgian banks are listed in London (Yahoo's country: United Kingdom) but their
  // business is in Georgia — emerging-market equity by default; the owner's own class still wins (classify)
  "TBCG.L": "em_equity", "BGEO.L": "em_equity",
};

// Yahoo exchange suffixes → class, when no country is known (an ETF or fund listed abroad)
const SUFFIX_RULES: [RegExp, AssetClass][] = [
  [/\.(L|IL)$/, "uk_equity"],
  [/\.T$/, "japan_equity"],
  [/\.(DE|F|PA|AS|MI|MC|SW|ST|CO|HE|OL|BR|LS|VI|IR)$/, "europe_equity"],
  [/\.(TO|V|AX|NZ|HK|SI|TA)$/, "dev_ex_us_equity"],
  [/\.(SS|SZ|NS|BO|SA|MX|JO|KS|KQ|TW|TWO|BK|JK|KL|IS|WA|PR|BD|SR|QA|AE|CA)$/, "em_equity"],
];

const EUROPE = new Set([
  "Austria", "Belgium", "Denmark", "Finland", "France", "Germany", "Ireland", "Italy", "Luxembourg", "Netherlands",
  "Norway", "Portugal", "Spain", "Sweden", "Switzerland",
]);
// MSCI developed markets outside the US, UK, Japan and Europe's list above
const OTHER_DEVELOPED = new Set(["Australia", "Canada", "Hong Kong", "Israel", "New Zealand", "Singapore"]);

/** A company's country → its class; null when Yahoo gave none. Any other country counts as emerging. */
export function classOfCountry(country: string | null): AssetClass | null {
  if (!country) return null;
  if (country === "United States") return "us_equity";
  if (country === "United Kingdom") return "uk_equity";
  if (country === "Japan") return "japan_equity";
  if (EUROPE.has(country)) return "europe_equity";
  if (OTHER_DEVELOPED.has(country)) return "dev_ex_us_equity";
  return "em_equity";
}

/** Category keywords, in order: the first match wins (high yield and EM bonds before plain bonds). */
const CATEGORY_RULES: [RegExp, AssetClass][] = [
  [/high yield/i, "us_high_yield"],
  [/emerging.*bond|em bond/i, "em_bonds"],
  [/ultrashort|money market|treasury bill|\bcash\b/i, "cash"],
  [/commodit|precious metal|gold|silver|energy limited/i, "gold_commodities"],
  [/emerging|china|india|latin america|diversified em/i, "em_equity"],
  [/japan/i, "japan_equity"],
  [/united kingdom|\buk\b/i, "uk_equity"],
  [/europe|eurozone|germany|switzerland/i, "europe_equity"],
  [/foreign large|foreign small|international|eafe|developed/i, "dev_ex_us_equity"],
  [/bond|treasury|government|corporate|muni|inflation|core plus|fixed income/i, "us_ig_bonds"],
];

export type DefaultClass = { assetClass: AssetClass; guessed: boolean };

/** A ticker's default class. `guessed` = nothing told us (no known ETF, no category, country or suffix rule): US equity
 *  by default. A stock's country (Yahoo's, e.g. SHEL.L → "United Kingdom") comes before its exchange suffix; the fixed
 *  list comes before both (TBCG.L and BGEO.L: emerging markets, REQ-1652). */
export function defaultClass(symbol: string, quoteType: string | null, category: string | null, country: string | null = null): DefaultClass {
  const known = KNOWN[symbol];
  if (known) return { assetClass: known, guessed: false };
  if (category) for (const [re, cls] of CATEGORY_RULES) if (re.test(category)) return { assetClass: cls, guessed: false };
  const byCountry = quoteType === "EQUITY" ? classOfCountry(country) : null;
  if (byCountry) return { assetClass: byCountry, guessed: false };
  for (const [re, cls] of SUFFIX_RULES) if (re.test(symbol)) return { assetClass: cls, guessed: false };
  if (quoteType === "EQUITY") return { assetClass: "us_equity", guessed: false };
  return { assetClass: "us_equity", guessed: true };
}

export type Classified = DefaultClass & { overridden: boolean };

/** The owner's override, else the default. */
export function classify(
  symbol: string,
  quoteType: string | null,
  category: string | null,
  override: string | undefined,
  country: string | null = null,
): Classified {
  if (isAssetClass(override)) return { assetClass: override, guessed: false, overridden: true };
  return { ...defaultClass(symbol, quoteType, category, country), overridden: false };
}
