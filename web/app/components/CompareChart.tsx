"use client";

// "How the markets compare" on the page Today (SPEC-0023 REQ-2308). The closes arrive once with the page; a period
// switch is worked out here (lib/compare.ts), so it reads nothing. A line is told apart by its dash pattern, its name
// in the legend and its row in the table under the chart — never by colour alone.
import { useState } from "react";
import { compareLines, PERIODS, type Period } from "@/lib/compare";
import { formatDate } from "@/lib/format";
import type { Point } from "@/lib/observations";
import { cn } from "@/lib/utils";
import { LinesChart } from "./lazy-charts";

/** A line's look, by its fund's place in the page's list: the three chart lines of the owner's order of 2026-12-26, and
 *  for the fourth a token of the chart's own (SPEC-0023 section 10a, "The comparison chart's four lines"): the
 *  allocation's teal in light, a lighter teal in dark so that the line reaches 3:1 on the card. */
const LOOKS: { color: string; dash?: string }[] = [
  { color: "var(--line-a)" },
  { color: "var(--line-b)", dash: "8 4" },
  { color: "var(--line-c)", dash: "3 3" },
  { color: "var(--line-d)", dash: "10 3 2 3" },
];

/** `word`: what the line is called; `fund`: the registry's own name of the fund. A fund without closes is in the list too. */
export default function CompareChart({ funds }: { funds: { id: string; word: string; fund: string; points: Point[] }[] }) {
  const [period, setPeriod] = useState<Period>("3M");
  const { rows, start, last, missing } = compareLines(funds, period);
  const word = (id: string) => funds.find((f) => f.id === id)?.word ?? id;
  const drawn = funds.filter((f) => !missing.includes(f.id));
  return (
    <div className="flex flex-col gap-3">
      <div role="group" aria-label="Period" className="flex gap-1">
        {PERIODS.map((p) => (
          <button
            key={p}
            type="button"
            aria-pressed={p === period}
            onClick={() => setPeriod(p)}
            className={cn("min-h-11 min-w-12 rounded-ctl px-3 text-sm transition-colors hover:bg-hover", p === period ? "bg-hover font-semibold text-foreground" : "text-muted-foreground")}
          >
            {p}
          </button>
        ))}
      </div>
      {start ? (
        <>
          <p className="type-body text-ink-2" data-testid="compare-start">
            Every line starts at 100 on {formatDate(start)}.
          </p>
          <LinesChart data={rows} xKey="date" xFormat="date" unitSymbol="" digits={1} lines={drawn.map((f) => ({ key: f.id, name: f.word, ...LOOKS[funds.indexOf(f)] }))} />
          <table className="w-full">
            <thead>
              <tr className="border-b text-left text-muted-foreground">
                <th scope="col" className="py-2 pr-3 font-medium">Line</th>
                <th scope="col" className="py-2 pr-3 font-medium">Fund that stands for it</th>
                <th scope="col" className="py-2 text-right font-medium">Now</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {drawn.map((f) => (
                <tr key={f.id}>
                  <th scope="row" className="py-2 pr-3 text-left font-medium whitespace-nowrap">{word(f.id)}</th>
                  <td className="py-2 pr-3 text-muted-foreground">
                    {f.fund} ({f.id})
                  </td>
                  <td className="py-2 text-right tabular-nums">{last[f.id].toFixed(1)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      ) : null}
      {missing.length ? (
        <p className="text-sm text-muted-foreground" data-testid="compare-missing">
          Left out, no closes stored for this period: {missing.map((id) => `${word(id)} (${id})`).join(", ")}.
        </p>
      ) : null}
    </div>
  );
}
