"use client";

// SPEC-0019 REQ-1912 (PLAN-0006 T19): the issue's PDF is the browser's own — this opens its print window, where the
// reader chooses "Save as PDF". No package and no service. A control like the site's others (44 px high on a phone,
// 36 from Tailwind's `sm`), reached by keyboard as any button is, and left off the paper itself.
// The browser names the file after the page's title, which is the site's name everywhere: for as long as its window is open
// the title is the report's own heading (the owner's order of 2026-12-31, D-768).
let before: string | null = null; // the page's own title while a window is open: a second press must not take the heading for it
function putBack() {
  if (before !== null) document.title = before;
  before = null;
}
/** `name`: the file's name where the page's heading alone does not say what it shows (Compare). */
function print(name?: string) {
  const own = name ?? document.querySelector("main h1")?.textContent?.trim();
  if (own) {
    before ??= document.title;
    document.title = own;
    window.addEventListener("afterprint", putBack, { once: true });
  }
  window.print();
}

export default function SavePdfButton({ name }: { name?: string }) {
  return (
    <button
      type="button"
      onClick={() => print(name)}
      className="inline-flex min-h-11 items-center rounded-ctl border border-ctl-border bg-ctl px-4 text-sm font-medium text-foreground hover:bg-ctl-hover print:hidden sm:min-h-9"
    >
      Save as PDF
    </button>
  );
}
