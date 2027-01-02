// The rows of the overview, made on the server from the stored rows (./overview.ts is what the browser needs of it). A figure is a stored one
// or a reason in words; the price and its change are those of the last two closes the site stores for the ticker.
import type { Point } from "@/lib/observations";
import { dayMove } from "@/lib/portfolio-math";
import { checkedOf } from "./checked";
import { listRows, type ListRow } from "./list";
import type { CompanyRow, Definition, Listed, ListFigures, Result } from "./load";
import { LIST_MEASURES, type Heading, type Headings, type Measured, type MeasureId, type Named, type OverviewRow } from "./overview";
import { noIndustry, playbookOf } from "./playbooks";
import { countryTitle, flagOf, mainCountry, type Traits } from "./traits";
import { long, NOT_CALCULATED, plainDays, SHORT_REASONS, short, upper } from "./words";

export type Overview = { rows: OverviewRow[]; /** What was asked for and is not on the site. */ open: ListRow[]; headings: Headings };

const NO_FIT = "does not fit this kind of company";
const NOT_COVERED = "not covered yet";
const NOT_READ = "could not be read";
const FINANCIAL: Record<string, string> = { bank: "Bank", insurer: "Insurer" };

const sectorOf = (company: CompanyRow, playbook: string | null): Named =>
  company.kind === "financial"
    ? { id: `financial-${company.financial_kind ?? "other"}`, title: FINANCIAL[company.financial_kind ?? ""] ?? "Financial company" }
    : { id: playbook ?? "no-industry", title: playbookOf(playbook)?.title ?? noIndustry(playbook) };

function countryOf({ business_country: business, registered_country }: CompanyRow, traits: Traits | undefined): OverviewRow["country"] {
  const main = mainCountry(traits);
  const code = main?.code ?? business;
  if (!code) return null;
  const registered = traits?.registered_country?.value ?? registered_country;
  return { id: code, title: countryTitle(code), flag: flagOf(code), registered: registered && registered !== code ? countryTitle(registered) : null, mark: main?.mark ?? null };
}

/** The group the job's rule stored (ingest/companies/kinds.py, `of_the_us`: a 10-K or 10-Q is its newest report, and under US rules). One read before
 *  the rule was there has none: then its accounting rules tell it, which the job calls "us_gaap" for that same group alone. */
const groupOf = (company: CompanyRow, traits: Traits | undefined): Named =>
  (traits?.group?.value ?? (company.accounting_rules === "us_gaap" ? "us" : "other")) === "us" ? { id: "us", title: "US companies" } : { id: "other", title: "Other" };

/** One measure of the company's latest fiscal year. */
function measured(company: CompanyRow, results: Result[] | null, id: MeasureId, unit: Definition["unit"], money: string | null): Measured {
  const year = Math.max(...(results ?? []).map((one) => one.year));
  const one = results?.find((r) => r.id === id && r.year === year);
  const refused = company.kind === "financial" ? NO_FIT : company.accounting_rules !== "us_gaap" && !(results?.length && money) ? NOT_COVERED : null; // a bank shows none, whatever is stored of it
  const detail = { period: one ? `Fiscal ${one.year}` : "No fiscal year", from: [], reports: [] };
  if (!refused && one && one.value !== null) {
    const failed = one.failed.length ? [`Audit check failed: ${one.failed.join(", ")}.`] : [];
    return { value: one.value, text: `${unit !== "money" ? "" : money === "USD" ? "$" : `${money} `}${short(one.value, unit)}`, failed: failed.length > 0, detail: { ...detail, text: long(one.value, unit, money), empty: false, notes: [...failed, "The figures it is made of and their reports stand on the company’s own page."] } };
  }
  const reason = refused ?? (results === null ? NOT_READ : (one?.reason ?? NOT_CALCULATED));
  return { value: null, text: SHORT_REASONS[reason] ?? reason, failed: false, detail: { ...detail, text: `${upper(reason)}.`, empty: true, notes: one?.detail ? [`${upper(plainDays(one.detail))}.`] : [] } };
}

export function buildOverview(listed: Listed, figures: ListFigures, now: Date): Overview {
  const said = listRows(listed, now);
  const books = new Map(listed.industries.map((one) => [one.company_id, one.playbook]));
  const heading = (id: MeasureId): Heading & Pick<Definition, "unit"> =>
    figures.definitions.filter((d) => d.id === id).sort((a, b) => b.version - a.version)[0] ?? { label: upper(id.replaceAll("_", " ")), words: "", unit: id === "revenue_shown" ? "money" : "percent" };
  const [revenue, growth, margin, capital] = LIST_MEASURES.map(heading);
  const rows = listed.companies.map((company, i): OverviewRow => {
    const { href, note, state } = said[i]; // the companies stand first there, in this order
    const results = figures.results ? (figures.results.get(company.id) ?? []) : null;
    // the amounts of a company outside the group "US companies" are in the currency of its reports, which the job stored with what the company is
    const money = company.accounting_rules === "us_gaap" ? "USD" : (listed.traits?.get(company.id)?.currency?.value ?? null);
    const of = (id: MeasureId, { unit }: Pick<Definition, "unit">) => measured(company, results, id, unit, money);
    const closes = company.ticker ? figures.closes?.get(company.ticker) : undefined;
    const { price, changePct } = dayMove(closes);
    return {
      id: company.id, key: company.ticker ?? company.id, href: href!, name: company.name, ticker: company.ticker, note, state,
      group: groupOf(company, listed.traits?.get(company.id)),
      sector: sectorOf(company, books.get(company.id) ?? null), country: countryOf(company, listed.traits?.get(company.id)),
      price, change: changePct, day: price === null ? null : (closes?.at(-1)?.date ?? null),
      revenue: of("revenue_shown", revenue), growth: of("revenue_growth", growth), margin: of("operating_margin", margin), capital: of("return_on_operating_assets", capital),
      money: money ?? "USD", revenues: company.kind === "ordinary" && money ? revenuesOf(results ?? []) : [], ...checkedOf(company),
    };
  });
  const words = ({ label, words: text }: Heading): Heading => ({ label, words: text });
  return { rows, open: said.slice(rows.length), headings: { revenue: words(revenue), growth: words(growth), margin: words(margin), capital: words(capital) } };
}

/** The last five fiscal years, not the last five that exist: a missing one between them stays missing. */
const revenuesOf = (results: Result[]): Point[] => {
  const known = results.filter((r) => r.id === "revenue_shown" && r.value !== null && r.end !== null).sort((a, b) => a.year - b.year);
  const last = known.at(-1)?.year ?? 0;
  return known.filter((r) => r.year > last - 5).map((r) => ({ date: r.end!, value: r.value! }));
};
