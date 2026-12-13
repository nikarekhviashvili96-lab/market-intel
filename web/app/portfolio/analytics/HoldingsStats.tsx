"use client";

// D-064 item 7: each holding over the window — return, volatility, Sharpe, best / worst month, % positive months,
// weight — sortable by any column. Holdings left out for a short history are listed under the table, never guessed.
import type { HoldingStat } from "@/lib/wm/analytics";
import { sortOf, sortWord, sortWords, type Sort } from "@/lib/url-state";
import { useUrlChoice } from "@/lib/use-url-state";
import { num, pct } from "./fmt";

type Key = Exclude<keyof HoldingStat, "months">;
const COLUMNS: { key: Key; label: string; format: (v: number) => string }[] = [
  { key: "weight", label: "Weight", format: (v) => pct(v, 1) },
  { key: "ret", label: "Return, a year", format: (v) => pct(v, 1) },
  { key: "volatility", label: "Volatility", format: (v) => pct(v, 1) },
  { key: "sharpe", label: "Sharpe", format: (v) => num(v) },
  { key: "bestMonth", label: "Best month", format: (v) => pct(v, 1) },
  { key: "worstMonth", label: "Worst month", format: (v) => pct(v, 1) },
  { key: "positiveMonths", label: "% positive months", format: (v) => pct(v, 0) },
];

const KEYS: Key[] = ["symbol", ...COLUMNS.map((c) => c.key)];
const BY_WEIGHT: Sort<Key> = { key: "weight", desc: true };

export default function HoldingsStats({ rows, excluded }: { rows: HoldingStat[]; excluded: string[] }) {
  // the sort is in the address (?sort=ret or ?sort=ret.asc; SPEC-0016 REQ-1621), replacing the current entry
  const [word, setWord] = useUrlChoice<string>("sort", sortWords(KEYS), sortWord(BY_WEIGHT));
  const sort = sortOf(word, KEYS, BY_WEIGHT);
  const setSort = (next: Sort<Key>) => setWord(sortWord(next));
  // a missing figure ("—") always sorts last
  const sorted = [...rows].sort((a, b) => {
    if (sort.key === "symbol") return (sort.desc ? -1 : 1) * a.symbol.localeCompare(b.symbol);
    const av = a[sort.key] as number;
    const bv = b[sort.key] as number;
    if (!Number.isFinite(av)) return Number.isFinite(bv) ? 1 : 0;
    if (!Number.isFinite(bv)) return -1;
    return sort.desc ? bv - av : av - bv;
  });
  const header = (key: Key, label: string, left = false) => {
    const active = sort.key === key;
    return (
      <th scope="col" aria-sort={active ? (sort.desc ? "descending" : "ascending") : "none"} className={left ? "text-left" : "text-right"}>
        <button
          type="button"
          onClick={() => setSort({ key, desc: active ? !sort.desc : key !== "symbol" })}
          className="inline-flex min-h-11 items-center gap-1 px-1 font-medium hover:text-foreground sm:min-h-8"
        >
          {label}
          <span aria-hidden="true" className={active ? "" : "opacity-30"}>
            {active && !sort.desc ? "▲" : "▼"}
          </span>
        </button>
      </th>
    );
  };
  return (
    <div className="flex flex-col gap-2" data-testid="holding-stats">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[40rem] text-xs tabular-nums sm:text-sm">
          <thead className="text-xs text-muted-foreground">
            <tr className="border-b">
              {header("symbol", "Holding", true)}
              {COLUMNS.map((c) => header(c.key, c.label))}
            </tr>
          </thead>
          <tbody>
            {sorted.map((r) => (
              <tr key={r.symbol} className="border-b last:border-0">
                <th scope="row" className="py-1.5 pl-1 text-left font-semibold">
                  {r.symbol}
                </th>
                {COLUMNS.map((c) => (
                  <td key={c.key} className="py-1.5 pr-1 text-right">
                    {c.format(r[c.key] as number)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {excluded.length ? (
        <p className="text-xs text-muted-foreground" data-testid="holding-stats-excluded">
          Excluded for a short history in this window: {excluded.join(", ")}.
        </p>
      ) : null}
    </div>
  );
}
