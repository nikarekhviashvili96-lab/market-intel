// What a series' own page takes from the countries' entries: how many decimals an exchange rate has (its central bank may
// publish it with two), and whether the series is one of forecasts. Read on the server and handed to the browser as plain values: the entries name series a viewer may not see, so neither
// they nor this file may be imported by a file of the browser's (PLAN-0010, security review S1).
import { digitsFor } from "@/lib/format";
import { COUNTRIES } from "./countries";

const DIGITS = new Map([
  // a series an entry lists in its exchange-rate card is an exchange rate by that, not by a word in its unit: four
  // decimals unless the entry says otherwise
  ...COUNTRIES.flatMap((c) => c.exchangeRates?.tiles ?? []).map((t) => [t.base, digitsFor("", true)] as const),
  ...COUNTRIES.flatMap((c) => [...c.keyFigures.tiles, ...(c.exchangeRates?.tiles ?? [])]).flatMap((t) => (t.kind === "series" && t.digits !== undefined ? [[t.base, t.digits] as const] : [])),
]);

/** undefined: no entry says, and lib/headline.ts decides from the unit. */
export const rateDigitsOf = (seriesId: string): number | undefined => DIGITS.get(seriesId);

const FORECASTS = new Set(COUNTRIES.flatMap((c) => [...c.indicators, ...c.more]).flatMap((g) => g.tiles).flatMap((t) => (t.kind === "forecast" ? [t.base] : [])));

/** Whether a series holds forecasts only (ADR-0113 decision 4): a country's entry draws it as one. */
export const isForecast = (seriesId: string): boolean => FORECASTS.has(seriesId);
