// D-065 (owner's Batch 2) item 8: IPS-lite — the owner's limits for a portfolio (max volatility, max drawdown, a range
// per asset class) checked against the window's figures and today's class weights. Each limit is "ok", "near" (within
// 10 % of a volatility or drawdown limit, within 1 pp of a range's edge) or "breach". Stored per portfolio in
// portfolio.ips and portfolio.ips_ranges (owner-only). Pure functions, tested in web/tests/wm-batch2.test.ts.
import { CLASS_KEYS, type AssetClass } from "./classes";

export type IpsLimits = {
  /** Fractions (0.15 = 15 %); null = no limit. The drawdown limit is a positive loss (0.25 = a fall of 25 %). */
  maxVolatility: number | null;
  maxDrawdown: number | null;
  /** Per class, in % of the holdings' value. */
  ranges: Map<AssetClass, { min: number; max: number }>;
};
export const NO_LIMITS: IpsLimits = { maxVolatility: null, maxDrawdown: null, ranges: new Map() };

export type IpsState = "ok" | "near" | "breach";
export type IpsCheck = { key: string; label: string; value: number; limit: string; state: IpsState };
export type IpsStatus = { status: "unset" | "aligned" | "near" | "breach"; checks: IpsCheck[] };

/** How close to a limit counts as "near": 90 % of a volatility or drawdown limit, 1 pp inside a range. */
export const NEAR_SHARE = 0.9;
export const NEAR_PP = 1;

/**
 * The checks: volatility ≤ max; |max drawdown| ≤ max; min ≤ class weight ≤ max. `drawdown` is the window's depth
 * (negative); `weights` are % by class. A figure that is not finite is left out (never judged on a guess).
 */
export function checkIps(limits: IpsLimits, figures: { volatility: number; drawdown: number; weights: Map<string, number> }, labelOf: (c: AssetClass) => string): IpsStatus {
  const checks: IpsCheck[] = [];
  const cap = (key: string, label: string, value: number, max: number | null) => {
    if (max === null || !Number.isFinite(value)) return;
    const state: IpsState = value > max ? "breach" : value >= NEAR_SHARE * max ? "near" : "ok";
    checks.push({ key, label, value, limit: `≤ ${(max * 100).toFixed(1)}%`, state });
  };
  cap("volatility", "Volatility", figures.volatility, limits.maxVolatility);
  cap("drawdown", "Max drawdown", Math.abs(figures.drawdown), limits.maxDrawdown);
  for (const c of CLASS_KEYS) {
    const r = limits.ranges.get(c);
    if (!r) continue;
    const w = figures.weights.get(c) ?? 0;
    const state: IpsState = w < r.min - 1e-9 || w > r.max + 1e-9 ? "breach" : w - r.min < NEAR_PP || r.max - w < NEAR_PP ? "near" : "ok";
    checks.push({ key: c, label: labelOf(c), value: w / 100, limit: `${r.min}–${r.max}%`, state });
  }
  if (!checks.length) return { status: "unset", checks };
  const status = checks.some((c) => c.state === "breach") ? "breach" : checks.some((c) => c.state === "near") ? "near" : "aligned";
  return { status, checks };
}

/** A % field: blank → null; otherwise 0–100 with at most two decimals, or the message naming the field. */
function pctField(raw: string, label: string, min = 0): { ok: true; value: number | null } | { ok: false; message: string } {
  const t = raw.trim().replace(/%$/, "").trim();
  if (t === "") return { ok: true, value: null };
  const n = /^\d{1,3}(\.\d{1,2})?$/.test(t) ? Number(t) : NaN;
  if (!(n >= min && n <= 100)) return { ok: false, message: `${label}: a percentage from ${min} to 100, at most two decimals.` };
  return { ok: true, value: n };
}

/**
 * What the owner typed: "maxVolatility", "maxDrawdown" (% > 0) and per class "<class>_min" / "<class>_max" (blank pair =
 * no range; one blank side = 0 or 100). min ≤ max.
 */
export function checkIpsForm(read: (name: string) => string, labelOf: (c: AssetClass) => string): { ok: true; value: IpsLimits } | { ok: false; message: string } {
  const vol = pctField(read("maxVolatility"), "Max volatility", 0.01);
  if (!vol.ok) return vol;
  const dd = pctField(read("maxDrawdown"), "Max drawdown", 0.01);
  if (!dd.ok) return dd;
  const ranges = new Map<AssetClass, { min: number; max: number }>();
  for (const c of CLASS_KEYS) {
    const lo = pctField(read(`${c}_min`), `${labelOf(c)} minimum`);
    if (!lo.ok) return lo;
    const hi = pctField(read(`${c}_max`), `${labelOf(c)} maximum`);
    if (!hi.ok) return hi;
    if (lo.value === null && hi.value === null) continue;
    const min = lo.value ?? 0;
    const max = hi.value ?? 100;
    if (min > max) return { ok: false, message: `${labelOf(c)}: the minimum is above the maximum.` };
    ranges.set(c, { min, max });
  }
  return { ok: true, value: { maxVolatility: vol.value === null ? null : vol.value / 100, maxDrawdown: dd.value === null ? null : dd.value / 100, ranges } };
}
