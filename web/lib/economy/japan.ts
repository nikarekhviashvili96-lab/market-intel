// Japan's entry (SPEC-0024 §4.1): the IMF's consumer prices on a year; the call money rate (a market rate, not the Bank
// of Japan's target), monthly; the unemployment rate; real GDP on a year; yen per US dollar, quoted to two decimals;
// the 10-year government yield.
import { advancedEconomy, oneDecimal, onYear, stored } from "./advanced-economy";

export const JAPAN = advancedEconomy({
  slug: "japan",
  name: "Japan",
  inflation: { tile: stored("IMFCPIYOYJPN"), transform: "raw" },
  rate: { tile: stored("IRSTCI01JPM156N"), name: "Call money rate", average: false },
  unemployment: oneDecimal("LRHUTTTTJPM156S"),
  growth: onYear("JPNRGDPEXP"),
  // an entry's own digits win over the four decimals of an exchange rate
  currency: stored("DEXJPUS", 2),
  other: { tile: stored("IRLTLT01JPM156N") },
});
