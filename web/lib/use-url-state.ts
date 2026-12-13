"use client";

// URL state (SPEC-0016 REQ-1621): a control's choice kept in the address instead of in component state, so Back and a
// copied link return the same view. The address is changed with the browser's own History API, which Next.js feeds
// into useSearchParams — nothing is read from the server again (the spec's risk row: chart ranges and sorts must stay
// as fast as they were). "replace" (chart ranges, table sorts, an open row) rewrites the current history entry;
// "push" adds one.
import { useSearchParams } from "next/navigation";
import { useCallback, useState } from "react";
import { pick, withParam } from "./url-state";

export function useUrlChoice<T extends string>(
  name: string,
  allowed: readonly T[],
  fallback: T,
  mode: "replace" | "push" = "replace",
): [T, (value: T) => void] {
  // outside the Next.js router (a unit test renders the component alone) there is no address to keep the choice in:
  // it is kept here instead
  const params = useSearchParams() as ReturnType<typeof useSearchParams> | null;
  const [local, setLocal] = useState<string | null>(null);
  const value = pick(params ? params.get(name) : local, allowed, fallback);
  const routed = params !== null;
  const set = useCallback(
    (next: T) => {
      if (!routed) return setLocal(next);
      const { pathname, search, hash } = window.location;
      const href = pathname + withParam(search, name, next === fallback ? null : next) + hash;
      if (href === pathname + search + hash) return;
      if (mode === "push") window.history.pushState(null, "", href);
      else window.history.replaceState(null, "", href);
    },
    [name, fallback, mode, routed],
  );
  return [value, set];
}
