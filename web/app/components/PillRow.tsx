"use client";

// One rule for every row of pills, tabs or segments that can be wider than the screen (SPEC-0016 REQ-1625): section
// tabs, News topics and regions, Radar themes, period pickers. Desktop (from Tailwind's `sm`): the row wraps onto a
// second line, every pill visible. Phone: the row scrolls sideways; a side that has more shows a fade and an arrow
// button that scrolls the row that way, and a side with nothing more shows neither. The selected pill (aria-current
// or aria-pressed) is scrolled into view when the row opens. The children are the row's <li>s, rendered by the caller
// (server-rendered links stay links: the row works before this script has loaded, only without the arrows).
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

const FADE = {
  background: "from-background",
  card: "from-card",
  muted: "from-muted",
  track: "from-[var(--seg-track)]",
} as const;

export default function PillRow({
  children,
  className,
  listClassName,
  tone = "background",
  as = "ul",
  role,
  label,
}: {
  children: React.ReactNode;
  /** For the wrapper (margins, borders). */
  className?: string;
  /** For the row itself (gap, padding). */
  listClassName?: string;
  /** The surface the row sits on: the fade ends in its colour. */
  tone?: keyof typeof FADE;
  /** "div" for a row of buttons that is a group, not a list. */
  as?: "ul" | "div";
  /** The row's own role and name, for a group of buttons ("group", "Chart range"). */
  role?: string;
  label?: string;
}) {
  const row = useRef<HTMLElement | null>(null);
  const [more, setMore] = useState({ left: false, right: false });

  useEffect(() => {
    const el = row.current;
    if (!el) return;
    const measure = () => {
      const left = el.scrollLeft > 1;
      const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 1;
      setMore((m) => (m.left === left && m.right === right ? m : { left, right }));
    };
    // the selected pill into view, moving only this row (never the page)
    const chosen = el.querySelector<HTMLElement>('[aria-current]:not([aria-current="false"]), [aria-pressed="true"]');
    if (chosen && el.scrollWidth > el.clientWidth) {
      const a = chosen.getBoundingClientRect();
      const b = el.getBoundingClientRect();
      if (a.left < b.left + 44 || a.right > b.right - 44) el.scrollLeft += a.left - b.left - (b.width - a.width) / 2;
    }
    measure();
    el.addEventListener("scroll", measure, { passive: true });
    const watch = typeof ResizeObserver === "function" ? new ResizeObserver(measure) : null;
    watch?.observe(el);
    return () => {
      el.removeEventListener("scroll", measure);
      watch?.disconnect();
    };
  }, []);

  const scroll = (dir: -1 | 1) => {
    const el = row.current;
    if (!el) return;
    const reduce = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollBy({ left: dir * Math.max(120, el.clientWidth * 0.7), behavior: reduce ? "auto" : "smooth" });
  };

  const Row = as;
  const arrow = (side: "left" | "right") => (
    <>
      <span
        aria-hidden="true"
        data-pill-fade={side}
        className={cn(
          "pointer-events-none absolute inset-y-0 z-10 w-14 to-transparent",
          FADE[tone],
          side === "left" ? "left-0 bg-gradient-to-r" : "right-0 bg-gradient-to-l",
        )}
      />
      <button
        type="button"
        data-pill-arrow={side}
        aria-label={side === "left" ? "Scroll left" : "Scroll right"}
        onClick={() => scroll(side === "left" ? -1 : 1)}
        className={cn(
          "absolute top-1/2 z-20 inline-flex size-11 -translate-y-1/2 items-center justify-center text-foreground",
          side === "left" ? "left-0 justify-start" : "right-0 justify-end",
        )}
      >
        <span className="inline-flex size-7 items-center justify-center rounded-full border bg-card text-sm shadow-none" aria-hidden="true">
          {side === "left" ? "‹" : "›"}
        </span>
      </button>
    </>
  );

  return (
    <div data-pill-row="" className={cn("relative min-w-0 max-w-full", className)}>
      <Row
        // one ref for either element
        ref={row as never}
        role={role}
        aria-label={label}
        className={cn("no-scrollbar flex max-w-full overflow-x-auto sm:flex-wrap sm:overflow-x-visible", listClassName)}
      >
        {children}
      </Row>
      {more.left ? arrow("left") : null}
      {more.right ? arrow("right") : null}
    </div>
  );
}
