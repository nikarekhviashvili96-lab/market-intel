// How the Companies pages write a stored number, a day and a report (SPEC-0026 REQ-2603, REQ-2616, REQ-2621). Formatting only: a
// stored value is rounded for the eye and given its unit, never combined with another one. The measures' names and definitions
// are not here: they come from the stored registry (companies.measure_definitions).
import { formatDate, formatValue, trueMinus } from "@/lib/format";

export type Unit = "money" | "percent" | "times" | "shares" | "rate";

const STEPS = [
  [1e12, "trn", "trillion"],
  [1e9, "bn", "billion"],
  [1e6, "M", "million"],
] as const;

/** An amount cut to its own size: at least two figures that say something; under a million it is written out whole, so that a small
 *  one never reads as zero. */
function sized(value: number): [text: string, short: string, long: string] {
  const size = Math.abs(value);
  // 999.7 million is written 1.00 billion, so the step is chosen after the rounding
  const step = STEPS.find(([unit]) => size >= unit * 0.9995);
  if (!step) return [formatValue(value, "", size > 0 && size < 1 ? 2 : 0), "", ""];
  const scaled = value / step[0];
  const digits = step[1] === "M" ? (size >= 9.95e6 ? 0 : 1) : Math.abs(scaled) >= 99.95 ? 1 : 2;
  return [formatValue(scaled, "", digits), step[1], step[2]];
}

/** In a table's cell: "10.24bn", "−720M", "450,000", "0". */
export function shortMoney(value: number): string {
  const [text, short] = sized(value);
  return `${text}${short}`;
}

/** Amounts of one row in one unit, that of the largest among them, cut as `sized` cuts one amount: "0.78bn" beside
 *  "−3.50bn". An amount that would read as zero in it keeps its own unit ("4.0M"). Null when the largest is under a million: then each is written out whole. */
export function oneUnit(values: readonly number[]): ((value: number) => string) | null {
  const top = Math.max(0, ...values.map(Math.abs));
  const step = STEPS.find(([unit]) => top >= unit * 0.9995);
  if (!step) return null;
  const digits = step[1] === "M" ? (top >= 9.95e6 ? 0 : 1) : top / step[0] >= 99.95 ? 1 : 2;
  return (value) => {
    const text = formatValue(value / step[0], "", digits);
    return value !== 0 && !/[1-9]/.test(text) ? shortMoney(value) : `${text}${step[1]}`;
  };
}

/** In a sentence: "$10.24 billion", "−$720 million". */
export function longMoney(value: number, currency: string | null = "USD"): string {
  const [text, , long] = sized(value);
  const [sign, number] = text.startsWith("−") ? ["−", text.slice(1)] : ["", text];
  return `${sign}${currency === "USD" ? "$" : `${currency} `}${number}${long && ` ${long}`}`;
}

const TENTHS = new Intl.NumberFormat("en-US", { style: "percent", minimumFractionDigits: 1, maximumFractionDigits: 1, signDisplay: "negative" });
/** A share in percent, rounded half up from the stored decimal itself and not from its product with 100, as Python writes it in
 *  ingest/companies/sentences.py: a sentence and the cell above it never differ. `rounded` is what the text says, as a number. */
export function exactPercent(fraction: number | string): { text: string; rounded: number } {
  const text = TENTHS.format(String(fraction) as `${number}`);
  return { text: trueMinus(text), rounded: Number(text.replace(/[,%]/g, "")) };
}
export const percent = (fraction: number): string => exactPercent(fraction).text;

export function short(value: number, unit: Unit): string {
  if (unit === "money") return shortMoney(value);
  if (unit === "percent" || unit === "rate") return percent(value);
  if (unit === "shares") return shortMoney(value);
  return formatValue(value, "×", Math.abs(value) >= 9.95 ? 1 : 2);
}

export function long(value: number, unit: Unit, currency: string | null): string {
  if (unit === "money") return longMoney(value, currency);
  if (unit === "shares") return `${longMoney(value).replace("$", "")} shares`;
  return unit === "times" ? `${formatValue(value, "", 2)} times` : short(value, unit);
}

/** The job writes days into its notes as 2026-06-30; a reader sees Jun 30, 2026. */
export const plainDays = (text: string): string => text.replace(/\b(\d{4}-\d{2}-\d{2})\b/g, (day) => formatDate(day));

export const upper = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);
export const lower = (text: string): string => text.charAt(0).toLowerCase() + text.slice(1);

/** The reasons of an empty cell (REQ-2615) in the few letters a narrow column has; the whole reason stands behind the row's name
 *  and is read out. tests/companies.test.tsx holds the list to REASONS of ingest/companies/measures.py. */
export const SHORT_REASONS: Record<string, string> = {
  "not reported by the company": "not reported",
  "not published by the company": "not published",
  "does not fit this kind of company": "does not fit",
  "audit check failed": "check failed",
  "not enough history": "too little history",
  "no stored price": "no stored price",
  "segments not available in structured data": "no segments",
  "no meaningful value, because it would divide by zero or by a loss": "no meaning",
};
/** A measure whose row is not stored at all: the definition is newer than the last reading. */
export const NOT_CALCULATED = "not calculated yet";
