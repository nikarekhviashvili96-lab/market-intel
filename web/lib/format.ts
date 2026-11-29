// en-US formatting for every date and number the product shows (REQ-009). Dates are calendar dates
// ("YYYY-MM-DD") and are formatted in UTC so the machine's time zone can never shift the day.

const dateFormat = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});
const axisFormat = new Intl.DateTimeFormat("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
const valueFormats = new Map<number, Intl.NumberFormat>();
function valueFormat(digits: number): Intl.NumberFormat {
  let f = valueFormats.get(digits);
  if (!f) {
    f = new Intl.NumberFormat("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
    valueFormats.set(digits, f);
  }
  return f;
}

function toUtc(isoDate: string): Date {
  const [y, m, d] = isoDate.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

/** "2026-11-14" → "Nov 14, 2026" */
export function formatDate(isoDate: string): string {
  return dateFormat.format(toUtc(isoDate));
}

/** "2026-11-14" → "Nov 2026" */
export function formatAxisDate(isoDate: string): string {
  return axisFormat.format(toUtc(isoDate));
}

/** 4.1, "%" → "4.10%"; an exchange rate with 4 digits: 2.5911, "", 4 → "2.5911" */
export function formatValue(value: number, unitSymbol: string, digits = 2): string {
  return `${valueFormat(digits).format(value)}${unitSymbol}`;
}

/** Decimal places for a registry unit: an exchange rate ("… per US dollar") 4, everything else 2. */
export function digitsFor(units: string): number {
  return /\bper\b/i.test(units) ? 4 : 2;
}
