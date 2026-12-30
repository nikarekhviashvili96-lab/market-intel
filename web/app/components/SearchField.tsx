"use client";

// The one field that searches while its reader types: the Watchlist's Add box (portfolio/TickerSearch.tsx) and the box on the list of companies
// (companies/AddCompany.tsx). From two characters typed, after a short pause, `endpoint` is asked for at most eight rows; a click, a tap
// or Enter takes one. Enter or the button on typed text takes the row that is exactly that, and otherwise shows the rows that match. A row
// with `refused` cannot be taken and says why. Keyboard: ↓ ↑ move, Enter chooses, Esc closes. A WAI-ARIA combobox.
// What a row shows and what becomes of a choice belong to the page, so a list of another kind needs only its own endpoint and row.
import { useId, useRef, useState } from "react";
import { inputClass } from "@/app/portfolio/ui";
import { MIN_QUERY } from "@/lib/ticker-search";
import { cn } from "@/lib/utils";

const DEBOUNCE_MS = 250;

export type Found = { symbol: string; refused?: string | null };
export type Taken<S extends Found> = { symbol: string; suggestion: S | null };
/** What the page says after a choice: null, it is done; rows to pick from instead; "keep": it was refused, so what was typed stays. */
export type After<S extends Found> = S[] | null | "keep";

type Props<S extends Found> = {
  onAdd: (choice: Taken<S>) => Promise<After<S>>;
  invalid: boolean;
  endpoint: string;
  id: string;
  /** The field's spoken name and that of the list under it. */
  label: string;
  listLabel: string;
  placeholder: string;
  row: (found: S) => React.ReactNode;
  /** Whether a row is exactly what was typed; by its symbol when not given. */
  same?: (typed: string, symbol: string) => boolean;
  /** Said when rows match and none is exactly what was typed. */
  pick: (typed: string) => string;
  /** The id of the line that says how the last choice went. */
  describedBy?: string;
  /** Typed text is taken only after the search has answered for it: for a list where a wrong guess leaves a trace. */
  waits?: boolean;
  /** The page's own rows for what is typed, for nothing typed too: they stand before those of the search. */
  offered?: (typed: string) => S[];
  /** Told at each keystroke. */
  onType?: () => void;
  inputClassName?: string;
  /** The buttons beside the field; `current` gives what is highlighted, else what is typed. */
  buttons: (current: () => string, say: (note: string) => void) => React.ReactNode;
  form?: { "aria-label"?: string; "data-testid"?: string; noValidate?: boolean };
};

