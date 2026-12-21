// A country of the Economy section, /economy/<country> (SPEC-0017 REQ-1702, REQ-1703): the one page every country is
// drawn by, from its entry in lib/economy/countries.ts. The address is matched against that list before anything is
// read — an address that is not in it is "not found". Read per request as the logged-in user through row-level
// security, through the same kept readers as before the move (lib/cached.ts: keyed by series, news source and role,
// never by address).
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { NoAccessBody, PageHeader } from "@/app/components/Page";
import { cachedFeed as loadFeed, cachedMany as loadMany } from "@/lib/cached";
import { COUNTRIES, countryOf, type Country } from "@/lib/economy/countries";
import { createClient } from "@/lib/supabase/server";
import CountryView, { CountrySkeleton, newsRegionOf, windowsOf } from "../CountryView";

type Params = Promise<{ country: string }>;

/** The countries of the list: their frames (title and description) are ready before a request arrives. */
export function generateStaticParams() {
  return COUNTRIES.map((c) => ({ country: c.slug }));
}

/** The frame first (SPEC-0016 REQ-1606). The country is in the address, known before any read; it is matched here,
 *  above every placeholder, so an address that is not in the list is answered "not found" (404) and nothing else. */
export default async function CountryRoute({ params }: { params: Params }) {
  const entry = countryOf((await params).country);
  if (!entry) notFound();
  return (
    <main className="flex flex-col gap-8">
      <PageHeader section={entry.mark} title={entry.heading} description={entry.description} />
      <Suspense fallback={<CountrySkeleton entry={entry} />}>
        <Blocks entry={entry} />
      </Suspense>
    </main>
  );
}

async function Blocks({ entry }: { entry: Country }) {
  const supabase = await createClient(); // request time first (connection()), then the clock
  const now = new Date();
  const region = newsRegionOf(entry);
  const [loaded, news] = await Promise.all([
    loadMany(supabase, windowsOf(entry, now.toISOString().slice(0, 10))),
    entry.news && region ? loadFeed(supabase, "news", region.sources, entry.news.read, region.id) : null,
  ]);
  if (loaded.kind === "no-role") return <NoAccessBody />;
  return <CountryView entry={entry} series={loaded.series} role={loaded.role} news={news} now={now} />;
}
