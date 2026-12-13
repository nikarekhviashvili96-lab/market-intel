"use client";

// D-064 item 8: the Planning Monte Carlo (lib/wm/planning.ts) — starting amount, monthly contribution and withdrawal,
// horizon, inflation (real values), a target and its probability; returns bootstrapped from the portfolio's own
// monthly history or drawn from the owner's μ / σ. A fixed seed; runs in the owner's browser. Replaces the two sliders.
import { useMemo, useState } from "react";
import { useUrlChoice } from "@/lib/use-url-state";
import { Area, CartesianGrid, ComposedChart, Line, ReferenceLine, Tooltip, XAxis, YAxis } from "recharts";
import { ChartContainer, ChartLegendContent, type ChartConfig } from "@/components/ui/chart";
import { compactMoney, money } from "@/lib/money-format";
import { PLAN_PATHS, simulatePlan, type Band } from "@/lib/wm/planning";
import { Field, inputClass } from "../ui";
import { pct } from "./fmt";

const SAMPLES = 12;
const CONFIG: ChartConfig = {
  outer: { label: "P5–P95", color: "var(--chart-1)" },
  inner: { label: "P25–P75", color: "var(--chart-1)" },
  p50: { label: "Median", color: "var(--foreground)" },
  sample: { label: "Sample paths", color: "var(--muted-foreground)" },
  target: { label: "Target", color: "var(--chart-2)", dashed: true },
};
const AXIS_TICK = { fontSize: 12 };
const SEGMENT =
  "min-h-11 rounded-md px-3 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground aria-pressed:bg-card aria-pressed:text-foreground aria-pressed:shadow-xs sm:min-h-9";

/** A typed amount or percentage: a plain number within [lo, hi], else null. */
function parse(raw: string, lo: number, hi: number): number | null {
  const t = raw.trim().replace(/[$,%\s]/g, "").replace("−", "-");
  if (!/^-?\d+(\.\d+)?$/.test(t)) return null;
  const n = Number(t);
  return n >= lo && n <= hi ? n : null;
}

