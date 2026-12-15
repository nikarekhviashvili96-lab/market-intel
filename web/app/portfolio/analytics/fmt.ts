// D-064: the Analytics tab's number formats. Inputs are fractions (0.012 = 1.2 %); anything not finite shows "—".
import type { Composition } from "@/lib/wm/analytics";

import { MINUS } from "@/lib/format";

const minus = (v: number) => (v < 0 ? MINUS : "");

/** 0.0123 → "1.23%"; −0.05 → "−5.00%". */
export const pct = (v: number | null | undefined, digits = 2) =>
  v !== null && v !== undefined && Number.isFinite(v) ? `${minus(v)}${Math.abs(v * 100).toFixed(digits)}%` : "—";

/** With a sign: "+1.23%". */
export const signedPctOf = (v: number | null | undefined, digits = 2) =>
  v !== null && v !== undefined && Number.isFinite(v) ? `${v > 0 ? "+" : ""}${pct(v, digits)}` : "—";

/** A difference of two fractions in percentage points: "+1.20 pp". */
export const pp = (v: number | null | undefined, digits = 2) =>
  v !== null && v !== undefined && Number.isFinite(v) ? `${v > 0 ? "+" : minus(v)}${Math.abs(v * 100).toFixed(digits)} pp` : "—";

/** A plain number: 1.234 → "1.23". */
export const num = (v: number | null | undefined, digits = 2) =>
  v !== null && v !== undefined && Number.isFinite(v) ? `${minus(v)}${Math.abs(v).toFixed(digits)}` : "—";

export const signedNum = (v: number | null | undefined, digits = 2) =>
  v !== null && v !== undefined && Number.isFinite(v) ? `${v > 0 ? "+" : ""}${num(v, digits)}` : "—";

/** "SPY 60% · AGG 40%". */
export const compositionText = (c: Composition) => c.map((x) => `${x.etf} ${x.weight.toFixed(0)}%`).join(" · ");
