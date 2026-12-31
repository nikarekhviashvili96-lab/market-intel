"use client";

// The Watchlist's Add box with search (owner, 2026-12-11): the site's one search field (components/SearchField.tsx) over the listings of
// Yahoo (app/api/ticker-search) — symbol, name, exchange, type, currency and latest price. Choosing one
// adds that exact symbol; Add (or Enter) on typed text adds it when it is a listing, and otherwise shows the listings
// that match instead (VWRA → VWRA.L). A listing that cannot be added (a cryptocurrency, a currency with no official
// rate) is shown greyed out with the reason. "Open" opens the company page of the highlighted listing, else of what is typed.
import { useRouter } from "next/navigation";
import SearchField, { type Taken } from "@/app/components/SearchField";
import { readableName } from "@/lib/companies/names";
import { companyHref } from "@/lib/company/format";
import { localMoney } from "@/lib/fx";
import { normaliseTicker } from "@/lib/ticker";
import type { Suggestion } from "@/lib/ticker-search";
import { buttonClass } from "./ui";

const KIND_LABEL: Record<string, string> = { stock: "Stock", ETF: "ETF", fund: "Fund", index: "Index" };

export type Choice = Taken<Suggestion>;

export default function TickerSearch({
  onAdd,
  invalid,
}: {
  /** Adds the symbol (with the listing it came from, when chosen from the list); resolves to the listings the server
   *  sent back for a typed symbol it could not find exactly, if any. */
  onAdd: (choice: Choice) => Promise<Suggestion[] | null>;
  invalid: boolean;
}) {
  const router = useRouter();

  /** Opens the company page (SPEC-0011 REQ-1118). */
  function openPage(symbol: string, say: (note: string) => void) {
    const n = normaliseTicker(symbol);
    if (!n.ok) return say(n.message);
    router.push(companyHref(n.ticker));
  }

  return (
    <SearchField<Suggestion>
      onAdd={onAdd}
      invalid={invalid}
      endpoint="/api/ticker-search"
      id="watch-ticker"
      label="Ticker or company"
      listLabel="Matching listings"
      placeholder="Add a ticker or company, e.g. MSFT, VWRA, Lion Finance"
      pick={(typed) => `No listing is called ${typed.toUpperCase()} exactly — pick one of these.`}
      row={(s) => (
        <>
          <span className="min-w-0 flex-1">
            <span className="flex items-baseline gap-2">
              <span className="font-semibold">{s.symbol}</span>
              <span className="truncate text-xs text-muted-foreground">{s.kind === "stock" ? readableName(s.name) : s.name}</span>
            </span>
            <span className="block text-xs text-muted-foreground">
              {[s.exchange, s.kind ? KIND_LABEL[s.kind] : null, s.currency].filter(Boolean).join(" · ")}
            </span>
            {s.refused ? <span className="block text-xs text-[var(--down-text)]">{s.refused}</span> : null}
          </span>
          {s.price !== null && s.currency ? (
            <span className="shrink-0 text-right text-xs tabular-nums">{s.kind === "index" ? s.price.toLocaleString("en-US", { maximumFractionDigits: 2 }) : localMoney(s.price, s.currency)}</span>
          ) : null}
        </>
      )}
      buttons={(current, say) => (
        <>
          <button type="submit" className={buttonClass("primary")}>
            Add
          </button>
          <button type="button" className={buttonClass("outline")} onClick={() => openPage(current(), say)} title="Open the company page">
            Open
          </button>
        </>
      )}
    />
  );
}
