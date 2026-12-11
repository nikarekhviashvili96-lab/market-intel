// SPEC-0007 REQ-701: the eight asset classes, each with its benchmark ETF, and a ticker's default class from Yahoo's
// quote type and fund category (a fixed list of well-known ETFs first). The owner's override wins over the default.
// The same eight rows are markets.benchmark_etfs in the database (supabase/migrations/20261211000100_*).

export const ASSET_CLASSES = [
  { key: "us_equity", label: "US equity", etf: "SPY" },
  { key: "us_ig_bonds", label: "US IG bonds", etf: "AGG" },
  { key: "us_high_yield", label: "US high yield", etf: "HYG" },
  { key: "europe_equity", label: "Europe equity", etf: "IEUR" },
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
  IEMG: "em_equity", EEM: "em_equity", VWO: "em_equity",
  EMB: "em_bonds", VWOB: "em_bonds", PCY: "em_bonds",
  GLD: "gold_commodities", IAU: "gold_commodities", SLV: "gold_commodities", BNO: "gold_commodities", DBC: "gold_commodities",
  USO: "gold_commodities", PDBC: "gold_commodities",
  BIL: "cash", SGOV: "cash", SHV: "cash", USFR: "cash",
};

// European exchange suffixes on Yahoo (.L London, .DE Xetra, .PA Paris, …)
const EUROPE_SUFFIX = /\.(L|DE|F|PA|AS|MI|MC|SW|ST|CO|HE|OL|BR|LS|VI|IR)$/;

/** Category keywords, in order: the first match wins (high yield and EM bonds before plain bonds). */
const CATEGORY_RULES: [RegExp, AssetClass][] = [
  [/high yield/i, "us_high_yield"],
  [/emerging.*bond|em bond/i, "em_bonds"],
  [/ultrashort|money market|treasury bill|\bcash\b/i, "cash"],
  [/commodit|precious metal|gold|silver|energy limited/i, "gold_commodities"],
  [/emerging|china|india|latin america|diversified em/i, "em_equity"],
  [/europe|eurozone|germany|united kingdom|switzerland/i, "europe_equity"],
  [/bond|treasury|government|corporate|muni|inflation|core plus|fixed income/i, "us_ig_bonds"],
];

export type DefaultClass = { assetClass: AssetClass; guessed: boolean };

/** A ticker's default class. `guessed` = nothing told us (no known ETF, no category rule): US equity by default. */
export function defaultClass(symbol: string, quoteType: string | null, category: string | null): DefaultClass {
  const known = KNOWN[symbol];
  if (known) return { assetClass: known, guessed: false };
  if (category) for (const [re, cls] of CATEGORY_RULES) if (re.test(category)) return { assetClass: cls, guessed: false };
  if (EUROPE_SUFFIX.test(symbol)) return { assetClass: "europe_equity", guessed: false };
  if (quoteType === "EQUITY") return { assetClass: "us_equity", guessed: false };
  return { assetClass: "us_equity", guessed: true };
}

export type Classified = DefaultClass & { overridden: boolean };

/** The owner's override, else the default. */
export function classify(symbol: string, quoteType: string | null, category: string | null, override: string | undefined): Classified {
  if (isAssetClass(override)) return { assetClass: override, guessed: false, overridden: true };
  return { ...defaultClass(symbol, quoteType, category), overridden: false };
}
