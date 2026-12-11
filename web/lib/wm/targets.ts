// SPEC-0007 REQ-706 panel 4: the rebalancer's targets — checking what the owner typed, and the drift table.
import { CLASS_KEYS, type AssetClass } from "./classes";

export type Checked = { ok: true; value: Map<AssetClass, number> } | { ok: false; message: string };

/** One field per class, a percentage 0–100 (blank = 0). Any other text is refused, naming the field's class. */
export function checkTargets(read: (key: AssetClass) => string, labelOf: (key: AssetClass) => string): Checked {
  const value = new Map<AssetClass, number>();
  for (const key of CLASS_KEYS) {
    const raw = read(key).trim().replace(/%$/, "").trim();
    if (raw === "") {
      value.set(key, 0);
      continue;
    }
    const n = /^\d{1,3}(\.\d{1,2})?$/.test(raw) ? Number(raw) : NaN;
    if (!(n >= 0 && n <= 100)) return { ok: false, message: `${labelOf(key)}: a percentage from 0 to 100, at most two decimals.` };
    value.set(key, n);
  }
  return { ok: true, value };
}

export const targetsTotal = (targets: Map<string, number>): number => [...targets.values()].reduce((a, v) => a + v, 0);

/** Targets that do not add up to 100 % (within half a basis point) are flagged. */
export const targetsOff = (targets: Map<string, number>): boolean => targets.size > 0 && Math.abs(targetsTotal(targets) - 100) > 0.005;

export type DriftRow = { assetClass: AssetClass; label: string; current: number; target: number | null; drift: number | null };

/** Current vs target per class; drift = current − target (percentage points), null while no target is saved. */
export function driftTable(current: { assetClass: AssetClass; label: string; weight: number }[], targets: Map<string, number>): DriftRow[] {
  return current.map((c) => {
    const target = targets.has(c.assetClass) ? targets.get(c.assetClass)! : null;
    return { assetClass: c.assetClass, label: c.label, current: c.weight, target, drift: target === null ? null : c.weight - target };
  });
}
