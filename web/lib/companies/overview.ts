// The list of companies as an overview (the owner's orders of 2026-12-30; SPEC-0026 REQ-2625): one row a company with what is stored of it, the
// filters and the order of the rows, and the address that holds both. Nothing is calculated here but the change of the last stored close.
import type { Flag } from "@/lib/country-faces";
import { formatDate } from "@/lib/format";
import type { Point } from "@/lib/observations";
import { long } from "./words";
import type { Detail } from "./view";

/** What the view companies.list_measures gives of each company. The return on capital is the plain return on operating assets, the one of Peers. */
export const LIST_MEASURES = ["revenue_shown", "revenue_growth", "operating_margin", "return_on_operating_assets"] as const;
export type MeasureId = (typeof LIST_MEASURES)[number];

export type Named = { id: string; title: string };
export type Measured = { value: number | null; text: string; failed: boolean; detail: Detail };
export type OverviewRow = {
  id: string;
  /** How Compare names it. */
  key: string;
  href: string;
  name: string;
  ticker: string | null;
  note: string | null;
  group: Named;
  sector: Named;
  /** The main country, or before one was stored the country of the business address; `registered` only when that is another country. `mark`: what is
   *  not settled about it, for it is a proposal until he confirms it. */
  country: (Named & { flag: Flag | null; registered: string | null; mark: string | null }) | null;
  price: number | null;
  change: number | null;
  day: string | null;
  growth: Measured;
  margin: Measured;
  capital: Measured;
  revenue: Measured;
  revenues: Point[];
  /** The currency of its revenue. */
  money: string;
  /** The newest report known and the last check for a new one (./checked). */
  form: string | null;
  filed: string | null;
  checked: string;
  waiting: string | null;
  /** In place of the day of the newest report, when there is none. */
  state: string;
};
export type Heading = { label: string; words: string };
export type Headings = Record<"growth" | "margin" | "capital" | "revenue", Heading>;

/** `title` null: a measure, whose name comes from the registry with its figures (titleOf). */
export const SORTS = [
  { id: "name", title: "Company", first: "asc", of: (row: OverviewRow) => row.name.toLowerCase() },
  { id: "sector", title: "Sector", first: "asc", of: (row: OverviewRow) => row.sector.title.toLowerCase() },
  { id: "country", title: "Country", first: "asc", of: (row: OverviewRow) => row.country?.title.toLowerCase() ?? null },
  { id: "price", title: "Price", first: "desc", of: (row: OverviewRow) => row.price },
  { id: "change", title: "Day’s change", first: "desc", of: (row: OverviewRow) => row.change },
  { id: "growth", title: null, first: "desc", of: (row: OverviewRow) => row.growth.value },
  { id: "margin", title: null, first: "desc", of: (row: OverviewRow) => row.margin.value },
  { id: "capital", title: null, first: "desc", of: (row: OverviewRow) => row.capital.value },
  { id: "revenue", title: null, first: "desc", of: (row: OverviewRow) => (row.money === "USD" ? row.revenue.value : null) }, // amounts in other currencies have no place in the order: they stand last
  { id: "filed", title: "Newest report", first: "desc", of: (row: OverviewRow) => row.filed },
] as const;
export type SortId = (typeof SORTS)[number]["id"];
export const titleOf = ({ id, title }: (typeof SORTS)[number], headings: Headings): string => title ?? headings[id as keyof Headings].label;
export type Way = "asc" | "desc";
export const FILTERS = [
  { id: "group", title: "Group" },
  { id: "sector", title: "Sector" },
  { id: "country", title: "Country" },
] as const;
export type FilterId = (typeof FILTERS)[number]["id"];
export type View = { sort: SortId; way: Way } & Record<FilterId, string | null>;

const UNKNOWN: Named = { id: "unknown", title: "Not known yet" };
const partOf = (row: OverviewRow, filter: FilterId): Named => (filter === "country" ? (row.country ?? UNKNOWN) : row[filter]);

/** What there is to choose from in a filter; one with a single choice is not shown. */
export function choicesOf(rows: readonly OverviewRow[], filter: FilterId): Named[] {
  const found = [...new Map(rows.map((row) => partOf(row, filter)).map(({ id, title }) => [id, { id, title }])).values()];
  return found.length < 2 ? [] : found.sort((a, b) => Number(a.id === UNKNOWN.id) - Number(b.id === UNKNOWN.id) || a.title.localeCompare(b.title));
}

/** The address is outside input: what it names and the list does not have counts for nothing. */
export function parseView(params: { get(name: string): string | null } | null, rows: readonly OverviewRow[]): View {
  const sort = SORTS.find(({ id }) => id === params?.get("sort")) ?? SORTS[0];
  const way = params?.get("way");
  const pick = (filter: FilterId) => choicesOf(rows, filter).find(({ id }) => id === params?.get(filter))?.id ?? null;
  return { sort: sort.id, way: way === "asc" || way === "desc" ? way : sort.first, group: pick("group"), sector: pick("sector"), country: pick("country") };
}

export function viewAddress(view: View): string {
  const params = new URLSearchParams();
  const { first } = SORTS.find(({ id }) => id === view.sort)!;
  if (view.sort !== SORTS[0].id) params.set("sort", view.sort);
  if (view.way !== first) params.set("way", view.way);
  for (const { id } of FILTERS) if (view[id]) params.set(id, view[id]);
  const query = params.toString();
  return query ? `/companies?${query}` : "/companies";
}

/** The rows of a view: those that pass every filter, in its order; a missing figure stands last whichever way it is sorted. */
export function arrange(rows: readonly OverviewRow[], view: View): OverviewRow[] {
  const { of } = SORTS.find(({ id }) => id === view.sort)!;
  const turn = view.way === "asc" ? 1 : -1;
  return rows
    .filter((row) => FILTERS.every(({ id }) => view[id] === null || partOf(row, id).id === view[id]))
    .sort((a, b) => {
      const [x, y] = [of(a), of(b)];
      if (x === null || y === null) return Number(x === null) - Number(y === null) || a.name.localeCompare(b.name);
      return (typeof x === "string" ? x.localeCompare(String(y)) : x - Number(y)) * turn || a.name.localeCompare(b.name);
    });
}

export const FEWEST_MARKED = 2;
export const MOST_MARKED = 4;
export const compareMarked = (names: readonly string[]): string => `/companies/compare?companies=${names.map(encodeURIComponent).join(",")}`;

/** The five years in words, for a reader who hears the page. */
export const revenueWords = (points: readonly Point[], money = "USD"): string =>
  points.length ? `Revenue by fiscal year: ${points.map((p) => `to ${formatDate(p.date)} ${long(p.value, "money", money)}`).join(", ")}.` : "";
