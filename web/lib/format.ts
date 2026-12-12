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

/** A registry frequency ("Monthly", "Daily, Close", "Per decision") reduced to the one word the site formats by. */
export function periodOf(frequency: string): "daily" | "monthly" | "quarterly" | "annual" | "decision" | "other" {
  const f = frequency.split(",")[0].trim().toLowerCase();
  if (f === "daily" || f === "monthly" || f === "quarterly" || f === "annual") return f;
  return f === "per decision" ? "decision" : "other";
}

/** The date of an observation as its period: a monthly figure "Oct 2026", a quarterly one "Q3 2026", else the day. */
export function formatPeriod(isoDate: string, frequency: string): string {
  const period = periodOf(frequency);
  if (period === "monthly") return formatAxisDate(isoDate);
  if (period === "annual") return isoDate.slice(0, 4); // SPEC-0012: Geostat's annual unemployment rate
  if (period === "quarterly") {
    const [y, m] = isoDate.split("-").map(Number);
    return `Q${Math.floor((m - 1) / 3) + 1} ${y}`;
  }
  return formatDate(isoDate);
}

/** Decimal places an axis needs so that every tick reads the same way and none carries a needless zero: 0–4. */
export function tickDigits(ticks: number[]): number {
  let digits = 0;
  for (const t of ticks) {
    while (digits < 4 && Math.abs(t * 10 ** digits - Math.round(t * 10 ** digits)) > 1e-6) digits++;
  }
  return digits;
}

/** An axis tick: [10, 15, 20], "%" → "10%", "15%", "20%"; [2.65, 2.7] → "2.65", "2.70". */
export function formatTick(value: number, unitSymbol: string, ticks: number[]): string {
  return formatValue(value, unitSymbol, tickDigits(ticks));
}

/** A change in percentage points, one decimal: 0.31 → "+0.3 pp", -0.04 → "0.0 pp" (never "-0.0"), null → "n/a". */
export function formatPp(value: number | null): string {
  if (value === null) return "n/a";
  const r = Math.round(value * 10) / 10;
  if (r === 0) return "0.0 pp";
  return `${r > 0 ? "+" : ""}${formatValue(r, "", 1)} pp`;
}

/** How long ago a moment was, the way a news list says it: "just now", "12m ago", "5h ago", "3d ago", else the
 * date ("Nov 2, 2026"). Both are ISO timestamps or Dates; a moment in the future counts as just now. */
export function timeAgo(when: string | Date, now: Date): string {
  const then = typeof when === "string" ? new Date(when) : when;
  const minutes = Math.floor((now.getTime() - then.getTime()) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return formatDate(then.toISOString().slice(0, 10));
}
