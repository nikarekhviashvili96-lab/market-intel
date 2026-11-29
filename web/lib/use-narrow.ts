"use client";

// A phone-width screen (below Tailwind's `sm`, 640px): a chart there gets at most six year labels on its time axis,
// so ten years read 2018 · 2020 · … instead of ten labels running into each other (lib/time-axis.ts steps them).
import { useSyncExternalStore } from "react";

const NARROW = "(max-width: 639px)";
const query = () => (typeof window.matchMedia === "function" ? window.matchMedia(NARROW) : null);

function subscribe(onChange: () => void) {
  const q = query();
  q?.addEventListener("change", onChange);
  return () => q?.removeEventListener("change", onChange);
}

/** The most time-axis labels a chart shows at the current width. */
export function useMaxTimeTicks(): number {
  const narrow = useSyncExternalStore(subscribe, () => query()?.matches ?? false, () => false);
  return narrow ? 6 : 11;
}
