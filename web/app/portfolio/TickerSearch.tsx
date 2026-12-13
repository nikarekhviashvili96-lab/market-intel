"use client";

// The Watchlist's Add box with search (owner, 2026-12-11): from two characters typed, after a short pause, up to eight
// listings from Yahoo (app/api/ticker-search) — symbol, name, exchange, type, currency and latest price. Choosing one
// adds that exact symbol; Add (or Enter) on typed text adds it when it is a listing, and otherwise shows the listings
// that match instead (VWRA → VWRA.L). A listing that cannot be added (a cryptocurrency, a currency with no official
// rate) is shown greyed out with the reason. Keyboard: ↓ ↑ move, Enter chooses, Esc closes. A WAI-ARIA combobox.
import { useRouter } from "next/navigation";
import { useId, useRef, useState } from "react";
import { companyHref } from "@/lib/company/format";
import { localMoney } from "@/lib/fx";
import { normaliseTicker } from "@/lib/ticker";
import { exactMatch, MIN_QUERY, type SearchResult, type Suggestion } from "@/lib/ticker-search";
import { buttonClass, inputClass } from "./ui";

const KIND_LABEL: Record<string, string> = { stock: "Stock", ETF: "ETF", fund: "Fund", index: "Index" };
const DEBOUNCE_MS = 250;

export type Choice = { symbol: string; suggestion: Suggestion | null };

