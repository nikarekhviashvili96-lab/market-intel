"use client";

// The box on top of the list of companies (SPEC-0026 REQ-2602, REQ-2625; PLAN-0017 T9): the site's one search field over the companies
// the SEC knows (app/api/companies/search), "Add", and one line under them. A company that is on the site already opens its page.
// The line is what the last press was answered; without one it is what the site's server says of the company asked for last, so a page
// opened again says the same. While one is on its way the list is read again by itself, from the database alone, and stops at the
// moment the server named.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useState, useTransition } from "react";
import { ask } from "@/app/components/GenerateNewsletter";
import { TickerLogo } from "@/app/components/Logo";
import PendingButton from "@/app/components/PendingButton";
import SearchField, { type Taken } from "@/app/components/SearchField";
import { buttonClass } from "@/app/portfolio/ui";
import { BAD_TICKER, cleanTicker, sameListing, type CompanyLink, type CompanySuggestion, type Said } from "@/lib/companies/ask";
import { cn } from "@/lib/utils";

const LOOK_AGAIN_MS = 15_000;
const HINT = "A US company by its ticker or its name, at most ten new ones a day.";
/** `waits`: true only until the company asked for has an answer, which then takes its place. */
type Line = Omit<Said, "left"> & { waits?: boolean };

export default function AddCompany({ said }: { said: Said | null }) {
  const router = useRouter();
  const [answer, setAnswer] = useState<Line | null>(null);
  const [sending, setSending] = useState(false);
  const [reading, startReading] = useTransition();
  const line = useId();

  const left = said?.left ?? null;
  useEffect(() => {
    if (left === null) return;
    const end = Date.now() + left;
    const look = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    const timer = setInterval(() => {
      look();
      if (Date.now() > end) clearInterval(timer); // the look after the last moment brings the sentence that says so
    }, LOOK_AGAIN_MS);
    document.addEventListener("visibilitychange", look);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", look);
    };
  }, [left, router]);

  /** Null: it is on its way, or its page opens; "keep": refused, so what was typed stays in the box. */
  async function add({ symbol, suggestion }: Taken<CompanySuggestion>): Promise<null | "keep"> {
    if (suggestion?.site) {
      router.push(suggestion.site.href);
      return null;
    }
    const asked = cleanTicker(symbol);
    if (!asked) {
      setAnswer({ text: BAD_TICKER, link: null, bad: true });
      return "keep";
    }
    setAnswer(null);
    setSending(true); // the button answers at once and cannot be sent twice; the server holds a second press too
    const { status, body } = await ask<{ unsure?: string }>("/api/companies/add", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ticker: asked }) });
    setSending(false);
    if (body.error !== undefined) {
      const { error, link = null, stored } = body as { error: string; link?: CompanyLink | null; stored?: boolean };
      setAnswer({ text: error, link, bad: link === null, waits: stored });
      if (stored) startReading(() => router.refresh());
      return "keep";
    }
    if (status === 202 && body.unsure) setAnswer({ text: body.unsure, link: null, bad: false, waits: true });
    startReading(() => router.refresh());
    return status === 202 ? null : "keep";
  }

  const answered = answer?.waits && !reading && said !== null && left === null;
  const shown: Line = (answered ? null : answer) ?? said ?? { text: HINT, link: null, bad: false };
  return (
    <div className="flex flex-col gap-2">
      <SearchField<CompanySuggestion>
        onAdd={add}
        invalid={answer?.bad ?? false}
        endpoint="/api/companies/search"
        id="company-ticker"
        label="Ticker or company"
        listLabel="Matching companies"
        placeholder="Ticker or name, e.g. MSFT"
        same={sameListing}
        pick={(typed) => `No company has the ticker ${typed.toUpperCase()}: choose one of these.`}
        describedBy={line}
        waits
        onType={() => setAnswer(null)}
        // 16 px: under that a phone zooms into the box
        inputClassName="min-h-11 text-[16px] sm:min-h-0"
        form={{ "aria-label": "Add a company", "data-testid": "add-company", noValidate: true }}
        row={(found) => (
          <>
            {/* the picture only of a company that is on the site: the site has asked for that one already */}
            <TickerLogo ticker={found.site?.ticker ?? found.symbol} name={found.name} pictured={found.site !== null} />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-semibold">{found.name}</span>
              <span className="block text-xs text-muted-foreground">{[found.symbol, found.exchange].filter(Boolean).join(" · ")}</span>
            </span>
            {found.site ? <span className="type-meta shrink-0 text-ink-2">On the site</span> : null}
          </>
        )}
        buttons={() => (
          <PendingButton pending={sending || reading} pendingText="Adding…" className={buttonClass("primary", "transition-none")}>
            Add
          </PendingButton>
        )}
      />
      <p id={line} role={shown.bad ? "alert" : "status"} className={cn("max-w-2xl text-sm", shown.bad ? "text-down-text" : "text-muted-foreground")} data-testid="add-said">
        {shown.text}
        {shown.link ? (
          <>
            {" "}
            <Link href={shown.link.href} className="font-medium text-foreground underline underline-offset-2">
              Open {shown.link.name}
            </Link>
          </>
        ) : null}
      </p>
    </div>
  );
}
