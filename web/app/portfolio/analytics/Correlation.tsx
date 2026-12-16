// SPEC-0007 panel 2: the correlation of daily returns between the holdings, −1 red … 0 grey … +1 green. Every cell
// prints its number, so colour is never the only way to read it; drawn on the server as a plain grid.
import { num } from "./fmt";

function cellColor(c: number): string {
  const share = Math.round(Math.min(Math.abs(c), 1) * 85);
  return `color-mix(in oklab, ${c >= 0 ? "var(--up)" : "var(--down)"} ${share}%, var(--muted))`;
}

export default function Correlation({ symbols, matrix }: { symbols: string[]; matrix: number[][] }) {
  if (symbols.length < 2) return <p className="py-6 text-center text-sm text-muted-foreground">Needs two holdings with a full window.</p>;
  return (
    <div className="flex flex-col gap-3">
      <div className="overflow-x-auto">
        <table className="mx-auto border-separate border-spacing-0.5 text-xs tabular-nums" data-testid="correlation">
          <thead>
            <tr>
              <th />
              {symbols.map((s) => (
                <th key={s} scope="col" className="px-1 pb-1 font-semibold">
                  {s}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {symbols.map((a, i) => (
              <tr key={a}>
                <th scope="row" className="pr-2 text-right font-semibold">
                  {a}
                </th>
                {matrix[i].map((c, j) => (
                  <td
                    key={symbols[j]}
                    title={`${a} and ${symbols[j]}: ${num(c)}`}
                    className="size-11 min-w-11 rounded-sm text-center font-medium text-foreground sm:size-14"
                    style={{ background: cellColor(c) }}
                  >
                    {num(c)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mx-auto flex items-center gap-2 text-xs text-muted-foreground" aria-hidden="true">
        −1
        <span className="h-2 w-40 rounded-full" style={{ background: "linear-gradient(90deg, color-mix(in oklab, var(--down) 85%, var(--muted)), var(--muted), color-mix(in oklab, var(--up) 85%, var(--muted)))" }} />
        +1
      </div>
    </div>
  );
}