export default function Planner({ monthly, start, mu, sigma }: { monthly: number[]; start: number; mu: number; sigma: number }) {
  const [f, setF] = useState({
    start: String(Math.round(start)),
    contribution: "500",
    withdrawal: "0",
    years: "10",
    inflation: "2.5",
    target: String(Math.round(start * 2)),
    mu: Number.isFinite(mu) ? (mu * 100).toFixed(1) : "6",
    sigma: Number.isFinite(sigma) ? (sigma * 100).toFixed(1) : "15",
  });
  // the two switches are in the address (?model=normal&values=nominal; SPEC-0016 REQ-1621); the typed inputs are not
  const [model, setModel] = useUrlChoice<"bootstrap" | "normal">("model", ["bootstrap", "normal"], "bootstrap");
  const [view, setView] = useUrlChoice<"real" | "nominal">("values", ["real", "nominal"], "real");
  const [hover, setHover] = useState<number | null>(null);
  const v = {
    start: parse(f.start, 0, 1e10),
    contribution: parse(f.contribution, 0, 1e8),
    withdrawal: parse(f.withdrawal, 0, 1e8),
    years: parse(f.years, 1, 50),
    inflation: parse(f.inflation, -5, 20),
    target: parse(f.target, 0, 1e11),
    mu: parse(f.mu, -50, 50),
    sigma: parse(f.sigma, 0, 100),
  };
  const valid = Object.entries(v).every(([k, x]) => x !== null || (model === "bootstrap" && (k === "mu" || k === "sigma")));
  const months = v.years !== null ? Math.round(v.years * 12) : 0;
  const plan = useMemo(
    () =>
      valid
        ? simulatePlan({
            start: v.start!,
            contribution: v.contribution!,
            withdrawal: v.withdrawal!,
            months,
            inflation: v.inflation! / 100,
            target: v.target!,
            model: model === "bootstrap" ? { kind: "bootstrap", monthly } : { kind: "normal", mu: v.mu! / 100, sigma: v.sigma! / 100 },
            samples: SAMPLES,
          })
        : null,
    [valid, v.start, v.contribution, v.withdrawal, months, v.inflation, v.target, v.mu, v.sigma, model, monthly],
  );

  const field = (key: keyof typeof f, label: string) => (
    <Field label={label}>
      <input className={inputClass} inputMode="decimal" value={f[key]} aria-invalid={v[key] === null} onChange={(e) => setF({ ...f, [key]: e.target.value })} />
    </Field>
  );

  const bands: Band[] = plan ? (view === "real" ? plan.real : plan.nominal) : [];
  const rows = bands.map((b) => {
    const row: Record<string, number> = {
      year: b.month / 12,
      base: b.p5,
      outer1: b.p25 - b.p5,
      inner: b.p75 - b.p25,
      outer2: b.p95 - b.p75,
      p5: b.p5,
      p25: b.p25,
      p50: b.p50,
      p75: b.p75,
      p95: b.p95,
    };
    plan?.samples.forEach((s, i) => (row[`s${i}`] = view === "real" ? s[b.month] / plan.deflator[b.month] : s[b.month]));
    return row;
  });
  const end = bands.at(-1);
  const endNominal = plan?.nominal.at(-1);
  const endReal = plan?.real.at(-1);
  const years = v.years ?? 0;

  return (
    <div className="flex flex-col gap-4" data-testid="planner">
      <p className="w-fit rounded-md bg-[color-mix(in_oklab,var(--warn)_15%,transparent)] px-2 py-1 text-xs font-medium">Illustrative, not a forecast.</p>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
        {field("start", "Starting amount, $")}
        {field("contribution", "Monthly contribution, $")}
        {field("withdrawal", "Monthly withdrawal, $")}
        {field("years", "Horizon, years")}
        {field("inflation", "Inflation, % a year")}
        {field("target", "Target, today's $")}
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <div role="group" aria-label="Return model" className="inline-flex gap-1 rounded-lg bg-muted p-1">
          <button type="button" aria-pressed={model === "bootstrap"} onClick={() => setModel("bootstrap")} className={SEGMENT}>
            History (bootstrap)
          </button>
          <button type="button" aria-pressed={model === "normal"} onClick={() => setModel("normal")} className={SEGMENT}>
            Custom μ / σ
          </button>
        </div>
        {model === "normal" ? (
          <div className="grid w-full grid-cols-2 gap-3 sm:w-auto">
            {field("mu", "Return μ, % a year")}
            {field("sigma", "Volatility σ, % a year")}
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">Draws from this window&apos;s {monthly.length} whole monthly returns of today&apos;s mix.</p>
        )}
        <div role="group" aria-label="Values" className="ml-auto inline-flex gap-1 rounded-lg bg-muted p-1">
          <button type="button" aria-pressed={view === "real"} onClick={() => setView("real")} className={SEGMENT}>
            Real (today&apos;s $)
          </button>
          <button type="button" aria-pressed={view === "nominal"} onClick={() => setView("nominal")} className={SEGMENT}>
            Nominal
          </button>
        </div>
      </div>
      {!valid ? (
        <p className="text-sm text-[var(--down-text)]">Every field needs a plain number: amounts ≥ 0, horizon 1–50 years, inflation −5 to 20 %, μ −50 to 50 %, σ 0–100 %.</p>
      ) : !plan ? (
        <p className="py-6 text-center text-sm text-muted-foreground">Needs at least one whole month of history — or choose Custom μ / σ.</p>
      ) : (
        <>
          <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <li className="flex flex-col gap-0.5 rounded-lg border p-3">
              <span className="text-xs text-muted-foreground">Chance of reaching the target</span>
              <span className="text-xl font-semibold tabular-nums" data-testid="prob-target">{pct(plan.probTarget, 0)}</span>
              <span className="text-xs text-muted-foreground tabular-nums">{money(v.target)} in today&apos;s $</span>
            </li>
            <li className="flex flex-col gap-0.5 rounded-lg border p-3">
              <span className="text-xs text-muted-foreground">Chance of a loss</span>
              <span className="text-xl font-semibold tabular-nums" data-testid="prob-loss">{pct(plan.probLoss, 0)}</span>
              <span className="text-xs text-muted-foreground tabular-nums">below {money(plan.netInvested)} put in, net</span>
            </li>
            <li className="flex flex-col gap-0.5 rounded-lg border p-3">
              <span className="text-xs text-muted-foreground">Median at {years} years</span>
              <span className="text-xl font-semibold tabular-nums">{money(end?.p50 ?? null)}</span>
              <span className="text-xs text-muted-foreground">{view === "real" ? "today's $" : "nominal"}</span>
            </li>
            <li className="flex flex-col gap-0.5 rounded-lg border p-3">
              <span className="text-xs text-muted-foreground">Chance of running out</span>
              <span className="text-xl font-semibold tabular-nums">{pct(plan.probDepleted, 0)}</span>
              <span className="text-xs text-muted-foreground">value reaches $0</span>
            </li>
          </ul>
          <ChartLegendContent config={CONFIG} keys={["outer", "inner", "p50", "sample", "target"]} className="px-2" />
          <ChartContainer config={CONFIG} className="h-72 sm:h-80">
            <ComposedChart data={rows} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
              <CartesianGrid vertical={false} />
              <XAxis dataKey="year" type="number" domain={[0, years]} allowDecimals={false} tickCount={Math.min(Math.floor(years) + 1, 9)} tick={AXIS_TICK} tickLine={false} axisLine={false} tickFormatter={(x) => `${x}y`} />
              <YAxis tickFormatter={(x) => compactMoney(Number(x)) || "$0"} tick={AXIS_TICK} tickLine={false} axisLine={false} width={64} />
              <Tooltip
                content={({ payload }) => {
                  const r = payload?.[0]?.payload as Record<string, number> | undefined;
                  if (!r) return null;
                  return (
                    <div className="rounded-md border bg-popover px-3 py-2 text-xs shadow-md tabular-nums">
                      <div className="font-semibold">Year {r.year.toFixed(1)} · {view === "real" ? "today's $" : "nominal"}</div>
                      <div>P95 {money(r.p95)}</div>
                      <div>P75 {money(r.p75)}</div>
                      <div className="font-semibold">Median {money(r.p50)}</div>
                      <div>P25 {money(r.p25)}</div>
                      <div>P5 {money(r.p5)}</div>
                      {hover !== null ? <div className="mt-1 text-muted-foreground">Path {hover + 1}: {money(r[`s${hover}`])}</div> : null}
                    </div>
                  );
                }}
              />
              <Area dataKey="base" stackId="fan" stroke="none" fill="transparent" isAnimationActive={false} />
              <Area dataKey="outer1" stackId="fan" stroke="none" fill="var(--color-outer)" fillOpacity={0.12} isAnimationActive={false} />
              <Area dataKey="inner" stackId="fan" stroke="none" fill="var(--color-inner)" fillOpacity={0.28} isAnimationActive={false} />
              <Area dataKey="outer2" stackId="fan" stroke="none" fill="var(--color-outer)" fillOpacity={0.12} isAnimationActive={false} />
              {plan.samples.map((_, i) => (
                <Line
                  key={i}
                  dataKey={`s${i}`}
                  stroke="var(--color-sample)"
                  strokeOpacity={hover === null ? 0.35 : hover === i ? 1 : 0.12}
                  strokeWidth={hover === i ? 2 : 1}
                  dot={false}
                  activeDot={false}
                  isAnimationActive={false}
                  onMouseEnter={() => setHover(i)}
                  onMouseLeave={() => setHover(null)}
                />
              ))}
              <Line dataKey="p50" stroke="var(--color-p50)" strokeWidth={2} dot={false} isAnimationActive={false} />
              {view === "real" && v.target ? <ReferenceLine y={v.target} stroke="var(--color-target)" strokeDasharray="4 3" label={{ value: "Target", position: "insideTopLeft", fontSize: 12, fill: "var(--muted-foreground)" }} /> : null}
            </ComposedChart>
          </ChartContainer>
          <div className="overflow-x-auto">
            <table className="w-full text-xs tabular-nums sm:text-sm" data-testid="plan-percentiles">
              <thead className="text-xs text-muted-foreground">
                <tr className="border-b">
                  <th scope="col" className="py-2 text-left font-medium">At {years} years</th>
                  <th scope="col" className="py-2 text-right font-medium">Nominal</th>
                  <th scope="col" className="py-2 text-right font-medium">Real (today&apos;s $)</th>
                </tr>
              </thead>
              <tbody>
                {(["p5", "p25", "p50", "p75", "p95"] as const).map((k) => (
                  <tr key={k} className="border-b last:border-0">
                    <th scope="row" className="py-1.5 text-left font-normal">{k.toUpperCase()}</th>
                    <td className="py-1.5 text-right">{money(endNominal?.[k] ?? null)}</td>
                    <td className="py-1.5 text-right">{money(endReal?.[k] ?? null)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      <p className="text-xs text-muted-foreground">
        {PLAN_PATHS.toLocaleString("en-US")} paths, monthly steps, a fixed seed (the same inputs always draw the same paths). Each month the
        return is added, then the contribution, less the withdrawal; a path stops at $0. Real values are divided by inflation compounded
        monthly. Hover a thin line to follow one path. Past returns do not predict the future.
      </p>
    </div>
  );
}
