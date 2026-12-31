"use client";

// The line of sections of a company's page (the owner's order of 2026-12-29, point 4; D-759): it stays on top, under the site's own
// bar, while the page scrolls, jumps to each section, and marks the one the reader is in. A section that is not on the page is not in
// the line. A jump is no step of the way back: "Back" leads to the page before this one.
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

export type SectionName = { id: string; title: string };

export default function SectionLine({ sections }: { sections: SectionName[] }) {
  const [current, setCurrent] = useState<string | undefined>(sections[0]?.id);
  // the section he jumped to: at the end of the page a short one never reaches the line, and it is still the one he chose
  const chosen = useRef<string | undefined>(undefined);
  const line = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const read = () => {
      // the last section whose top has passed under the line
      const under = (line.current?.getBoundingClientRect().bottom ?? 0) + 24;
      const passed = sections.filter(({ id }) => (document.getElementById(id)?.getBoundingClientRect().top ?? Infinity) <= under);
      const end = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;
      if (!end) chosen.current = undefined;
      setCurrent(end && window.scrollY > 0 ? (chosen.current ?? passed.at(-1)?.id) : (passed.at(-1) ?? sections[0])?.id);
    };
    read();
    window.addEventListener("scroll", read, { passive: true });
    return () => window.removeEventListener("scroll", read);
  }, [sections]);
  // on a phone the line is wider than the screen: the marked name is moved into it
  useEffect(() => {
    const [box, name] = [line.current, line.current?.querySelector<HTMLElement>("[aria-current]")];
    if (box && name && box.scrollWidth > box.clientWidth) box.scrollLeft = name.offsetLeft - (box.clientWidth - name.offsetWidth) / 2;
  }, [current]);
  if (sections.length < 2) return null;
  const jump = (e: React.MouseEvent, id: string) => {
    const to = document.getElementById(id);
    if (!to || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    window.history.replaceState(window.history.state, "", `#${id}`);
    to.tabIndex = -1; // the next press of Tab goes on from the section
    to.focus({ preventScroll: true });
    to.scrollIntoView();
    chosen.current = id;
    setCurrent(id);
  };
  return (
    <nav ref={line} aria-label="On this page" className="sticky top-[var(--site-bar-h)] z-20 overflow-x-auto border-b bg-background [scrollbar-width:none] max-sm:-mx-4 max-sm:px-4" data-section-line="" data-testid="section-line">
      <ul className="relative flex gap-1">
        {sections.map(({ id, title }) => (
          <li key={id}>
            <a
              href={`#${id}`}
              onClick={(e) => jump(e, id)}
              aria-current={id === current ? "location" : undefined}
              className={cn(
                "inline-flex min-h-11 min-w-11 items-center justify-center border-b border-transparent px-3 text-[13px] whitespace-nowrap text-ink-2 hover:text-foreground",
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
