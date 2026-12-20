// What the owner types for a sale, checked before anything is saved (SPEC-0015 REQ-1510; PLAN-0003 T22). Pure:
// web/tests/sale-input.test.ts. The database checks the same rules again (positive numbers, no future date) and one
// more that only it can decide: the quantity held on the sale date (REQ-1501) — its refusal reaches the form in the
// database's own words through lib/check-message.ts.
import type { Checked } from "./lot-input";

export type SaleInput = { symbol: string; quantity: number; salePrice: number; saleDate: string };

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
// a ticker as the registry holds it: letters, digits and the marks Yahoo uses (BGEO.L, BRK-B, ^GSPC, EURUSD=X)
const SYMBOL_RE = /^[A-Z0-9^][A-Z0-9.\-=^]{0,19}$/;
const MAX = 1e12;

function positive(text: string, what: string): Checked<number> {
  const clean = text.replace(/[,\s$]/g, "");
  const n = clean === "" ? NaN : Number(clean);
  if (!Number.isFinite(n) || n <= 0) return { ok: false, message: `${what} must be a number above 0.` };
  if (n > MAX) return { ok: false, message: `${what} is too large.` };
  return { ok: true, value: n };
}

/** `today` is "YYYY-MM-DD" (the server's UTC date): a sale date after it is refused. */
export function checkSale(symbol: string, quantity: string, salePrice: string, saleDate: string, today: string): Checked<SaleInput> {
  const s = symbol.trim().toUpperCase();
  if (!SYMBOL_RE.test(s)) return { ok: false, message: "Choose the holding to sell." };
  const q = positive(quantity, "Quantity");
  if (!q.ok) return q;
  const p = positive(salePrice, "Sale price");
  if (!p.ok) return p;
  const d = saleDate.trim();
  const parsed = DATE_RE.test(d) ? new Date(`${d}T00:00:00Z`) : null;
  if (!parsed || Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== d) {
    return { ok: false, message: "Sale date must be a date (YYYY-MM-DD)." };
  }
  if (d < "1970-01-01") return { ok: false, message: "Sale date is too early." };
  if (d > today) return { ok: false, message: "Sale date cannot be in the future." };
  return { ok: true, value: { symbol: s, quantity: q.value, salePrice: p.value, saleDate: d } };
}

/** The line under the form's date: what is held on that date, in that date's shares (lib/wm/basis.ts `heldOn`). */
export function heldLine(held: number | null, quantityText: (n: number) => string): string {
  if (held === null) return "The quantity held on that date cannot be counted yet: split data for this ticker is not loaded.";
  return `You hold ${quantityText(held)} on that date`;
}