export default function TickerSearch({
  onAdd,
  invalid,
}: {
  /** Adds the symbol (with the listing it came from, when chosen from the list); resolves to the listings the server
   *  sent back for a typed symbol it could not find exactly, if any. */
  onAdd: (choice: Choice) => Promise<Suggestion[] | null>;
  invalid: boolean;
}) {
  const [text, setText] = useState("");
  const [items, setItems] = useState<Suggestion[]>([]);
  const [forText, setForText] = useState(""); // the text the shown items answer
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [note, setNote] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const listId = useId();
  const input = useRef<HTMLInputElement>(null);
  const pending = useRef<{ timer: number; ctrl: AbortController } | null>(null);
  const router = useRouter();

  /** Opens the company page (SPEC-0011 REQ-1118) of the highlighted listing, else of what is typed. */
  function openPage() {
    const picked = open && active >= 0 && items[active] && forText.toUpperCase() === text.trim().toUpperCase() ? items[active].symbol : null;
    const n = normaliseTicker(picked ?? text);
    if (!n.ok) return setNote(n.message);
    router.push(companyHref(n.ticker));
  }

  /** Ask the search for what is typed, after a short pause; a newer keystroke cancels the older question. */
  function search(value: string) {
    if (pending.current) {
      window.clearTimeout(pending.current.timer);
      pending.current.ctrl.abort();
      pending.current = null;
    }
    const q = value.trim();
    if (q.length < MIN_QUERY) {
      setItems([]);
      setLoading(false);
      return;
    }
    const ctrl = new AbortController();
    setLoading(true);
    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch(`/api/ticker-search?q=${encodeURIComponent(q)}`, { signal: ctrl.signal });
        const body = (await res.json()) as SearchResult;
        if (ctrl.signal.aborted) return;
        setItems(body.ok ? body.suggestions : []);
        setForText(q);
        setNote(body.ok ? null : body.message);
        setActive(body.ok ? body.suggestions.findIndex((s) => s.symbol === q.toUpperCase()) : -1);
      } catch {
        if (!ctrl.signal.aborted) setNote("Search is not answering right now — type the full ticker and press Add.");
      } finally {
        if (!ctrl.signal.aborted) setLoading(false);
      }
    }, DEBOUNCE_MS);
    pending.current = { timer, ctrl };
  }

  function choose(s: Suggestion) {
    if (s.refused) {
      setNote(s.refused);
      return;
    }
    void finish({ symbol: s.symbol, suggestion: s });
  }

  async function finish(choice: Choice) {
    const typed = text;
    setText("");
    search("");
    setOpen(false);
    setActive(-1);
    setNote(null);
    const near = await onAdd(choice);
    if (near?.length) {
      // the server's listings for a typed symbol it could not find exactly: shown to pick from
      setText(typed);
      setItems(near);
      setForText(typed.trim());
      setActive(near.findIndex((x) => !x.refused));
      setOpen(true);
      input.current?.focus();
    }
  }

  function submitTyped() {
    const typed = text.trim();
    if (!typed) return void onAdd({ symbol: "", suggestion: null }); // the parent says what to type
    const answered = forText.toUpperCase() === typed.toUpperCase() && !loading;
    const exact = answered ? exactMatch(typed, items) : null;
    if (exact) return choose(exact);
    if (answered && items.length) {
      // no listing is called exactly this: show the ones that match instead of adding a ticker Yahoo does not know
      setOpen(true);
      setActive(items.findIndex((s) => !s.refused));
      setNote(`No listing is called ${typed.toUpperCase()} exactly — pick one of these.`);
      return;
    }
    void finish({ symbol: typed, suggestion: null });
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
      // the highlighted listing counts only while the list answers what is typed now (typing on makes it stale)
      const current = forText.toUpperCase() === text.trim().toUpperCase() && !loading;
      if (open && current && active >= 0 && items[active]) choose(items[active]);
      else submitTyped();
    } else if (e.key === "Escape") {
      setOpen(false);
      setActive(-1);
    }
  }

  const showList = open && items.length > 0 && text.trim().length >= MIN_QUERY;
  const optionId = (i: number) => `${listId}-o${i}`;

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submitTyped();
      }}
      className="flex flex-col gap-2"
    >
      <div className="flex gap-2">
        <div className="relative min-w-0 flex-1 sm:max-w-md sm:flex-none sm:basis-md">
          <label htmlFor="watch-ticker" className="sr-only">
            Ticker or company
          </label>
          <input
            ref={input}
            id="watch-ticker"
            name="ticker"
            role="combobox"
            aria-expanded={showList}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={showList && active >= 0 ? optionId(active) : undefined}
            aria-invalid={invalid || undefined}
            placeholder="Add a ticker or company, e.g. MSFT, VWRA, Lion Finance"
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="characters"
            spellCheck={false}
            enterKeyHint="go"
            maxLength={40}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              search(e.target.value);
              setActive(-1);
              setOpen(true);
              setNote(null);
            }}
            onFocus={() => setOpen(true)}
            onBlur={() => window.setTimeout(() => setOpen(false), 120)}
            onKeyDown={onKeyDown}
            className={`${inputClass} w-full`}
          />
          {showList ? (
            <ul
              id={listId}
              role="listbox"
              aria-label="Matching listings"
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
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline gap-2">
                      <span className="font-semibold">{s.symbol}</span>
                      <span className="truncate text-xs text-muted-foreground">{s.name}</span>
                    </span>
                    <span className="block text-xs text-muted-foreground">
                      {[s.exchange, s.kind ? KIND_LABEL[s.kind] : null, s.currency].filter(Boolean).join(" · ")}
                    </span>
                    {s.refused ? <span className="block text-xs text-[var(--down-text)]">{s.refused}</span> : null}
                  </span>
                  {s.price !== null && s.currency ? (
                    <span className="shrink-0 text-right text-xs tabular-nums">{s.kind === "index" ? s.price.toLocaleString("en-US", { maximumFractionDigits: 2 }) : localMoney(s.price, s.currency)}</span>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
        <button type="submit" className={buttonClass("primary")}>
          Add
        </button>
        <button type="button" className={buttonClass("outline")} onClick={openPage} title="Open the company page">
          Open
        </button>
      </div>
      <p className="sr-only" role="status" aria-live="polite">
        {showList ? `${items.length} listings found` : loading ? "Searching…" : ""}
      </p>
      {note ? <p className="text-sm text-[var(--down-text)]" data-testid="search-note">{note}</p> : null}
    </form>
  );
}
