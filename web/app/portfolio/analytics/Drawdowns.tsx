// D-064 item 5: the five deepest drawdowns in the window — depth, start (the high), trough, recovery date, length and
// recovery time in trading days; "not recovered" when the window ends below the high.
import { formatDate } from "@/lib/format";
import type { Episode } from "@/lib/wm/drawdowns";
import { pct } from "./fmt";

export default function Drawdowns({ episodes }: { episodes: Episode[] }) {
  if (!episodes.length) return <p className="py-6 text-center text-sm text-muted-foreground">No drawdown in this window.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[36rem] text-xs tabular-nums sm:text-sm" data-testid="drawdowns">
        <thead className="text-xs text-muted-foreground">
          <tr className="border-b">
            <th scope="col" className="py-2 text-left font-medium">#</th>
            <th scope="col" className="py-2 text-right font-medium">Depth</th>
            <th scope="col" className="py-2 text-right font-medium">Start</th>
            <th scope="col" className="py-2 text-right font-medium">Trough</th>
            <th scope="col" className="py-2 text-right font-medium">Recovery</th>
            <th scope="col" className="py-2 text-right font-medium">Length</th>
            <th scope="col" className="py-2 text-right font-medium">Recovery time</th>
          </tr>
        </thead>
        <tbody>
          {episodes.map((e, i) => (
            <tr key={e.start} className="border-b last:border-0">
              <th scope="row" className="py-1.5 text-left font-normal">{i + 1}</th>
              <td className="py-1.5 text-right font-semibold">{pct(e.depth, 1)}</td>
              <td className="py-1.5 text-right">{formatDate(e.start)}</td>
              <td className="py-1.5 text-right">{formatDate(e.trough)}</td>
              <td className="py-1.5 text-right">{e.recovery ? formatDate(e.recovery) : "not recovered"}</td>
              <td className="py-1.5 text-right">{e.length} days{e.recovery ? "" : " so far"}</td>
              <td className="py-1.5 text-right">{e.recoveryDays === null ? "—" : `${e.recoveryDays} days`}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
