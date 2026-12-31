"use client";

// The sections of a Research report (the owner's order of 2026-12-29, point 6): beside the text on a wide screen, where the
// list stays in view and marks the section being read; on a narrow one a single button that stays on top and opens the same
// list. The links are plain jumps inside the page. Not on paper (globals.css hides every `nav` there).
import { useEffect, useRef, useState } from "react";
import { keepCase } from "@/lib/keep-case";
import { cn } from "@/lib/utils";

type Part = { id: string; label: string };
/** The line under the site's header, and the narrow screen's button, at which a section counts as the one being read: a
 *  little below the place a jump brings a section to (ReportView.tsx PART). */
const LINE = 140;

export default function SectionList({ parts }: { parts: Part[] }) {
  const [current, setCurrent] = useState(parts[0].id);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLElement | null>(null);
  const jumped = useRef<string | null>(null);

  useEffect(() => {
    const top = (id: string) => document.getElementById(id)?.getBoundingClientRect().top ?? Infinity;
    const look = () => {
      const atEnd = window.scrollY > 0 && window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;
      // at the page's end the last headings cannot come up to the line: the one jumped to is marked, else the last
      if (atEnd) return setCurrent(jumped.current && top(jumped.current) > LINE ? jumped.current : parts[parts.length - 1].id);
      jumped.current = null;
      setCurrent((parts.findLast(({ id }) => top(id) <= LINE) ?? parts[0]).id);
    };
    const first = requestAnimationFrame(look); // the page may open in its middle
    window.addEventListener("scroll", look, { passive: true });
    window.addEventListener("resize", look);
    return () => {
      cancelAnimationFrame(first);
      window.removeEventListener("scroll", look);
      window.removeEventListener("resize", look);
    };
  }, [parts]);

  useEffect(() => {
    if (!open) return;
    const outside = (event: Event) => {
      if (!box.current?.contains(event.target as Node)) setOpen(false);
    };
    const pressed = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      box.current?.querySelector("button")?.focus();
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    document.addEventListener("keydown", pressed);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
      document.removeEventListener("keydown", pressed);
    };
  }, [open]);

  return (
    <nav ref={box} aria-label="In this report" className="sticky top-[var(--site-bar-h)] z-30 -mx-4 bg-background px-4 py-1.5 sm:mx-0 sm:px-0 lg:top-20 lg:z-0 lg:col-start-2 lg:row-start-2 lg:bg-transparent lg:py-0" data-testid="research-sections">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="flex min-h-11 w-full items-center justify-between gap-3 rounded-ctl border border-ctl-border bg-ctl px-4 text-left text-sm font-semibold lg:hidden"
      >
        Sections
        <svg aria-hidden="true" viewBox="0 0 12 12" className={cn("size-3 shrink-0", open && "rotate-180")} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="m2 4.5 4 4 4-4" />
        </svg>
      </button>
      <div
        className={cn(
          "max-lg:absolute max-lg:inset-x-4 max-lg:top-full max-lg:max-h-[60vh] max-lg:rounded-ctl max-lg:border max-lg:border-ctl-border max-lg:bg-card max-lg:p-1.5 sm:max-lg:inset-x-0 overflow-y-auto lg:max-h-[calc(100vh-7rem)]",
          !open && "max-lg:hidden",
        )}
      >
        <p className="hidden pb-2 pl-3 text-xs font-semibold text-muted-foreground lg:block">Sections</p>
        <ul className="flex flex-col lg:border-l">
          {parts.map((part) => {
            const here = part.id === current;
            return (
              <li key={part.id}>
                <a
                  href={`#${part.id}`}
                  aria-current={here ? "location" : undefined}
                  onClick={() => {
                    setOpen(false);
                    jumped.current = part.id;
                    setCurrent(part.id);
                  }}
                  className={cn(
                    "flex min-h-11 items-center rounded-[6px] px-3 py-1.5 text-sm leading-snug break-words hover:text-foreground lg:-ml-px lg:min-h-0 lg:rounded-none lg:border-l lg:text-[13px]",
                    here ? "font-semibold text-foreground max-lg:bg-hover lg:border-accent" : "text-muted-foreground lg:border-transparent",
                    keepCase(part.label),
                  )}
                >
                  {part.label}
                </a>
              </li>
            );
          })}
        </ul>
      </div>
    </nav>
  );
}
