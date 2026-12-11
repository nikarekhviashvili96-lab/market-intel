// SPEC-0007 REQ-703: the blended benchmark's composition as one stacked bar (a 2-unit gap between segments) with a
// legend that names each ETF and its weight, so colour is never the only key. Drawn on the server.
import type { Composition } from "@/lib/wm/analytics";
import { CLASS_KEYS } from "@/lib/wm/classes";
import { colorAt } from "../portfolios/colors";

export const classColor = (assetClass: string) => colorAt(CLASS_KEYS.indexOf(assetClass as (typeof CLASS_KEYS)[number]));

export default function CompositionBar({ composition }: { composition: Composition }) {
  if (!composition.length) return null;
  return (
    <figure className="flex flex-col gap-2" data-testid="composition">
      <div className="flex h-3 w-full gap-0.5 overflow-hidden rounded-full" role="img" aria-label="Blended benchmark composition">
        {composition.map((c) => (
          <span key={c.etf} title={`${c.etf} ${c.weight.toFixed(1)}%`} style={{ width: `${c.weight}%`, background: classColor(c.assetClass) }} />
        ))}
      </div>
      <figcaption>
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
          {composition.map((c) => (
            <li key={c.etf} className="flex items-center gap-1.5">
              <span aria-hidden="true" className="size-2.5 rounded-sm" style={{ background: classColor(c.assetClass) }} />
              <span className="font-medium text-foreground">{c.etf}</span> {c.label} · {c.weight.toFixed(1)}%
            </li>
          ))}
        </ul>
      </figcaption>
    </figure>
  );
}
