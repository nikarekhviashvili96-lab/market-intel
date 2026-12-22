// SPEC-0007 REQ-703: the blended benchmark's composition as one stacked bar (a 2-unit gap between segments) with a
// legend that names each ETF and its weight, so colour is never the only key. Drawn on the server.
// Owner's decision, 2026-12-15: the bar is labelled "Benchmark mix", and a segment's colour comes from its place in the
// bar (mixSegments in fmt.ts) — a colour per asset class gave two ETFs past the fifth class the same grey.
import type { Composition } from "@/lib/wm/analytics";
import { colorAt } from "../portfolios/colors";
import { mixSegments } from "./fmt";

export default function CompositionBar({ composition }: { composition: Composition }) {
  if (!composition.length) return null;
  const segments = mixSegments(composition);
  return (
    <figure className="flex flex-col gap-2" data-testid="composition">
      <span className="text-xs font-semibold text-ink-2" data-testid="composition-label">Benchmark mix</span>
      <div className="flex h-3 w-full gap-0.5 overflow-hidden rounded-full" role="img" aria-label="Benchmark mix">
        {segments.map((s) => (
          <span key={s.key} title={`${s.name} ${s.weight.toFixed(1)}%`} style={{ width: `${s.weight}%`, background: colorAt(s.slot) }} />
        ))}
      </div>
      <figcaption>
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
          {segments.map((s) => (
            <li key={s.key} className="flex items-center gap-1.5">
              <span aria-hidden="true" className="size-2.5 rounded-[2px]" style={{ background: colorAt(s.slot) }} />
              <span className="font-medium text-foreground">{s.name}</span> {s.label} · {s.weight.toFixed(1)}%
            </li>
          ))}
        </ul>
      </figcaption>
    </figure>
  );
}
