"use client";

// The header's Signal mark runs its thinking animation while the page is loading (owner's decision, 2026-12-15;
// design/DESIGN.md section 5, "Thinking"). Two sources, one mark:
//  - skeletons on the page (a refresh, a page streaming in): pure CSS in globals.css — `:has([data-skeleton])` — so it
//    starts before any script has loaded and stops when the last skeleton is replaced, by data or by the error page;
//  - waits the script knows about (lib/busy.ts): a tap on an in-app link until the address changes, a pending form
//    button, the automatic refresh. These set "is-thinking" after 150 ms.
// The section mark beside a page's title is another element and never animates.
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef } from "react";
import { begin, useThinking } from "@/lib/busy";
import { SignalMark } from "./SignalMark";

/** A move that never changes the address (a redirect back, an aborted one) stops here at the latest. */
const NAVIGATION_CAP_MS = 10_000;

export function HeaderMark() {
  return <SignalMark size={24} thinking={useThinking()} className="mi-header-mark" />;
}

/** Watches taps on in-app links, and says "Loading…" to a screen reader while the mark runs. Once in the header. */
export function BusyWatch() {
  const address = `${usePathname()}?${useSearchParams()}`;
  const end = useRef<(() => void) | null>(null);

  // the new page — or its error page — is on screen
  useEffect(() => {
    end.current?.();
    end.current = null;
  }, [address]);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = e.target instanceof Element ? e.target.closest<HTMLAnchorElement>("a[href]") : null;
      if (!a || a.target || a.hasAttribute("download") || a.origin !== location.origin) return;
      if (a.pathname + a.search === location.pathname + location.search) return;
      end.current?.();
      const stop = begin();
      const cap = setTimeout(stop, NAVIGATION_CAP_MS);
      end.current = () => {
        clearTimeout(cap);
        stop();
      };
    };
    document.addEventListener("click", onClick);
    return () => {
      document.removeEventListener("click", onClick);
      end.current?.();
      end.current = null;
    };
  }, []);

  return (
    <span role="status" className="sr-only">
      {useThinking() ? "Loading…" : ""}
    </span>
  );
}
