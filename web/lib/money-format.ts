// en-US money and percentage formats for the Portfolio section (SPEC-0005), next to lib/format.ts's dates and values.

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 });
const compactUsd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 2 });
const qty = new Intl.NumberFormat("en-US", { maximumFractionDigits: 6 });
const pct1 = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** 1234.5 → "$1,234.50"; null → "—". */
export function money(v: number | null): string {
  return v === null ? "—" : usd.format(v);
}

const usd0 = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });

/** Whole dollars, for a projection that is not known to the cent (D-086): 5483912.07 → "$5,483,912"; null → "—". */
export function wholeMoney(v: number | null): string {
  if (v === null) return "—";
  const r = Math.round(v);
  return r < 0 ? `−${usd0.format(-r)}` : usd0.format(r);
}

/** A change: +$12.30 / −$4.00 / $0.00 (the sign is always shown, never "-$0.00"). */
export function signedMoney(v: number | null): string {
  if (v === null) return "—";
  const r = Math.round(v * 100) / 100;
  if (r === 0) return usd.format(0);
  return `${r > 0 ? "+" : "−"}${usd.format(Math.abs(r))}`;
}

/** +1.23% / −0.50% / 0.00%; null → "—". */
export function signedPct(v: number | null): string {
  if (v === null) return "—";
  const r = Math.round(v * 100) / 100;
  if (r === 0) return "0.00%";
  return `${r > 0 ? "+" : "−"}${pct1.format(Math.abs(r))}%`;
}

/** A weight: 12.3456 → "12.35%". */
export function weightPct(v: number | null): string {
  return v === null ? "—" : `${pct1.format(v)}%`;
}

/** Market cap: 3.66e12 → "$3.66T"; null → "" (blank, REQ-504). */
export function compactMoney(v: number | null): string {
  return v === null ? "" : compactUsd.format(v);
}

export function quantity(v: number): string {
  return qty.format(v);
}

/** A table cell's text: an empty one (a value Yahoo does not give) → "—", never blank (D-067). */
export function orDash(text: string | null | undefined): string {
  return text && text.trim() ? text : "—";
}

/** 1 up, −1 down, 0 flat (for the green / red / grey badge); null → null. */
export function signOf(v: number | null): 1 | 0 | -1 | null {
  if (v === null) return null;
  const r = Math.round(v * 100) / 100;
  return r > 0 ? 1 : r < 0 ? -1 : 0;
}
