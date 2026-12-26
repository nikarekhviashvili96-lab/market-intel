// D-065 (owner's Batch 2) item 8: the IPS alignment — a one-line status under the KPI strip on every tab, and the full
// list of checks in Planning. A state is always written out (Aligned / Near a limit / Breach), never colour alone.
import Link from "next/link";
import type { IpsStatus as Status, IpsState } from "@/lib/wm/ips";
import { pct } from "./fmt";

const WORD: Record<IpsState, string> = { ok: "OK", near: "Near the limit", breach: "Breach" };
const COLOUR: Record<IpsState, string> = { ok: "text-muted-foreground", near: "text-[var(--warn)] font-semibold", breach: "text-[var(--down-text)] font-semibold" };

export function IpsBanner({ status, href }: { status: Status; href: string }) {
  if (status.status === "unset") return null;
  const breaches = status.checks.filter((c) => c.state === "breach");
  const near = status.checks.filter((c) => c.state === "near");
  const text =
    status.status === "aligned"
      ? "IPS: aligned — every limit is met."
      : status.status === "breach"
        ? `IPS: breach — ${breaches.map((c) => c.label).join(", ")}${near.length ? `; near a limit: ${near.map((c) => c.label).join(", ")}` : ""}.`
        : `IPS: near a limit — ${near.map((c) => c.label).join(", ")}.`;
  const tone = status.status === "breach" ? "border-[var(--down)] text-[var(--down-text)]" : status.status === "near" ? "border-[var(--warn)] text-[var(--warn)]" : "text-muted-foreground";
  return (
    <p className={`rounded-panel border bg-card px-[var(--card-pad)] py-3 text-sm sm:px-[var(--card-pad-wide)] ${tone}`} role={status.status === "breach" ? "alert" : undefined} data-testid="ips-banner">
      {status.status === "breach" ? "⚠ " : ""}
      {text}{" "}
      <Link href={href} className="underline">
        See the limits
      </Link>
    </p>
  );
}

export function IpsChecks({ status }: { status: Status }) {
  if (status.status === "unset") return <p className="text-sm text-muted-foreground">No limits yet — set them below.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-xs tabular-nums sm:text-sm" data-testid="ips-checks">
        <thead className="text-xs text-muted-foreground">
          <tr className="border-b">
            <th scope="col" className="py-2 text-left font-medium">Limit</th>
            <th scope="col" className="py-2 text-right font-medium">Now</th>
            <th scope="col" className="py-2 text-right font-medium">Allowed</th>
            <th scope="col" className="py-2 text-right font-medium">State</th>
          </tr>
        </thead>
        <tbody>
          {status.checks.map((c) => (
            <tr key={c.key} className="border-b last:border-0">
              <th scope="row" className="py-1.5 text-left font-normal">{c.label}</th>
              <td className="py-1.5 text-right">{pct(c.value, 1)}</td>
              <td className="py-1.5 text-right">{c.limit}</td>
              <td className={`py-1.5 text-right ${COLOUR[c.state]}`}>{WORD[c.state]}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
