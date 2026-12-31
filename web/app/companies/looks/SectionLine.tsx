"use client";

// The line of sections of a company's page (the owner's order of 2026-12-29, point 4; PICTURES ONLY, D-759): it stays on top while
// the page scrolls, jumps to each section, and marks the one the reader is in. A section that is not on the page is not in the line.
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

export type SectionName = { id: string; title: string };

export default function SectionLine({ sections }: { sections: SectionName[] }) {
  const [current, setCurrent] = useState<string | undefined>(sections[0]?.id);
  // the section he jumped to: at the end of the page a short one never reaches the line, and it is still the one he chose
  const chosen = useRef<string | undefined>(undefined);
  useEffect(() => {
    const read = () => {
      // the last section whose top has passed under the line
      const passed = sections.filter(({ id }) => (document.getElementById(id)?.getBoundingClientRect().top ?? Infinity) <= 96);
      const end = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;
      if (!end) chosen.current = undefined;
      setCurrent(end ? (chosen.current ?? sections.at(-1)?.id) : (passed.at(-1) ?? sections[0])?.id);
    };
    read();
    window.addEventListener("scroll", read, { passive: true });
    return () => window.removeEventListener("scroll", read);
  }, [sections]);
  return (
    <nav aria-label="On this page" className="sticky top-0 z-10 -mx-4 overflow-x-auto border-b bg-background px-4 sm:mx-0 sm:px-0" data-testid="section-line">
      <ul className="flex gap-1">
        {sections.map(({ id, title }) => (
          <li key={id}>
            <a
              href={`#${id}`}
              onClick={() => {
                chosen.current = id;
                setCurrent(id);
              }}
              aria-current={id === current ? "location" : undefined}
              className={cn(
                "inline-flex min-h-11 items-center border-b border-transparent px-3 text-[13px] whitespace-nowrap text-ink-2 hover:text-foreground",
                "aria-[current=location]:border-primary aria-[current=location]:font-semibold aria-[current=location]:text-foreground",
              )}
            >
              {title}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
