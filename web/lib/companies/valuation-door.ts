// What stands at the address of a company's valuation, /companies/<ticker or id>/valuation, for the owner (his order of 2027-01-01): the lab,
// or one plain sentence that says why there is none. Never an empty page and never "not found" for a company he named. It reads what the
// company's own page reads and decides nothing about figures.
import { formatDate } from "@/lib/format";
import { noFiguresBecause, wishState } from "./list";
import { fits, type CompanyRow, type Found } from "./load";

export type Door =
  | { is: "lab"; company: CompanyRow; bank: boolean }
  /** `state`: for the tests and the page's marks; `name`: what the page calls the company. */
  | { is: "words"; state: "not-on-site" | "not-read" | "unread" | "switched-off" | "no-figures"; name: string; words: string };

/** The valuation is switched off for the whole site. */
export const OFF = "The valuation is not switched on for this site yet, so no company can be valued here.";
export const CHOOSE = "Choose a company to value. Nothing is calculated before you press “Generate valuation”.";

/** `named`: the company as the address names it; `on`: whether the valuation is switched on for a ticker; `setUp`: whether it is switched on at all. */
export function doorOf(found: Found, named: string, on: (ticker: string | null) => boolean, setUp: boolean): Door {
  if (found.is === "nothing") return { is: "words", state: "not-on-site", name: named, words: `No company on the site is called ${named}, so there is no valuation of it. Add it on the list of companies first; when its reports are read it can be valued here.` };
  if (found.is === "unread") return { is: "words", state: "unread", name: named, words: "The valuation cannot be opened now: the stored figures of this company could not be read. Try again in a moment." };
  if (found.is === "waiting") {
    const { state, note } = wishState(found.reading);
    return { is: "words", state: "not-read", name: found.ticker, words: `There is no valuation of ${found.ticker} yet, because its reports are not read. ${state}. ${note ? `${note} ` : ""}Asked for on ${formatDate(found.asked.slice(0, 10))}. A valuation needs the figures of those reports.` };
  }
  const { company } = found.stored;
  if (!on(company.ticker)) return { is: "words", state: "switched-off", name: company.name, words: setUp ? `The valuation is not switched on for ${company.name}. It is switched on for the companies named in the site's setting VALUATION_COMPANIES; “all” switches it on for every company.` : OFF };
  const bank = company.kind === "financial";
  const figures = found.stored.measures.length > 0;
  const none = noFiguresBecause(company, figures);
  if (!bank && figures && !fits(company)) return { is: "words", state: "no-figures", name: company.name, words: `The valuation is made for US companies only so far: it does not know other currencies and depositary shares yet, so there is none of ${company.name}. Its figures stand on its own page.` };
  // a bank opens the lab, which says that its method comes later; any other company without figures has nothing a method could start from
  if (none && !bank) return { is: "words", state: "no-figures", name: company.name, words: `${none} A valuation starts from those figures, so there is none of ${company.name}.` };
  return { is: "lab", company, bank };
}
