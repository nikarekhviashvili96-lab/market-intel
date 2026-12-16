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

export type MixSegment = { key: string; name: string; label: string; weight: number; slot: number };
/** How many segments of the benchmark bar get a colour of their own; the rest are one grey "Other" (DESIGN.md). */
export const MIX_SLOTS = 5;

/**
 * The benchmark bar's segments, coloured by the place a segment has in the bar and not by its asset class: the first
 * five get slots 0–4 (a colour each), and everything after them is one "Other" segment (slot −1, grey) whose label
 * names the ETFs in it — so no two segments ever share a colour (owner's decision, 2026-12-15).
 */
export function mixSegments(c: Composition): MixSegment[] {
  const own = c.slice(0, MIX_SLOTS).map((x, i) => ({ key: x.etf, name: x.etf, label: x.label, weight: x.weight, slot: i }));
  const rest = c.slice(MIX_SLOTS);
  if (!rest.length) return own;
  const other = { key: "other", name: "Other", label: rest.map((x) => x.etf).join(", "), weight: rest.reduce((a, x) => a + x.weight, 0), slot: -1 };
  return [...own, other];
}

/** "SPY 60% · AGG 40%". */
export const compositionText = (c: Composition) => c.map((x) => `${x.etf} ${x.weight.toFixed(0)}%`).join(" · ");
