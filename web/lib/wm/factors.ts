// D-065 (owner's Batch 2) item 9: factor exposure — the Fama–French 3- and 5-factor regressions of the portfolio's
// monthly excess returns, on the monthly factors of Kenneth R. French's data library (docs/domain/fama-french-factors.md).
//   Rp − RF = α + βm (Mkt − RF) + s SMB + h HML [+ r RMW + c CMA] + ε, ordinary least squares.
// Reading the library's zipped CSV, the regression and the result are pure functions here (tested in
// web/tests/wm-batch2.test.ts); the download and its cache are lib/wm/french.ts (server only).
import { inflateRawSync } from "node:zlib";

export type FactorMonth = { month: string; values: Record<string, number> };

/**
 * The first table of a French CSV — the monthly one: a header line ",Mkt-RF,SMB,…" then "YYYYMM, v, v, …" rows (in %),
 * up to the first line that is not such a row. Values are returned as fractions (÷ 100). Annual tables are skipped.
 */
export function parseFrenchCsv(text: string): FactorMonth[] {
  const lines = text.split(/\r?\n/);
  const h = lines.findIndex((l) => /^\s*,\s*Mkt-RF\s*,/i.test(l));
  if (h < 0) return [];
  const names = lines[h].split(",").slice(1).map((s) => s.trim());
  const out: FactorMonth[] = [];
  for (let i = h + 1; i < lines.length; i++) {
    const cells = lines[i].split(",").map((s) => s.trim());
    if (!/^\d{6}$/.test(cells[0] ?? "")) break;
    const values: Record<string, number> = {};
    let ok = cells.length === names.length + 1;
    names.forEach((n, k) => {
      const v = Number(cells[k + 1]);
      if (!Number.isFinite(v) || v <= -99.99) ok = false; // the library writes -99.99 for a missing value
      values[n] = v / 100;
    });
    if (ok) out.push({ month: `${cells[0].slice(0, 4)}-${cells[0].slice(4)}`, values });
  }
  return out;
}

/** The first file of a zip archive as text (stored or deflated), read through its central directory; null otherwise. */
export function unzipFirst(buf: Uint8Array): string | null {
  const v = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 65535); i--) {
    if (v.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) return null;
  const cd = v.getUint32(eocd + 16, true);
  if (cd + 46 > buf.length || v.getUint32(cd, true) !== 0x02014b50) return null;
  const method = v.getUint16(cd + 10, true);
  const size = v.getUint32(cd + 20, true);
  const local = v.getUint32(cd + 42, true);
  if (local + 30 > buf.length || v.getUint32(local, true) !== 0x04034b50) return null;
  const start = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
  if (start + size > buf.length) return null;
  const data = buf.subarray(start, start + size);
  try {
    const raw = method === 0 ? data : method === 8 ? inflateRawSync(data) : null;
    return raw ? new TextDecoder("latin1").decode(raw) : null;
  } catch {
    return null;
  }
}

export type Ols = {
  /** Intercept first, then one per regressor. */
  coef: number[];
  /** Standard errors and t-statistics, same order (NaN with no degrees of freedom left). */
  se: number[];
  t: number[];
  r2: number;
  n: number;
};

/** Solve A x = b by Gaussian elimination with partial pivoting; null when A is singular. */
function solve(a: number[][], b: number[]): number[] | null {
  const n = b.length;
  const m = a.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(m[r][c]) > Math.abs(m[p][c])) p = r;
    if (Math.abs(m[p][c]) < 1e-14) return null;
    [m[c], m[p]] = [m[p], m[c]];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = m[r][c] / m[c][c];
      for (let k = c; k <= n; k++) m[r][k] -= f * m[c][k];
    }
  }
  return m.map((row, i) => row[n] / row[i]);
}

