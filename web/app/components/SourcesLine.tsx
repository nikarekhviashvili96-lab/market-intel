// "Sources go in one small line at the end of the page" (the owner's order of 2026-12-26): every credit line of a
// page, each a sentence of its own, running on in one small line (12 px), with FRED's notice and Terms of Use when some
// data came from FRED, and the account's links at the right. The country pages draw the same line themselves
// (economy/CountryView.tsx); this is that line for the other pages. `children`: a small fact that stood in a page's
// old description and belongs with the sources.
import { AccountLinks } from "./AppNav";
import { FRED_API_NOTICE, FRED_TERMS_URL, TERMS_ACCEPTANCE } from "@/lib/registry";

export default function SourcesLine({ credits, fred, children }: { credits: string[]; fred: boolean; children?: React.ReactNode }) {
  return (
    <footer className="type-meta flex flex-col gap-2 text-ink-3 sm:flex-row sm:items-start sm:justify-between">
      <div data-testid="sources" className="max-w-3xl [&>p]:mr-1.5 [&>p]:inline">
        {children}
        {credits.map((c) => (
          <p key={c}>{c}.</p>
        ))}
        {fred ? (
          <>
            <p>{FRED_API_NOTICE}</p>
            <p>
              {TERMS_ACCEPTANCE}{" "}
              <a href={FRED_TERMS_URL} className="inline-flex min-h-11 items-center text-primary underline underline-offset-2 sm:min-h-0" rel="noopener noreferrer">
                FRED Terms of Use
              </a>
              .
            </p>
          </>
        ) : null}
      </div>
      <AccountLinks />
    </footer>
  );
}
