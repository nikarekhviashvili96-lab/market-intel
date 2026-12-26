// The United Kingdom's entry (SPEC-0024 §4.1): the IMF's consumer prices on a year; SONIA, the sterling overnight rate
// (not Bank Rate); the unemployment rate; real GDP on a year; US dollars per pound; the 10-year government yield.
import { advancedEconomy, oneDecimal, onYear, stored } from "./advanced-economy";

export const UNITED_KINGDOM = advancedEconomy({
  slug: "united-kingdom",
  name: "United Kingdom",
  inflation: { tile: stored("IMFCPIYOYGBR"), transform: "raw" },
  rate: { tile: { ...stored("IUDSOIA"), suffix: "sterling overnight rate" }, name: "SONIA", average: true },
  unemployment: oneDecimal("LRHUTTTTGBM156S"),
  growth: onYear("NGDPRSAXDCGBQ"),
  currency: stored("DEXUSUK"),
  other: { tile: stored("IRLTLT01GBM156N") },
});
