"use client";

// The topic of a Research report: one field where anything can be typed, with the list's names as suggestions (the owner's
// order of 2026-12-29, point 2). A combobox as the ARIA practices describe it: the list opens with the field, the arrows
// move in it, Enter takes a name, Escape closes it; what is typed is never changed by itself.
import { useId, useState } from "react";
import { TOPIC_MAX, TOPICS } from "@/lib/research-request";
import { cn } from "@/lib/utils";

const NAMES: string[] = Object.values(TOPICS);

export default function TopicField({ value, onValue, className }: { value: string; onValue: (value: string) => void; className: string }) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const list = useId();
  const field = useId();

  const words = value.trim().toLowerCase();
  const whole = NAMES.some((name) => name.toLowerCase() === words); // a name taken: the others are offered again
  const names = whole ? NAMES : NAMES.filter((name) => name.toLowerCase().includes(words));
  const shown = open && names.length > 0;

  const close = () => {
    setOpen(false);
    setActive(-1);
  };
  const take = (name: string) => {
    onValue(name);
    close();
  };
  function pressed(event: React.KeyboardEvent) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!shown) return setOpen(true);
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive(active < 0 && step < 0 ? names.length - 1 : (active + step + names.length) % names.length);
    } else if (event.key === "Enter" && shown && active >= 0) {
      event.preventDefault(); // it takes the name and does not send the form
      take(names[active]);
    } else if (event.key === "Escape" && shown) close();
  }

  return (
    <div className="relative flex min-w-0 flex-col gap-1.5">
      <label htmlFor={field} className="text-xs font-semibold text-muted-foreground">
        Topic
      </label>
      <input
        id={field}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={shown}
        aria-controls={list}
        aria-activedescendant={shown && active >= 0 ? `${list}-${active}` : undefined}
        aria-required
        autoComplete="off"
        maxLength={TOPIC_MAX}
        placeholder="Type anything, or choose from the list"
        value={value}
        onChange={(e) => {
          onValue(e.target.value);
          setActive(-1);
          setOpen(true);
        }}
        onClick={() => setOpen(true)}
        onFocus={() => setOpen(true)}
        onBlur={close}
        onKeyDown={pressed}
        className={className}
      />
      <ul id={list} role="listbox" aria-label="Topics" hidden={!shown} className="absolute inset-x-0 top-full z-30 mt-1 max-h-72 overflow-y-auto rounded-ctl border border-ctl-border bg-card p-1">
        {names.map((name, i) => (
          <li
            key={name}
            id={`${list}-${i}`}
            role="option"
            aria-selected={i === active}
            onPointerDown={(e) => e.preventDefault()} // the field keeps the focus, so the list is still there for the click
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => take(name)}
            className={cn("flex min-h-11 cursor-pointer items-center rounded-[6px] px-2.5 text-sm hover:bg-hover sm:min-h-9", i === active && "bg-hover")}
          >
            {name}
          </li>
        ))}
      </ul>
    </div>
  );
}
