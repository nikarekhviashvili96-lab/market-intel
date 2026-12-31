"use client";

// Who is compared is chosen with the site's one search field (the owner's order of 2026-12-30; SPEC-0026 REQ-2614): the companies on his list
// first, before he types too, then every other company the SEC knows. One that is not on the site is asked for as "Add" asks, marked
// for comparison only, and then stands in the address like the others: the address alone holds the choice, and the page looks again by
// itself until the reading has ended.
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ask } from "@/app/components/GenerateNewsletter";
import { TickerLogo } from "@/app/components/Logo";
import PendingButton from "@/app/components/PendingButton";
import SearchField, { type Taken } from "@/app/components/SearchField";
import { buttonClass } from "@/app/portfolio/ui";
import { BAD_TICKER, cleanTicker, sameListing, sameTicker, type CompanySuggestion } from "@/lib/companies/ask";
import { cn } from "@/lib/utils";
import { useLookAgain } from "../useLookAgain";

const HINT = "Two to four companies, yours first. One that is not on the site is read for this comparison only, which takes a few minutes.";
/** Suggestions shown at once. */
const MOST_ROWS = 8;

/** Asks the site's server to read a company for a comparison. Null: it is asked for, or was there already; else why not. */
async function askFor(ticker: string): Promise<string | null> {
  const { body } = await ask<object>("/api/companies/add", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ticker, comparison: true }) });
  return body.error ?? null;
}

const words = (text: string) => ` ${text.toUpperCase().replace(/['’]/g, "").replace(/[^A-Z0-9]+/g, " ").trim()}`;

/** `chosen`: the companies as the address names them; `tail`: the rest of the address; `left`: how long one of them may still be on its way. */
export default function CompareChoice({ chosen, tail, mine, most, left }: { chosen: string[]; tail: string; mine: CompanySuggestion[]; most: number; left: number | null }) {
  const router = useRouter();
  const [refused, setRefused] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [opening, startOpening] = useTransition();
  useLookAgain(left);

  const open = mine.filter(({ symbol }) => !chosen.includes(symbol));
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
    if (chosen.includes(key)) return no(`${key} is chosen already.`);
    setRefused(null);
    if (!suggestion?.site) {
      setSending(true);
      const why = await askFor(key);
      setSending(false);
      if (why) return no(why);
    }
    startOpening(() => router.push(`/companies/compare?companies=${[...chosen, key].map(encodeURIComponent).join(",")}${tail}`));
    return null;
  }

  if (chosen.length >= most) return <p className="type-meta px-1 text-ink-2 print:hidden" data-testid="compare-full">Four companies are the most: take one away to choose another.</p>;
  return (
    <div className="flex flex-col gap-2 print:hidden">
      <SearchField<CompanySuggestion>
        onAdd={choose}
        offered={offered}
        invalid={refused !== null}
        endpoint="/api/companies/search"
        id="compare-company"
        label="Company to compare"
        listLabel="Companies to compare"
        placeholder="Ticker or name, e.g. MSFT"
        same={sameListing}
        pick={(typed) => `No company has the ticker ${typed.toUpperCase()}: choose one of these.`}
        describedBy="compare-said"
        waits
        onType={() => setRefused(null)}
        inputClassName="min-h-11 text-[16px] sm:min-h-0"
        form={{ "aria-label": "Choose a company to compare", "data-testid": "compare-choose", noValidate: true }}
        row={(found) => (
          <>
            <TickerLogo ticker={found.site?.ticker ?? found.symbol} name={found.name} pictured={found.site !== null} />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-semibold">{found.name}</span>
              <span className="block text-xs text-muted-foreground">{[found.site ? found.site.ticker : found.symbol, found.exchange].filter(Boolean).join(" · ")}</span>
            </span>
            <span className="type-meta shrink-0 text-ink-2">{found.site === null ? "Is read first" : found.site.comparison ? "Read before" : "On your list"}</span>
          </>
        )}
        buttons={() => (
          <PendingButton pending={sending || opening} pendingText="Choosing…" className={buttonClass("primary", "transition-none")}>
            Choose
          </PendingButton>
        )}
      />
      <p id="compare-said" role={refused ? "alert" : "status"} className={cn("max-w-2xl text-sm", refused ? "text-down-text" : "text-muted-foreground")} data-testid="compare-said">
        {refused ?? HINT}
      </p>
    </div>
  );
}

/** Beside a reading that failed or never answered. */
export function ReadAgain({ ticker }: { ticker: string }) {
  const router = useRouter();
  const [why, setWhy] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [reading, startReading] = useTransition();
  const press = async () => {
    setSending(true);
    const no = await askFor(ticker);
    setSending(false);
    setWhy(no);
    if (!no) startReading(() => router.refresh());
  };
  return (
    <>
      <PendingButton type="button" onClick={press} pending={sending || reading} pendingText="Asking…" aria-label={`Try again: ${ticker}`} className={buttonClass("outline", "self-start transition-none")}>
        Try again
      </PendingButton>
      {why ? <span role="alert" className="type-meta text-down-text">{why}</span> : null}
    </>
  );
}
