"use client";

// "← Back" at the top of the company page and the factsheet (SPEC-0016 REQ-1622). It returns to the page the reader
// came from, with its state — the browser's own Back, so the filters, the page number and the scroll position are the
// ones they left. Opened directly, in a new tab or from another site there is nothing of ours to go back to, and the
// link leads to `fallback` (it is an ordinary link to that address, so it also works before the script has loaded).
import Link from "next/link";

/** Whether the history entry before this one is a page of this site. The browser's Navigation API lists only this
 *  site's entries (a new tab starts at index 0, and so does a visit from another site); where it is missing, the
 *  page's referrer says where a full page load came from. */
export function cameFromThisSite(w: Pick<Window, "history" | "location"> & { navigation?: { currentEntry?: { index: number } | null }; document: Pick<Document, "referrer"> }): boolean {
  const index = w.navigation?.currentEntry?.index;
  if (typeof index === "number") return index > 0;
  if (w.history.length <= 1) return false;
  try {
    return new URL(w.document.referrer).origin === w.location.origin;
  } catch {
    return false;
  }
}

export default function BackLink({ fallback, label }: { fallback: string; label: string }) {
  return (
    <nav aria-label="Back" className="-mb-2">
      <Link
        href={fallback}
        data-testid="back-link"
        aria-label={`Back — to the previous page, or to ${label}`}
        onClick={(e) => {
          if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
          if (!cameFromThisSite(window)) return;
          e.preventDefault();
          window.history.back();
        }}
        className="-ml-2 inline-flex min-h-11 items-center gap-1.5 rounded-md px-2 text-sm font-medium text-muted-foreground hover:bg-hover hover:text-foreground"
      >
        <span aria-hidden="true">←</span> Back
      </Link>
    </nav>
  );
}
