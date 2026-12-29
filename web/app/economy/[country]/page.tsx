// A country of the Economy section, /economy/<country> (SPEC-0017 REQ-1702, REQ-1703): the one page every country is
// drawn by, from its entry in lib/economy/countries.ts. The address is matched against that list before anything is
// read — an address that is not in it is "not found". Read per request as the logged-in user through row-level
// security, through the same kept readers as before the move (lib/cached.ts: keyed by series, news source and role,
// never by address).
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { SectionTabs } from "@/app/components/AppNav";
import FlagMark from "@/app/components/FlagMark";
import { TabRow } from "@/app/components/Menu";
import { NoAccessCard } from "@/app/components/SectionCard";
import { PageTitle } from "@/app/components/PageTitle";
import { BandCredit } from "@/app/components/PhotoCredits";
import { SignalMark } from "@/app/components/SignalMark";
import { TilesSkeleton } from "@/app/components/Skeleton";
import { cachedCountryNews, cachedFeed as loadFeed, cachedMany as loadMany } from "@/lib/cached";
import { bandOf, flagOf, flagsOf } from "@/lib/country-faces";
import { COUNTRIES, countryOf, GROUP_NAMES, type Country, type CountryGroup } from "@/lib/economy/countries";
import { listedCountries } from "@/lib/economy/listed";
import { policyOf } from "@/lib/economy/policy-rate";
import { policyReadOf } from "@/lib/economy/policy-read";
import { loadCountryAnalysis } from "@/lib/load-country-analysis";
import { roleAnswer } from "@/lib/role";
import { createClient } from "@/lib/supabase/server";
import CountryView, { CountrySkeleton, newsRegionOf, windowsOf, type StoredNews } from "../CountryView";

type Params = Promise<{ country: string }>;

/** The countries of the list: their frames (title and description) are ready before a request arrives. */
export function generateStaticParams() {
  return COUNTRIES.map((c) => ({ country: c.slug }));
}

/** The frame first (SPEC-0016 REQ-1606). The country is in the address, known before any read; it is matched here,
 *  above every placeholder, so an address that is not in the list gets the site's "not found" page and nothing
 *  else (the answer's status is 200: the frame has left by then — PLAN-0010, deviations). */
export default async function CountryRoute({ params }: { params: Params }) {
  const entry = countryOf((await params).country);
  if (!entry) notFound();
  if (entry.ownerOnly) {
    return (
      <Suspense fallback={<Waiting />}>
        <OwnerCountry entry={entry} />
      </Suspense>
    );
  }
  if (!entry.group) return <CountryPage entry={entry} />;
  return (
    <Suspense fallback={<Waiting />}>
      <GroupCountry entry={entry} group={entry.group} />
    </Suspense>
  );
}

/** Before it is known whether the reader has the page: grey shapes that say nothing about it. */
function Waiting() {
  return (
    <main className="flex flex-col gap-8">
      <TilesSkeleton count={3} />
    </main>
  );
}

/** A page that is the owner's alone (SPEC-0024 REQ-2405; PLAN-0015 T2): the role is asked before the frame, which names
 *  the country, and anyone but the owner gets "not found". Hiding the tab alone would protect nothing. */
async function OwnerCountry({ entry }: { entry: Country }) {
  const supabase = await createClient(); // request time first (connection())
  const { data } = await roleAnswer(supabase);
  if (data !== "owner") notFound();
  return <CountryPage entry={entry} />;
}

/** A country of a group is a page only for a reader who sees at least three of its key figures (SPEC-0018 REQ-1803,
 *  REQ-1806); for anyone else the address is "not found". So that is asked before the frame, which names the country. */
