// How the company page writes its figures (SPEC-0011): every missing figure is "—", never a guess; money in the
// listing's currency with its symbol or code (lib/fx.ts), large amounts compact (£5.39B). Tested in
// web/tests/company-format.test.ts.
import { trueMinus } from "../format";
import { compactLocal, localMoney } from "../fx";

export const DASH = "—";

/** £5.39B / CHF 1.2B; null → "—". */
export function compactMoneyIn(v: number | null, currency: string): string {
  return v === null ? DASH : compactLocal(v, currency) || DASH;
}

export function moneyIn(v: number | null, currency: string): string {
  return v === null ? DASH : localMoney(v, currency);
}

const compactNum = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 2 });
/** 128707 → "128.71K"; null → "—". */
export function compactNumber(v: number | null): string {
  return v === null ? DASH : trueMinus(compactNum.format(v));
}

const plain = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
export function wholeNumber(v: number | null): string {
  return v === null ? DASH : trueMinus(plain.format(v));
}

/** A ratio with two decimals (P/E, beta); null → "—". */
export function ratio(v: number | null): string {
  return v === null ? DASH : trueMinus(v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
}

/** A fraction as a percentage: 0.0306 → "3.06%"; null → "—". */
export function pctOf(v: number | null, digits = 2): string {
  return v === null ? DASH : `${trueMinus((v * 100).toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits }))}%`;
}

/** A signed fraction: +5.12% / −1.41% / 0.00%; null → "—". */
export function signedPctOf(v: number | null): string {
  if (v === null) return DASH;
  const r = Math.round(v * 10000) / 100;
  if (r === 0) return "0.00%";
  return `${r > 0 ? "+" : "−"}${Math.abs(r).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`;
}

const dateFmt = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
/** "2027-01-27" → "Jan 27, 2027"; null → "—". */
export function dateText(iso: string | null): string {
  return iso ? dateFmt.format(new Date(`${iso}T00:00:00Z`)) : DASH;
}

/** "Dec 11, 4:35 PM GMT" in the exchange's own time zone (UTC when unknown). */
export function asOfText(iso: string, timeZone: string | null): string {
  const at = new Date(iso);
  const fmt = (tz: string) =>
    new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: tz, timeZoneName: "short" }).format(at);
  try {
    return fmt(timeZone ?? "UTC");
  } catch {
    return fmt("UTC");
  }
}

/** A period's end as a label: "FY 2026-06" for a year, "Q 2026-09" for a quarter — the dates as the company reports. */
export function periodLabel(end: string, annual: boolean): string {
  const d = new Date(`${end}T00:00:00Z`);
  const month = d.toLocaleString("en-US", { month: "short", timeZone: "UTC" });
  return annual ? `FY ${month} ${d.getUTCFullYear()}` : `${month} ${d.getUTCFullYear()}`;
}

/** 1 → "+1" style sign of a change for the up/down badge; null → null. */
export function signOfChange(v: number | null): 1 | 0 | -1 | null {
  if (v === null) return null;
  const r = Math.round(v * 10000);
  return r > 0 ? 1 : r < 0 ? -1 : 0;
}

/** Where a ticker's company page is (SPEC-0011 REQ-1118): every page links a ticker here. */
export function companyHref(symbol: string): string {
  return `/company/${encodeURIComponent(symbol)}`;
}
