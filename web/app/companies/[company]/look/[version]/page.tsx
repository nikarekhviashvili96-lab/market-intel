// PICTURES ONLY (D-759 point 4, D-762): the two looks of a company's page, /companies/<ticker>/look/a and /look/b. The address answers
// only where the server was started with E2E_COMPANY_LOOKS=1, which nothing but a local run of e2e/company-looks.spec.ts sets: on the
// live site, and for everybody, it is "not found", and /companies/<ticker> is unchanged. The branch is not to be merged.
import { notFound } from "next/navigation";
import { Suspense } from "react";
import BackLink from "@/app/components/BackLink";
import { RowsSkeleton } from "@/app/components/Skeleton";
import { buildFormula } from "@/lib/companies/formula";
import { noFiguresBecause, readingNote } from "@/lib/companies/list";
import { loadCompany, parseCompany, schema } from "@/lib/companies/load";
import { buildPeers } from "@/lib/companies/peers";
import { buildShown, parseView, type View } from "@/lib/companies/periods";
import { reportOrder } from "@/lib/companies/view";
import { roleAnswer } from "@/lib/role";
import { createClient } from "@/lib/supabase/server";
import CompanyView from "../../../CompanyView";
import type { Opened } from "../../../looks/FormulaPanel";
import Look from "../../../looks/Looks";

type Params = Promise<{ company: string; version: string }>;
type Asked = Promise<Record<string, string | string[] | undefined>>;

/** What a ratio tells, in one sentence. THE REGISTRY HAS NO SUCH TEXT YET (its `words` say how a measure is calculated): for the pictures
 *  the one sentence of the example stands here; when the panel is built, it becomes a field of ingest/companies/measures.json. */
const TELLS: Record<string, string> = { return_on_operating_assets: "How much profit after tax the business earns on each dollar tied up in running it." };
/** The ratios whose formula the pictures open. */
const OPENED = ["return_on_operating_assets"];

export default function LookPage({ params, searchParams }: { params: Params; searchParams: Asked }) {
  return (
    <Suspense fallback={<RowsSkeleton rows={8} label="page" />}>
      <Shown params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Shown({ params, searchParams }: { params: Params; searchParams: Asked }) {
  const { company, version } = await params;
  const wanted = parseCompany(company);
  if (process.env.E2E_COMPANY_LOOKS !== "1" || wanted === null || (version !== "a" && version !== "b")) notFound();
  const supabase = await createClient();
  const role = await roleAnswer(supabase);
  if (role.error || role.data !== "owner") notFound();
  const view = parseView((await searchParams).period);
  const found = await loadCompany(supabase, wanted, view === "quarter");
  if (found.is !== "company" || noFiguresBecause(found.stored.company)) notFound();
  const { stored } = found;
  const shown = buildShown(stored, view);
  const note = readingNote(stored.reading);
  const address = (to: View) => `/companies/${encodeURIComponent(shown.page.ticker ?? shown.page.company)}/look/${version}?period=${to}`;
  if (view !== "year" || !shown.page.years.length) {
    return (
      <main className="flex flex-col gap-[var(--card-gap)]">
        <BackLink fallback="/companies" label="the list of companies" />
        <CompanyView {...shown} note={note} />
      </main>
    );
  }
  // the formula of each definition: a column the stored table does not have yet, so a read that fails leaves the panel out
  const { data } = await schema(supabase).from("measure_definitions").select("id, version, expression");
  const expressions = new Map(((data ?? []) as { id: string; version: number; expression?: string | null }[]).flatMap((d) => (d.expression ? [[`${d.id} ${d.version}`, d.expression] as const] : [])));
  const reports = new Map(reportOrder(stored).map((d, i) => [d.id, shown.page.reports[i]]));
  const formulas: Record<string, Opened> = {};
  for (const id of OPENED) {
    const formula = buildFormula(stored, expressions, id, shown.page.years.at(-1)!.year!);
    if (typeof formula === "string") continue;
    const notes = shown.page.more.measures.find((row) => row.id === id)?.details.find((d) => d.period === formula.period)?.notes ?? [];
    formulas[id] = { formula, tells: TELLS[id] ?? null, notes, reports: Object.fromEntries(formula.parts.flatMap((p) => p.documents).flatMap((d) => (reports.has(d) ? [[d, reports.get(d)!]] : []))) };
  }
  return (
    <main className="flex flex-col gap-[var(--card-gap)]">
      <BackLink fallback="/companies" label="the list of companies" />
      <Look version={version} page={shown.page} note={note} view={view} said={shown.said} address={address} formulas={formulas} peers={found.peers ? buildPeers(stored, shown.page, found.peers) : null} />
    </main>
  );
}
