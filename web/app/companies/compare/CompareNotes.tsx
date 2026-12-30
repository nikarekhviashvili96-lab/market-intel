"use client";

// The sentences over the pictures of Compare (SPEC-0026 REQ-2615): what of the address was not taken, the warnings, a failed audit
// check. On a wide screen each stands on its own line. On a phone they run on as one paragraph of at most three lines, and a
// button shows the rest (the owner, 2026-12-30): the figures must not start a screen further down.
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

export default function CompareNotes({ lines }: { lines: { text: string; testid: string }[] }) {
  const [open, setOpen] = useState(false);
  const [cut, setCut] = useState(false);
  const box = useRef<HTMLParagraphElement | null>(null);
  useEffect(() => {
    const el = box.current;
    if (el) setCut(el.scrollHeight > el.clientHeight + 1);
  }, [lines]);
  if (!lines.length) return null;
  return (
    <div className="flex flex-col items-start px-1" data-testid="compare-notes">
      <p ref={box} className={cn("type-body text-ink-2 sm:flex sm:flex-col sm:gap-3", !open && "max-sm:line-clamp-3")}>
        {lines.map(({ text, testid }) => (
          <span key={text}>
            <span data-testid={testid}>{text}</span>{" "}
          </span>
        ))}
      </p>
      {cut && !open ? (
        <button type="button" onClick={() => setOpen(true)} className="type-meta inline-flex min-h-11 min-w-11 items-center font-semibold text-primary underline underline-offset-2 sm:hidden" data-testid="compare-notes-all">
          Read all of it
        </button>
      ) : null}
    </div>
  );
}