/** Inverse of a small symmetric matrix (column by column through `solve`). */
function inverse(a: number[][]): number[][] | null {
  const n = a.length;
  const cols: number[][] = [];
  for (let j = 0; j < n; j++) {
    const x = solve(a, a.map((_, i) => (i === j ? 1 : 0)));
    if (!x) return null;
    cols.push(x);
  }
  return a.map((_, i) => cols.map((c) => c[i]));
}

/** Ordinary least squares of y on the columns of `x` plus an intercept: β = (XᵀX)⁻¹ Xᵀy, se from s² (XᵀX)⁻¹, s² = SSR / (n − k). */
export function ols(y: readonly number[], x: readonly (readonly number[])[]): Ols | null {
  const n = y.length;
  const k = x.length + 1;
  if (n < k) return null;
  const row = (i: number) => [1, ...x.map((col) => col[i])];
  const xtx = Array.from({ length: k }, () => new Array<number>(k).fill(0));
  const xty = new Array<number>(k).fill(0);
  for (let i = 0; i < n; i++) {
    const r = row(i);
    for (let a = 0; a < k; a++) {
      xty[a] += r[a] * y[i];
      for (let b = 0; b < k; b++) xtx[a][b] += r[a] * r[b];
    }
  }
  const inv = inverse(xtx);
  if (!inv) return null;
  const coef = inv.map((r) => r.reduce((a, v, j) => a + v * xty[j], 0));
  const my = y.reduce((a, v) => a + v, 0) / n;
  let ssr = 0;
  let sst = 0;
  for (let i = 0; i < n; i++) {
    const fit = row(i).reduce((a, v, j) => a + v * coef[j], 0);
    ssr += (y[i] - fit) ** 2;
    sst += (y[i] - my) ** 2;
  }
  const dof = n - k;
  const s2 = dof > 0 ? ssr / dof : NaN;
  const se = inv.map((r, j) => Math.sqrt(s2 * r[j]));
  return { coef, se, t: coef.map((c, j) => c / se[j]), r2: sst > 0 ? 1 - ssr / sst : NaN, n };
}

export const FF3 = ["Mkt-RF", "SMB", "HML"] as const;
export const FF5 = ["Mkt-RF", "SMB", "HML", "RMW", "CMA"] as const;

export type FactorResult = {
  model: "FF3" | "FF5";
  factors: string[];
  /** Monthly α (intercept) and its annual form (1 + α)^12 − 1. */
  alphaMonthly: number;
  alphaAnnual: number;
  alphaT: number;
  loadings: { factor: string; beta: number; t: number }[];
  r2: number;
  months: number;
  first: string;
  last: string;
};

/**
 * The regression of (Rp − RF) on the model's factors over the months both have. `portfolio` are whole calendar months
 * ("YYYY-MM", fractions). Null with fewer months than factors + 3.
 */
export function factorExposure(portfolio: readonly { month: string; ret: number }[], factors: readonly FactorMonth[], model: "FF3" | "FF5"): FactorResult | null {
  const names: readonly string[] = model === "FF3" ? FF3 : FF5;
  const by = new Map(factors.map((f) => [f.month, f.values]));
  const rows = portfolio.flatMap((p) => {
    const f = by.get(p.month);
    return f && names.every((n) => n in f) && "RF" in f ? [{ month: p.month, y: p.ret - f.RF, x: names.map((n) => f[n]) }] : [];
  });
  if (rows.length < names.length + 3) return null;
  const fit = ols(rows.map((r) => r.y), names.map((_, j) => rows.map((r) => r.x[j])));
  if (!fit) return null;
  return {
    model,
    factors: [...names],
    alphaMonthly: fit.coef[0],
    alphaAnnual: (1 + fit.coef[0]) ** 12 - 1,
    alphaT: fit.t[0],
    loadings: names.map((factor, j) => ({ factor, beta: fit.coef[j + 1], t: fit.t[j + 1] })),
    r2: fit.r2,
    months: rows.length,
    first: rows[0].month,
    last: rows[rows.length - 1].month,
  };
}
