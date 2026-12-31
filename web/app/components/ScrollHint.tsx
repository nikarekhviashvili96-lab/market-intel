"use client";

// A table that can be wider than its card (a phone): it scrolls sideways inside the card, and while more of it lies
// to the right a narrow fade stands on the card's right edge — the sign PillRow gives a scrolling row of pills. At the
// end of the scroll the fade is gone, so the last column is read plain. The fade takes no tap and is not read out; the
// table itself is unchanged. While the box is wider than its card it can be reached with the keyboard too, whose arrows
// then scroll it (WCAG 2.1.1). Without this script the table scrolls as before, only without the sign.
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

const FADE = { card: "from-card", soft: "from-soft" } as const;

export default function ScrollHint({
  children,
  className,
  tone = "card",
  fromRight = false,
}: {
  children: React.ReactNode;
  /** For the scrolling box itself. */
  className?: string;
  /** The surface the table sits on: the fade ends in its colour. */
  tone?: keyof typeof FADE;
  /** The box opens at its right end (its `className` sets the direction): there the browser counts the way back to the left below zero. */
  fromRight?: boolean;
}) {
  const box = useRef<HTMLDivElement | null>(null);
  const [more, setMore] = useState(false);
  const [wide, setWide] = useState(false);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => {
      setMore(fromRight ? el.scrollLeft < -1 : el.scrollLeft + el.clientWidth < el.scrollWidth - 1);
      setWide(el.scrollWidth > el.clientWidth + 1);
    };
    measure();
    el.addEventListener("scroll", measure, { passive: true });
    const watch = typeof ResizeObserver === "function" ? new ResizeObserver(measure) : null;
    watch?.observe(el);
    if (el.firstElementChild) watch?.observe(el.firstElementChild);
    return () => {
      el.removeEventListener("scroll", measure);
      watch?.disconnect();
    };
  }, [fromRight]);

  return (
    <div data-scroll-hint="" className="relative min-w-0">
      <div ref={box} tabIndex={wide ? 0 : undefined} className={cn("overflow-x-auto", className)}>
        {children}
      </div>
      {more ? (
        <span
          aria-hidden="true"
          data-scroll-more="right"
          className={cn("pointer-events-none absolute inset-y-0 right-0 w-6 bg-gradient-to-l to-transparent print:hidden", FADE[tone])}
        />
      ) : null}
    </div>
  );
}
