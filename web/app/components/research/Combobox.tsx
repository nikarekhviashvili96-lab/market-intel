"use client";

// A field with a list of suggestions, for the topic and the country of a Research report. A combobox as the ARIA practices
// describe it: the arrows move in the list, Enter takes a row, Escape closes it. The list lies over the page and pushes
// nothing; it is never taller than what can be seen under the field, a phone's keyboard and the menu bar counted.
import { useId, useLayoutEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

const ROW = 44;
const EDGE = 5;
/** The height that shows so many rows and half of the next one, which says that the list goes on. */
const rowsAndHalf = (rows: number) => (rows + 0.5) * ROW + EDGE;
const LEAST = rowsAndHalf(3);
/** Eight rows, the longest list, whole. */
const WHOLE = 8 * ROW + 2 * EDGE;
/** What stays free under the list. */
const GAP = 8;
/** What stays above the field when the page has to move up for the list: the site's header and the field's label. */
const ABOVE = 96;

/** Where what can be seen ends: at the keyboard, or at the menu bar on a phone's foot (lib/nav.ts). */
function footOf(seen: VisualViewport | null): number {
  const bars = [...document.querySelectorAll('nav[aria-label="Sections"]')].filter((nav) => getComputedStyle(nav).position === "fixed");
  const bar = Math.max(0, ...bars.map((nav) => nav.getBoundingClientRect().height));
  return Math.min(seen ? seen.offsetTop + seen.height : Infinity, window.innerHeight - bar);
}

type Props = {
  label: string;
  /** What the list is called for a screen reader. */
  listLabel: string;
  placeholder: string;
  maxLength: number;
  className: string;
  value: string;
  onValue: (value: string) => void;
  names: readonly string[];
  /** Stands before a name in its row; a screen reader is told the name alone. */
  mark?: (name: string) => React.ReactNode;
  /** Stands at the end of the field. */
  end?: React.ReactNode;
  /** Said in the list's place when nothing answers what was typed. */
  none?: string;
  /** Does the list open when the field is entered? */
  opensOnEntry?: boolean;
  /** The name Enter takes when no row is marked; null: Enter does nothing then. Without it Enter sends the form. */
  sensible?: string | null;
};

export default function Combobox({ label, listLabel, placeholder, maxLength, className, value, onValue, names, mark, end, none, opensOnEntry = true, sensible }: Props) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [most, setMost] = useState<number | undefined>(undefined);
  const list = useId();
  const field = useId();
  const input = useRef<HTMLInputElement>(null);
  const shown = open && names.length > 0;
  const isEmpty = open && value.trim() !== "" && names.length === 0;

  useLayoutEffect(() => {
    if (!shown) return;
    const seen = window.visualViewport;
    const room = () => footOf(seen) - input.current!.getBoundingClientRect().bottom - GAP;
    const measure = () => setMost(room() >= WHOLE ? WHOLE : Math.max(LEAST, rowsAndHalf(Math.floor((room() - EDGE) / ROW - 0.5))));
    /** Three rows can always be read: the page moves up when the keyboard leaves less. */
    const fit = () => {
      const short = Math.min(LEAST - room(), input.current!.getBoundingClientRect().top - ABOVE);
      if (short > 0) window.scrollBy({ top: short, behavior: "instant" });
      measure();
    };
    fit();
    seen?.addEventListener("resize", fit);
    seen?.addEventListener("scroll", measure);
    window.addEventListener("scroll", measure, { passive: true });
    return () => {
      seen?.removeEventListener("resize", fit);
      seen?.removeEventListener("scroll", measure);
      window.removeEventListener("scroll", measure);
    };
  }, [shown]);

  const close = () => {
    setOpen(false);
    setActive(-1);
  };
  const enter = () => {
    if (opensOnEntry) setOpen(true);
  };
  const take = (name: string) => {
    onValue(name);
    close();
  };
  const move = (to: number) => {
    setActive(to);
    document.getElementById(`${list}-${to}`)?.scrollIntoView?.({ block: "nearest" });
  };
  function pressed(event: React.KeyboardEvent) {
    if (event.nativeEvent.isComposing) return; // that Enter ends a word of the keyboard's own
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!shown) return setOpen(true);
      const step = event.key === "ArrowDown" ? 1 : -1;
      move(active < 0 && step < 0 ? names.length - 1 : (active + step + names.length) % names.length);
    } else if (event.key === "Enter" && shown) {
      const name = active >= 0 ? names[active] : sensible;
      if (name === undefined) return;
      event.preventDefault(); // it takes the name and does not send the form
      if (name !== null) take(name);
    } else if (event.key === "Escape" && open) close();
  }

  const box = "absolute inset-x-0 top-full z-30 mt-1 rounded-ctl border border-ctl-border bg-card";
  return (
    <div className="relative flex min-w-0 flex-col gap-1.5">
      <label htmlFor={field} className="text-xs font-semibold text-muted-foreground">
        {label}
      </label>
      <div className="relative flex min-w-0">
        <input
          ref={input}
          id={field}
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={shown}
          aria-controls={list}
          aria-activedescendant={shown && active >= 0 ? `${list}-${active}` : undefined}
          aria-required
          autoComplete="off"
          maxLength={maxLength}
          placeholder={placeholder}
          value={value}
          onChange={(e) => {
            onValue(e.target.value);
            setActive(-1);
            setOpen(true);
          }}
          onClick={enter}
          onFocus={enter}
          onBlur={close}
          onKeyDown={pressed}
          className={cn(className, end ? "pr-12" : undefined)}
        />
        {end ? <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center">{end}</span> : null}
      </div>
      <ul id={list} role="listbox" aria-label={listLabel} hidden={!shown} style={{ maxHeight: most }} className={cn(box, "overflow-y-auto overscroll-contain p-1")}>
        {names.map((name, i) => (
          <li
            key={name}
            id={`${list}-${i}`}
            role="option"
            aria-selected={i === active}
            onPointerDown={(e) => e.preventDefault()} // the field keeps the focus, so the list is still there for the click
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => take(name)}
            className={cn("flex min-h-11 cursor-pointer items-center gap-2.5 rounded-[6px] px-2.5 text-sm hover:bg-hover sm:min-h-9", i === active && "bg-hover")}
          >
            {mark?.(name)}
            <span className="min-w-0 break-words">{name}</span>
          </li>
        ))}
      </ul>
      {none === undefined ? null : (
        <p role="status" className={isEmpty ? cn(box, "px-3 py-3 text-sm") : "sr-only"}>
          {isEmpty ? none : ""}
        </p>
      )}
    </div>
  );
}
