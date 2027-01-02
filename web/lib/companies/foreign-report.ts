// What the site says of a company from outside the group "US companies" beside its figures (SPEC-0028 REQ-2833, REQ-2863, REQ-2864; PLAN-0019 T2a): what one
// security of its ticker stands for, how many shares there are and of which day, the rate its amounts were set against the price at, where its figures
// come from, and that the newest annual report could not be read. Every sentence is made of a stored row (companies.foreign_reports_current); nothing
// is worked out here.
import type { SupabaseClient } from "@supabase/supabase-js";
import { formatDate } from "@/lib/format";
import type { MeasureRow } from "./load";
import { plainDays, upper } from "./words";

export type ForeignReport = {
  report_form: string; report_filed: string; report_end: string | null; figures_read: boolean; figures_why: string | null;
  depositary: boolean | null; shares_in_one: number | null; line: string; quote: string | null; place: string | null;
  shares: number | null; shares_day: string | null; shares_notes: string[];
};
const COLUMNS = "report_form, report_filed, report_end, figures_read, figures_why, depositary, shares_in_one, line, quote, place, shares, shares_day, shares_notes";

/** The newest annual report's row; null when there is none: for a US company, or before the table or its first row is there. */
export async function loadForeignReport(supabase: SupabaseClient, company: string): Promise<ForeignReport | null> {
  const { data, error } = await supabase.schema("companies").from("foreign_reports_current").select(COLUMNS).eq("company_id", company).limit(1);
  return error || !Array.isArray(data) ? null : ((data[0] as ForeignReport | undefined) ?? null);
}

const MONTH = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
const DAY = new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
const WHOLE = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const monies = new Intl.DisplayNames(["en"], { type: "currency" });
const at = (day: string): Date => new Date(`${day}T00:00:00Z`);

/** The line above the figures when the newest annual report's could not be read: an older year then never stands as the newest without it. */
export function unreadYear(report: ForeignReport | null): string | null {
  if (!report || report.figures_read) return null;
  const year = report.report_end ? ` for the year to ${MONTH.format(at(report.report_end))}` : "";
  return `The annual report${year} was filed on ${DAY.format(at(report.report_filed))}; its figures could not be read: ${(report.figures_why ?? "the reason was not stored").replace(/\.$/, "")}.`;
}

/** The rate the priced figures were made at, as the job noted it beside them. */
const RATE = /^at ([0-9.]+) US dollars for 1 ([A-Z]{3}), the stored rate of (\d{4}-\d{2}-\d{2})$/;
const rateOf = (measures: readonly Pick<MeasureRow, "notes" | "segment">[]): string | null => {
  const found = measures.filter((m) => m.segment === null).flatMap((m) => m.notes ?? []).map((note) => RATE.exec(note)).filter((m) => m !== null).sort((a, b) => b[3].localeCompare(a[3]))[0];
  return found ? `${Number(Number(found[1]).toPrecision(6))} US dollars for 1 ${found[2]}, the official rate in force on ${formatDate(found[3])}.` : null;
};

/** The currency of the reports: of the amounts made without a price. */
export const reportCurrency = (measures: readonly Pick<MeasureRow, "unit" | "currency" | "close_day">[]): string | null =>
  measures.findLast((m) => m.unit === "money" && m.currency !== null && m.close_day === null)?.currency ?? null;

export type Fact = { name: string; text: string; more: string | null };

/** The rows of "Its shares and its reports". `currency`: of the stored amounts; null when no figure is stored. */
export function foreignFacts(report: ForeignReport, measures: readonly Pick<MeasureRow, "notes" | "segment">[], currency: string | null): Fact[] {
  const rate = rateOf(measures);
  return [
    { name: "What the price is of", text: report.line, more: report.quote && report.place ? `Read on ${report.place}: “${report.quote}”.` : "So no market value, no multiple and no value a share is shown." },
    { name: "Ordinary shares", text: report.shares !== null && report.shares_day ? `${WHOLE.format(report.shares)} as of ${formatDate(report.shares_day)}` : "not known", more: report.shares_notes.length ? `${upper(plainDays(report.shares_notes.join("; ")))}.` : null },
    ...(currency ? [{ name: "Currency", text: `${monies.of(currency) ?? currency} (${currency}), as reported`, more: currency === "USD" ? null : "The price, the market value and the enterprise value are in US dollars. Every other amount is in the currency of the reports." }] : []),
    ...(rate ? [{ name: "Rate", text: rate, more: null }] : []),
    { name: "Source", text: `The annual reports the company files with the SEC; the newest is a ${report.report_form} filed ${formatDate(report.report_filed)}.`, more: "Yearly figures only: no quarterly figures are read for a company that files this form." },
  ];
}
