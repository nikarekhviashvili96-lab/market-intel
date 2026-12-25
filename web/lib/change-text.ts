// How a change is written, for the server's tiles and for the series page in the browser. It is a file of its own so that
// the browser does not get lib/overview.ts with it, whose tile lists name series a viewer may not see.
import { formatValue, MINUS, periodOf } from "./format";

// The first change is against the observation before, named by the series' frequency (a monthly CPI has no "1D").
export const PERIOD: Record<string, string> = { daily: "1D", monthly: "1M", quarterly: "1Q", annual: "vs prior year:", decision: "vs prior decision:" };

/** The label of the first change for a registry frequency. */
export function priorLabel(frequency: string): string {
  return PERIOD[periodOf(frequency)] ?? "Prior";
}

/** The sign a change is shown with, read from its text, so a change that rounds to zero is flat. */
export function signOf(text: string): 1 | 0 | -1 | null {
  if (text === "n/a") return null;
  if (text.startsWith("+")) return 1;
  return text.startsWith("-") || text.startsWith(MINUS) ? -1 : 0;
}

/** A signed value: 0.0006 → "+0.0006", a value that rounds to zero → "0.0000" (never "-0.0000"). */
export function signed(v: number, unit: string, digits: number): string {
  const t = formatValue(v, unit, digits);
  if (/^[-−]?0(\.0+)?\D*$/.test(t)) return t.replace(/^[-−]/, "");
  return `${v > 0 ? "+" : ""}${t}`;
}
