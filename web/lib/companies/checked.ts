// What the list and a company's page say of the daily check (D-758 A6; PLAN-0017): the newest report known, the day the SEC was last asked, and a
// report that is out while its figures are not. From the columns the view company_list has since 20261231000600; before that they are not there.
import { formatDate } from "@/lib/format";
import type { CompanyRow } from "./load";

const DAY = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tbilisi" });

export type Checked = {
  /** The form and the day of the newest report, stored or only seen by the check; the form is null while the view does not name it. */
  form: string | null;
  filed: string | null;
  /** The day of the last check that was answered, in Tbilisi. */
  checked: string;
  /** null: no report waits for its figures. */
  waiting: string | null;
};

export function checkedOf(company: CompanyRow): Checked {
  const { newest_form: form = null, newest_filed: filed = null, last_checked: last = null, waiting_form: out = null, waiting_filed: since = null } = company;
  return {
    form: filed ? form : null,
    filed: filed ?? company.latest_filed,
    checked: last ? formatDate(DAY.format(new Date(last))) : company.for_comparison ? "not checked daily, because it is not on your list" : "not checked yet",
    waiting: out && since ? `A new report is out (${out}, filed ${formatDate(since)}), its figures are not there yet.` : null,
  };
}

/** The lines of a company's page. */
export const checkedLines = ({ form, filed, checked }: Checked): string[] => [
  ...(filed ? [form ? `Newest report: ${form}, filed ${formatDate(filed)}` : `Newest report filed ${formatDate(filed)}`] : []),
  `Last checked: ${checked}`,
];
