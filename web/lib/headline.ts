// How many decimals a figure shows, and the unit its change is written in (owner, 2026-11-29). A figure whose source
// publishes it as a one-decimal headline — Geostat's annual inflation, BLS's unemployment rate, and every percent
// change the site derives the way the agencies do (CPI and HICP year on year, GDP growth) — is shown to one decimal,
// exactly as published, and changes in percentage points. Interest rates and yields keep two decimals and change in
// basis points; an exchange rate keeps four and changes in its own unit.
import { digitsFor } from "./format";

/** Series published as a one-decimal percentage. */
export const ONE_DECIMAL_SERIES = new Set(["GEOSTATCPIYOY", "UNRATE", "GEOSTATUNEMP", "GEOSTATGDPYOY"]);

export type ChangeUnit = "bp" | "pp" | "own";

export function headlineOf(seriesId: string, units: string, unitSymbol: string): { digits: number; change: ChangeUnit } {
  if (ONE_DECIMAL_SERIES.has(seriesId)) return { digits: 1, change: "pp" };
  if (unitSymbol === "%") return { digits: 2, change: "bp" };
  return { digits: digitsFor(units), change: "own" };
}