async function GroupCountry({ entry, group }: { entry: Country; group: CountryGroup }) {
  const supabase = await createClient(); // request time first (connection()), then the clock
  const listed = await listedCountries(supabase, group, new Date());
  if (listed.kind === "readable" && !listed.countries.includes(entry)) notFound();
  // the row of the reader's countries under the section's tabs; one country needs none (REQ-1803)
  const row = listed.kind === "readable" && listed.countries.length > 1 ? listed.countries : [];
  const tabs = row.map((c) => [`/economy/${c.slug}`, c.name] as const);
  return <CountryPage entry={entry} second={tabs.length ? <SectionTabs label={GROUP_NAMES[group]} tabs={tabs} flags={flagsOf(tabs)} /> : null} />;
}

/** The page's head: the title with the country's flag on its photo band (the owner's order of 2026-12-28, D-742), the
 *  section's countries in one row under the band — "Never a photo … behind … text", so no longer at the title's right —
 *  and no description. `second`: a group's own row of countries, which "keeps its second row", under the head. */
function CountryPage({ entry, second = null }: { entry: Country; second?: React.ReactNode }) {
  const flag = flagOf(entry.slug);
  const mark = (
    <>
      <SignalMark size={28} section={entry.mark} label={entry.heading} className="shrink-0" />
      {flag ? <FlagMark flag={flag} height={20} /> : null}
    </>
  );
  return (
    <main className="flex flex-col gap-[var(--card-gap)]">
      <PageTitle title={entry.heading} mark={mark} band={bandOf(entry.slug)} right={<TabRow section="/economy" />} />
      {second}
      <Suspense fallback={<CountrySkeleton entry={entry} />}>
        <Blocks entry={entry} />
      </Suspense>
    </main>
  );
}

/** More than the block shows: a story's photo depends on the older ones of its topic (lib/topic-photo.ts), so the last
 *  ones shown must not be the last ones read. */
const COUNTRY_NEWS_READ = 60;

/** The entry's one read of stored news: a region's, or one country's; null when it shows none. */
async function newsOf(entry: Country, supabase: Awaited<ReturnType<typeof createClient>>, now: Date): Promise<StoredNews | null> {
  if (!entry.news) return null;
  if ("country" in entry.news) return { kind: "readable", items: await cachedCountryNews(supabase, entry.news.country, now, COUNTRY_NEWS_READ) };
  const region = newsRegionOf(entry);
  return region && loadFeed(supabase, "news", region.sources, entry.news.read, region.id);
}

async function Blocks({ entry }: { entry: Country }) {
  const supabase = await createClient(); // request time first (connection()), then the clock
  const now = new Date();
  // What is the owner's alone to ask for (a policy rate: SPEC-0018 REQ-1820, PLAN-0012 T5) is asked only once the
  // database has said the reader is the owner — the role is read once per request (lib/role.ts), so this is no read
  // more. A viewer's request names neither the series nor its source: the series rides in a window the owner reads
  // anyway, and the last accepted read is the one read more, kept between requests.
  const owner = (await roleAnswer(supabase)).data === "owner";
  const policy = owner ? policyOf(entry) : undefined;
  const [loaded, news, policyRead] = await Promise.all([
    loadMany(supabase, windowsOf(entry, now.toISOString().slice(0, 10), owner)),
    newsOf(entry, supabase, now),
    policy ? policyReadOf(supabase, policy.source) : null,
  ]);
  if (loaded.kind === "no-role") {
    return (
      <>
        <NoAccessCard />
        {/* the photo is there for everyone who has the page, and so is its credit */}
        <div className="type-meta text-ink-3">
          <BandCredit slug={entry.slug} />
        </div>
      </>
    );
  }
  // "What is happening" (PLAN-0014 T7): one read, not kept between requests, under the reader's own rights — and only
  // once the database has said the reader is the owner (PLAN-0014 §5 line 3). A viewer's page does not ask for it, and
  // row-level security would answer a viewer nothing.
  const analysis = loaded.role === "owner" ? await loadCountryAnalysis(supabase, entry.slug) : null;
  return <CountryView entry={entry} series={loaded.series} role={loaded.role} news={news} analysis={analysis} policyRead={loaded.role === "owner" ? (policyRead?.lastRead ?? null) : null} policyReadFailed={loaded.role === "owner" && policyRead?.failed === true} now={now} />;
}