export default function SearchField<S extends Found>(props: Props<S>) {
  const { onAdd, invalid, endpoint, id, label, listLabel, placeholder, row, pick, describedBy, waits, offered, onType, inputClassName, buttons, form } = props;
  const same = props.same ?? ((typed: string, symbol: string) => symbol === typed.trim().toUpperCase());
  const [text, setText] = useState("");
  const [items, setItems] = useState<S[]>([]);
  const [forText, setForText] = useState(""); // the text the shown items answer
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [note, setNote] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const listId = useId();
  const input = useRef<HTMLInputElement>(null);
  const pending = useRef<{ timer: number; ctrl: AbortController } | null>(null);
  const closing = useRef<number | undefined>(undefined); // the list closes a moment after the field is left
  const letters = useRef(0); // keystrokes so far
  const queued = useRef(false); // Enter was pressed before the search had answered

  /** What the highlighted row is called, else what is typed. */
  const current = (): string => (open && active >= 0 && items[active] && forText.toUpperCase() === text.trim().toUpperCase() ? items[active].symbol : text);

  /** Ask the search for what is typed, after a short pause; a newer keystroke cancels the older question. */
  function search(value: string, pause = DEBOUNCE_MS) {
    if (pending.current) {
      window.clearTimeout(pending.current.timer);
      pending.current.ctrl.abort();
      pending.current = null;
    }
    const q = value.trim();
    const own = offered?.(q) ?? [];
    if (q.length < MIN_QUERY) {
      setItems(own);
      setForText(q);
      setLoading(false);
      return;
    }
    const ctrl = new AbortController();
    setLoading(true);
    const timer = window.setTimeout(async () => {
      let found: S[] = own;
      try {
        const res = await fetch(`${endpoint}?q=${encodeURIComponent(q)}`, { signal: ctrl.signal });
        const body = (await res.json()) as { ok: true; suggestions: S[] } | { ok: false; message: string };
        if (ctrl.signal.aborted) return;
        found = [...own, ...((body.ok && body.suggestions) || []).filter((s) => !own.some((one) => same(one.symbol, s.symbol)))];
        setItems(found);
        setForText(q);
        setNote(body.ok ? null : (body.message ?? null));
        setActive(found.findIndex((s) => same(q, s.symbol)));
      } catch {
        if (!ctrl.signal.aborted) setNote("Search is not answering right now — type the full ticker and press Add.");
      } finally {
        if (!ctrl.signal.aborted) {
          setLoading(false);
          if (queued.current) take(q, found);
        }
      }
    }, pause);
    pending.current = { timer, ctrl };
  }

  function choose(s: S) {
    if (s.refused) {
      setNote(s.refused);
      return;
    }
    void finish({ symbol: s.symbol, suggestion: s });
  }

  async function finish(choice: Taken<S>) {
    const typed = text || choice.symbol;
    const answered = { items, forText };
    const before = letters.current;
    queued.current = false;
    setText("");
    search("");
    setOpen(false);
    setActive(-1);
    setNote(null);
    const near = await onAdd(choice);
    if (near === "keep") {
      if (letters.current !== before) return; // he has typed on meanwhile
      // with the rows that answer it: without them the next Enter would take a name for a ticker
      setText(typed);
      setItems(answered.items);
      setForText(answered.forText);
    } else if (near?.length) {
      // the server's listings for a typed symbol it could not find exactly: shown to pick from
      setText(typed);
      setItems(near);
      setForText(typed.trim());
      setActive(near.findIndex((x) => !x.refused));
      setOpen(true);
      input.current?.focus();
    }
  }

  /** Typed text, with the rows that answer it: the one that is exactly it, else the rows to pick from, else the text itself. */
  function take(typed: string, found: S[]) {
    queued.current = false;
    const exact = found.find((s) => same(typed, s.symbol));
    if (exact) return choose(exact);
    if (found.length) {
      // nothing is called exactly this: show the ones that match instead of adding a ticker nobody knows. A press on the button has just
      // left the field, so the closing it began is called off
      window.clearTimeout(closing.current);
      input.current?.focus();
      setOpen(true);
      setActive(found.findIndex((s) => !s.refused));
      setNote(pick(typed));
      return;
    }
    void finish({ symbol: typed, suggestion: null });
  }

  function submitTyped() {
    const typed = text.trim();
    if (!typed) return void onAdd({ symbol: "", suggestion: null }); // the parent says what to type
    const answered = forText.toUpperCase() === typed.toUpperCase() && !loading;
    if (waits && loading) {
      queued.current = true;
      search(text, 0); // ask at once instead of after the pause
      return;
    }
    take(typed, answered ? items : []);
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      if (!items.length) return;
      e.preventDefault();
      setOpen(true);
      const n = items.length;
      setActive((a) => (e.key === "ArrowDown" ? (a + 1) % n : a <= 0 ? n - 1 : a - 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      // the highlighted row counts only while the list answers what is typed now (typing on makes it stale)
      const fresh = forText.toUpperCase() === text.trim().toUpperCase() && !loading;
      if (open && fresh && active >= 0 && items[active]) choose(items[active]);
      else submitTyped();
    } else if (e.key === "Escape") {
      queued.current = false;
      setOpen(false);
      setActive(-1);
    }
  }

  function show() {
    if (offered && !text) search("");
    setOpen(true);
  }

  const showList = open && items.length > 0 && (text.trim().length >= MIN_QUERY || offered !== undefined);
  const optionId = (i: number) => `${listId}-o${i}`;

  return (
    <form
      {...form}
      onSubmit={(e) => {
        e.preventDefault();
        submitTyped();
      }}
      className="flex flex-col gap-2"
    >
      <div className="flex gap-2">
        <div className="relative min-w-0 flex-1 sm:max-w-md sm:flex-none sm:basis-md">
          <label htmlFor={id} className="sr-only">
            {label}
          </label>
          <input
            ref={input}
            id={id}
            name="ticker"
            role="combobox"
            aria-expanded={showList}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={showList && active >= 0 ? optionId(active) : undefined}
            aria-describedby={describedBy}
            aria-invalid={invalid || undefined}
            placeholder={placeholder}
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="characters"
            spellCheck={false}
            enterKeyHint="go"
            maxLength={40}
            value={text}
            onChange={(e) => {
              queued.current = false;
              letters.current += 1;
              setText(e.target.value);
              search(e.target.value);
              setActive(-1);
              setOpen(true);
              setNote(null);
              onType?.();
            }}
            onFocus={show}
            onClick={show} // after a choice the field still has the cursor, so it is not entered again
            onBlur={() => { closing.current = window.setTimeout(() => setOpen(false), 120); }}
            onKeyDown={onKeyDown}
            className={cn(inputClass, "w-full", inputClassName)}
          />
          {showList ? (
            <ul
              id={listId}
              role="listbox"
              aria-label={listLabel}
              data-testid="ticker-suggestions"
              className="absolute top-full right-0 left-0 z-30 mt-1 max-h-[min(26rem,60vh)] overflow-y-auto rounded-panel border bg-popover p-1 text-popover-foreground shadow-lg"
            >
              {items.map((s, i) => (
                <li
                  key={s.symbol}
                  id={optionId(i)}
                  role="option"
                  aria-selected={i === active}
                  aria-disabled={s.refused ? true : undefined}
                  data-symbol={s.symbol}
                  onMouseDown={(e) => e.preventDefault()}
                  onMouseEnter={() => setActive(i)}
                  onClick={() => choose(s)}
                  className={`flex min-h-11 cursor-pointer items-center gap-3 rounded-ctl px-3 py-2 text-sm ${
                    i === active ? "bg-hover text-foreground" : ""
                  } ${s.refused ? "cursor-not-allowed opacity-60" : ""}`}
                >
                  {row(s)}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
        {buttons(current, setNote)}
      </div>
      <p className="sr-only" role="status" aria-live="polite">
        {showList ? `${items.length} listings found` : loading ? "Searching…" : ""}
      </p>
      {note ? <p className="text-sm text-[var(--down-text)]" role="status" data-testid="search-note">{note}</p> : null}
    </form>
  );
}
