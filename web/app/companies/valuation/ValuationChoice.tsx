"use client";

// The company to value is chosen with the site's one search field, as in Compare (the owner's order of 2027-01-01): the companies on his list
// first, before he types too, then what the search finds. A choice opens that company's lab at its own address and carries nothing over:
// the values of a valuation stand in the address, and the new address has none.
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { TickerLogo } from "@/app/components/Logo";
import PendingButton from "@/app/components/PendingButton";
import SearchField, { type Taken } from "@/app/components/SearchField";
import { buttonClass } from "@/app/portfolio/ui";
import { BAD_TICKER, cleanTicker, sameListing, sameTicker, type CompanySuggestion } from "@/lib/companies/ask";
import { cn } from "@/lib/utils";

/** Suggestions shown at once. */
const MOST_ROWS = 8;
const NOT_ON_SITE = (name: string): string => `${name} is not on the site yet: add it on the list of companies first, then it can be valued here.`;
const words = (text: string) => ` ${text.toUpperCase().replace(/['’]/g, "").replace(/[^A-Z0-9]+/g, " ").trim()}`;

/** `mine`: the companies of his list; `current`: the one whose lab is open, as the address names it, which is not offered again. */
export default function ValuationChoice({ mine, current = null, label = "Company to value" }: { mine: CompanySuggestion[]; current?: string | null; label?: string }) {
  const router = useRouter();
  const [refused, setRefused] = useState<string | null>(null);
  const [opening, startOpening] = useTransition();
  const open = mine.filter(({ symbol }) => symbol !== current);
  const offered = (typed: string) => {
    const asked = words(typed);
    return open.filter((one) => asked === " " || words(one.symbol).startsWith(asked) || words(one.name).includes(asked) || words(one.legal ?? "").includes(asked)).slice(0, MOST_ROWS);
  };

  async function choose({ symbol, suggestion }: Taken<CompanySuggestion>): Promise<null | "keep"> {
    const no = (text: string) => {
      setRefused(text);
      return "keep" as const;
    };
    const typed = cleanTicker(symbol);
    // one that is there is named as its page's address names it: by its ticker, or by its id when it has none
    const key = suggestion?.site ? decodeURIComponent(suggestion.site.href.split("/").pop()!) : typed && sameTicker(typed);
    if (!key) return no(BAD_TICKER);
    if (suggestion && !suggestion.site) return no(NOT_ON_SITE(suggestion.name));
    setRefused(null);
    startOpening(() => router.push(`/companies/${encodeURIComponent(key)}/valuation`));
    return null;
  }

  return (
    <div className="flex flex-col gap-2 print:hidden">
      <SearchField<CompanySuggestion>
        onAdd={choose}
        offered={offered}
        invalid={refused !== null}
        endpoint="/api/companies/search"
        id="valuation-company"
        label={label}
        listLabel="Companies to value"
        placeholder="Ticker or name, e.g. MSFT"
        same={sameListing}
        pick={(typed) => `No company has the ticker ${typed.toUpperCase()}: choose one of these.`}
        describedBy="valuation-said"
        waits
        onType={() => setRefused(null)}
        inputClassName="min-h-11 text-[16px] sm:min-h-0"
        form={{ "aria-label": label, "data-testid": "valuation-choose", noValidate: true }}
        row={(found) => (
          <>
            <TickerLogo ticker={found.site?.ticker ?? found.symbol} name={found.name} pictured={found.site !== null} />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-semibold">{found.name}</span>
              <span className="block text-xs text-muted-foreground">{[found.site ? found.site.ticker : found.symbol, found.exchange].filter(Boolean).join(" · ")}</span>
            </span>
            <span className="type-meta shrink-0 text-ink-2">{found.site === null ? "Not on the site" : found.site.comparison ? "Read before" : "On your list"}</span>
          </>
        )}
        buttons={() => (
          <PendingButton pending={opening} pendingText="Opening…" className={buttonClass("primary", "transition-none")}>
            Open
          </PendingButton>
        )}
      />
      <p id="valuation-said" role={refused ? "alert" : "status"} className={cn("max-w-2xl text-sm", refused ? "text-down-text" : "sr-only")} data-testid="valuation-said">
        {refused ?? ""}
      </p>
    </div>
  );
}
