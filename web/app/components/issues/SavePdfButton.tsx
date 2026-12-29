"use client";

// SPEC-0019 REQ-1912 (PLAN-0006 T19): the issue's PDF is the browser's own — this opens its print window, where the
// reader chooses "Save as PDF". No package and no service. A control like the site's others (44 px high on a phone,
// 36 from Tailwind's `sm`), reached by keyboard as any button is, and left off the paper itself.
export default function SavePdfButton() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="inline-flex min-h-11 items-center rounded-ctl border border-ctl-border bg-ctl px-4 text-sm font-medium text-foreground hover:bg-ctl-hover print:hidden sm:min-h-9"
    >
      Save as PDF
    </button>
  );
}
