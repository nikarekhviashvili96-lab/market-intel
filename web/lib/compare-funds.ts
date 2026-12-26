// The four funds of "How the markets compare" on the page Today (SPEC-0023 REQ-2308), each with the word its line is
// named by. Read on the server only: they are series of a source that is not shareable, so no file the browser gets
// may name them (tests/client-no-owner-only-series.test.ts). The page hands the owner's chart what it draws.
export const COMPARE_FUNDS = [
  { id: "SPY", word: "US stocks" },
  { id: "GLD", word: "Gold" },
  { id: "TLT", word: "Bonds" },
  { id: "BNO", word: "Oil" },
] as const;
