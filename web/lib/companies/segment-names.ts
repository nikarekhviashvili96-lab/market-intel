// Better names for the segments of ten companies. The companies' data files hold names without marks ("Sams Club US"); these are the
// names of the printed annual reports (read 2026-12-30: Apple's, Alphabet's, Tesla's and Procter & Gamble's on their investor sites,
// Amazon's, Meta's, Nvidia's and Boeing's as copies of the 10-K, Microsoft's and Walmart's on their own sites). A name that is not here
// is shown as the file gives it.
const NAMES: Record<string, Record<string, string>> = {
  AAPL: { "Rest Of Asia Pacific": "Rest of Asia Pacific" },
  AMZN: { "Amazon Web Services": "AWS" },
  BA: {
    "Defense Space And Security": "Defense, Space & Security",
    "Corporate Reconciling Items And Eliminations": "Unallocated items, eliminations and other",
  },
  GOOGL: {
    "All Other Segments": "Other Bets",
    "Corporate Non Segment": "Alphabet-level activities",
    "Revenue Not From Contract With Customer": "Hedging gains (losses)",
    "Gain Loss On Oil And Gas Hedging Activity": "Hedging gains (losses)",
  },
  META: { "Family Of Apps": "Family of Apps" },
  MSFT: { "Productivity And Business Processes": "Productivity and Business Processes" },
  NVDA: { "Compute And Networking": "Compute & Networking" },
  PG: { "Fabric Home Care": "Fabric & Home Care", "Baby Feminine Family Care": "Baby, Feminine & Family Care" },
  TSLA: { "Energy Generation And Storage": "Energy generation and storage" },
  WMT: {
    "Walmart US": "Walmart U.S.",
    "Sams Club US": "Sam’s Club U.S.",
    "Corporate And Reconciling Items": "Corporate and support",
    "Other Income": "Corporate and support, other income",
  },
};
/** Alphabet has two tickers. */
NAMES.GOOG = NAMES.GOOGL;
/** The standard names of the file that any company may use for what stands outside its segments. */
const COMMON: Record<string, string> = { "Corporate Non Segment": "Corporate", "Intersegment Elimination": "Sales between segments" };

export function segmentName(ticker: string | null, name: string): string {
  const own = ticker && Object.hasOwn(NAMES, ticker) ? NAMES[ticker] : {};
  return Object.hasOwn(own, name) ? own[name] : Object.hasOwn(COMMON, name) ? COMMON[name] : name;
}
