"use client";

// A collapsible block on the Overview (SPEC-0016 REQ-1632). Open or closed is kept in localStorage and put on <html> as
// data-ov-<id>="closed" by the inline script in layout.tsx before the first paint; globals.css hides the body from that
// attribute, so a closed block never flashes open. This component only flips the attribute and the stored value, and
// tells assistive technology the state once it is running. "Full page →" stays visible when the block is closed.
import Link from "next/link";
import { useSyncExternalStore } from "react";
import { CARD } from "./CardBlock";

type BlockId = "us" | "georgia";
const CHANGED = "ov-changed";
const subscribe = (notify: () => void) => {
  window.addEventListener(CHANGED, notify);
  return () => window.removeEventListener(CHANGED, notify);
};
const attr = (id: BlockId) => (id === "us" ? "ovUs" : "ovGeorgia");

export default function OverviewBlock({ id, title, href, children }: { id: BlockId; title: string; href: string; children: React.ReactNode }) {
  // the page's own attribute is the state; null on the server and while hydrating, so the markup matches
  const open = useSyncExternalStore(
    subscribe,
    () => document.documentElement.dataset[attr(id)] !== "closed",
    () => null,
  );
  const toggle = () => {
    const next = !(open ?? true);
    if (next) delete document.documentElement.dataset[attr(id)];
    else document.documentElement.dataset[attr(id)] = "closed";
    window.dispatchEvent(new Event(CHANGED));
    try {
      localStorage.setItem(`ov-${id}`, next ? "open" : "closed");
    } catch {
      // private mode: the choice lasts until the page is left
    }
  };
  const bodyId = `ov-body-${id}`;
  return (
    // a card of the owner's order of 2026-12-26: the title 16/600 with its fold button, the link at its right
    <section data-ov-block={id} aria-label={title} className={`${CARD} flex flex-col gap-3`}>
      <div className="flex items-center justify-between gap-3">
        <h2 className="type-card-title min-w-0 flex-1">
          <button
            type="button"
            onClick={toggle}
            aria-expanded={open ?? undefined}
            aria-controls={bodyId}
            className="inline-flex min-h-11 items-center gap-2 text-left sm:min-h-0"
          >
            <span aria-hidden="true" data-ov-chevron="" className="inline-block text-[0.7em] transition-transform">
              ▼
            </span>
            {title}
          </button>
        </h2>
        <Link href={href} className="type-meta inline-flex min-h-11 shrink-0 items-center font-medium text-primary underline-offset-2 hover:underline">
          Full page →
        </Link>
      </div>
      <div id={bodyId} data-ov-body="">
        {children}
      </div>
    </section>
  );
}
