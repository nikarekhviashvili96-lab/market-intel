"use client";

// D-065 item 9: the factsheet's PDF is the browser's own: Print → "Save as PDF" (no PDF package).
export default function PrintButton() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="inline-flex min-h-11 items-center rounded-ctl bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90 print:hidden sm:min-h-9"
    >
      Print / Save as PDF
    </button>
  );
}
