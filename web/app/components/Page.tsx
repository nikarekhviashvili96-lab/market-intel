// The parts every data page shares, so /, /economy, /georgia and /series look like one site: the page title, a
// section card for a chart, the tile grid, the sources footer and the account links.
import { SignalMark, type SignalSection } from "./SignalMark";
import { AccountLinks } from "./AppNav";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { keepCase } from "@/lib/keep-case";
import { FRED_API_NOTICE, FRED_TERMS_URL, TERMS_ACCEPTANCE } from "@/lib/registry";

export function PageHeader({
  title,
  description,
  section,
}: {
  title: string;
  description?: string;
  /** a Markets section: its Signal marker (the lit cell moves per section) sits beside the title */
  section?: SignalSection;
}) {
  return (
    <header className="flex flex-col gap-1">
      <div className="flex items-center gap-3">
        {section ? <SignalMark size={28} section={section} label={title} className="shrink-0" /> : null}
        <h1 className="font-serif text-[32px] leading-tight font-semibold sm:text-[44px] dark:text-lg dark:font-bold dark:text-accent sm:dark:text-lg">{title}</h1>
      </div>
      {description ? <p className="max-w-2xl font-serif text-[19px] text-ink-2 dark:text-xs">{description}</p> : null}
    </header>
  );
}

export function ChartCard({
  label,
  title,
  caption,
  children,
}: {
  label: string;
  title: string;
  caption: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section aria-label={label} className="h-full min-w-0">
      <Card className="h-full gap-3">
        <CardHeader className="dark:border-b dark:bg-bar dark:py-2 dark:-mt-4 dark:rounded-t-panel dark:pt-3">
          <CardTitle>
            <h2 className={`section-title ${keepCase(title)}`}>{title}</h2>
          </CardTitle>
          <CardDescription className="text-xs leading-relaxed">{caption}</CardDescription>
        </CardHeader>
        <CardContent className="px-2 sm:px-4">{children}</CardContent>
      </Card>
    </section>
  );
}

export const TILE_COLUMNS = "grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4";

export function TileGrid({ label, title, children }: { label: string; title?: string; children: React.ReactNode }) {
  return (
    <section aria-label={label} className="flex flex-col gap-3">
      {title ? (
        <h2 className="section-title">{title}</h2>
      ) : null}
      {/* one column on a phone, two from 768 px, three from 1024, four from 1280 (D-039, owner 2026-12-08) */}
      <div className={TILE_COLUMNS}>{children}</div>
    </section>
  );
}

export function NoData({ children = "No data has been loaded yet." }: { children?: React.ReactNode }) {
  return <p className="px-2 py-10 text-center text-sm text-muted-foreground">{children}</p>;
}

/** The credit lines; FRED's notice and terms only when some data came from FRED (an NBG or Geostat page names its own). */
export function SourcesFooter({ credits, fred }: { credits: string[]; fred: boolean }) {
  return (
    <footer className="flex flex-col gap-4 border-t pt-6 text-xs text-muted-foreground sm:flex-row sm:items-start sm:justify-between">
      <div className="flex max-w-3xl flex-col gap-1.5">
        {credits.map((c) => (
          <p key={c}>{c}.</p>
        ))}
        {fred ? (
          <>
            <p>{FRED_API_NOTICE}</p>
            <p>
              {TERMS_ACCEPTANCE}{" "}
              <a
                href={FRED_TERMS_URL}
                className="inline-flex min-h-11 items-center text-primary underline underline-offset-2 sm:min-h-0"
                rel="noopener noreferrer"
              >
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

/** For a page whose frame (its `<main>` and title) is already on screen: the message alone. */
export function NoAccessBody() {
  return (
    <>
      <p>Your account does not have access yet. Please ask the site owner.</p>
      <AccountLinks />
    </>
  );
}

export function NoAccess() {
  return (
    <main className="flex flex-col gap-4">
      <NoAccessBody />
    </main>
  );
}
