// What the owner types for a lot or a portfolio name, checked before anything is saved (SPEC-0005 REQ-505). Pure:
// web/tests/lot-input.test.ts. The database checks the same rules again (positive numbers, no future date).

export type LotInput = { quantity: number; buyPrice: number; buyDate: string };
export type Checked<T> = { ok: true; value: T } | { ok: false; message: string };

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX = 1e12;

function positive(text: string, what: string): Checked<number> {
  const clean = text.replace(/[,\s$]/g, "");
  const n = clean === "" ? NaN : Number(clean);
  if (!Number.isFinite(n) || n <= 0) return { ok: false, message: `${what} must be a number above 0.` };
  if (n > MAX) return { ok: false, message: `${what} is too large.` };
  return { ok: true, value: n };
}

/** `today` is "YYYY-MM-DD" (the server's UTC date): a buy date after it is refused. */
export function checkLot(quantity: string, buyPrice: string, buyDate: string, today: string): Checked<LotInput> {
  const q = positive(quantity, "Quantity");
  if (!q.ok) return q;
  const p = positive(buyPrice, "Buy price");
  if (!p.ok) return p;
  const d = buyDate.trim();
  const parsed = DATE_RE.test(d) ? new Date(`${d}T00:00:00Z`) : null;
  if (!parsed || Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== d) {
    return { ok: false, message: "Buy date must be a date (YYYY-MM-DD)." };
  }
  if (d < "1970-01-01") return { ok: false, message: "Buy date is too early." };
  if (d > today) return { ok: false, message: "Buy date cannot be in the future." };
  return { ok: true, value: { quantity: q.value, buyPrice: p.value, buyDate: d } };
}

export function checkPortfolioName(name: string): Checked<string> {
  const clean = name.trim().replace(/\s+/g, " ");
  if (!clean) return { ok: false, message: "Give the portfolio a name." };
  if (clean.length > 60) return { ok: false, message: "A portfolio name has at most 60 characters." };
  return { ok: true, value: clean };
}
