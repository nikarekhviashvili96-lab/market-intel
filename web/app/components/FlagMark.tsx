// A country's flag beside its name (D-742): a file of the site, never an emoji (Windows draws none), and always an image
// file, never inline — the drawings have ids of their own. One height in a place, the width by the flag's own
// proportion, both set before it loads, so nothing jumps; a thin edge, so that a white field stays visible on a light
// ground ("flag-mark" in app/globals.css). The name stands beside it, so a screen reader is told nothing.
import type { Flag } from "@/lib/country-faces";

export default function FlagMark({ flag, height }: { flag: Flag; height: number }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- a drawing of a few KB: the image route would only add a request to it
    <img src={`/flags/${flag.code}.svg`} alt="" aria-hidden="true" width={Math.round(height * flag.ratio)} height={height} style={{ height }} decoding="async" fetchPriority="low" data-testid="flag" className="flag-mark" />
  );
}
