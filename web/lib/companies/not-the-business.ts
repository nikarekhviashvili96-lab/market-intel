// What a period's profit holds that is not income of the business itself (the owner's order of 2026-12-30: a one-off gain must not look
// like normal profit). A rule over stored values for every company; the reason is a typed text (./not-the-business.json) that holds for
// exactly its company, period and kind. No figure is calculated here: every amount is a stored measure, and the rule only compares.
import { longMoney } from "./words";
import typed from "./not-the-business.json";

/** An amount is large from a fifth of operating income on, whichever sign either has: from there on net income tells another story than
 *  operating income. Of the ten companies read on 2026-12-30 six stay under it in the periods shown (the highest is Nvidia, 13.6%), and four are
 *  over it: Alphabet, Amazon and Boeing by large gains, Tesla (29.0% and 31.6%) without a typed reason: what it was has not been read. */
export const LARGE = 0.2;
/** The stored measures the rule reads. */
export const RULE_MEASURES = ["operating_income_shown", "outside_business", "outside_business_after_interest", "operating_income_without_disposals", "one_off_disposals", "one_off_business_sale"] as const;

export type Kind = "outside" | "disposals";
export type Basis = "fiscal year" | "last twelve months";
export type Reason = { ticker: string; period: Basis; end: string; kind: Kind; inside_operating_income: boolean; why: string; sources: { name: string; link: string; page: number | null; read: string }[] };
export const REASONS = typed.reasons as Reason[];

export type Found = {
  kind: Kind;
  /** A loss with a minus. */
  amount: number;
  operating: number;
  /** Operating income without the disposals, where it is stored. */
  without: number | null;
  /** The filing has no line for the interest paid, so the amount is what is left after it. */
  afterInterest: boolean;
  reason: Reason | null;
};
/** A period as a sentence names it: "fiscal 2025", "the twelve months to Sep 30, 2026". */
type Named = { said: string };

/** A zero operating income makes every amount large: then all of the profit is from elsewhere. */
export const isLarge = (amount: number, operating: number): boolean => amount !== 0 && Math.abs(amount) >= LARGE * Math.abs(operating);

/** What the rule finds in one period, the larger first. A sale may stand in the filing both as assets and as a business, so of two
 *  amounts of one sign only the larger is said, and they are never added up; a gain and a loss are two sales, and each is said. */
export function findIn(value: (measure: (typeof RULE_MEASURES)[number]) => number | null, about: { ticker: string | null; period: Basis; end: string }, reasons: readonly Reason[] = REASONS): Found[] {
  const operating = value("operating_income_shown");
  if (operating === null) return [];
  const [assets, business] = [value("one_off_disposals"), value("one_off_business_sale")];
  const [ofAssets, ofBusiness]: [Kind, number | null, number | null][] = [["disposals", assets, value("operating_income_without_disposals")], ["disposals", business, null]];
  const sales = (assets ?? 0) * (business ?? 0) < 0 ? [ofAssets, ofBusiness] : [Math.abs(assets ?? 0) >= Math.abs(business ?? 0) ? ofAssets : ofBusiness];
  // without a line for the interest paid a loss could be that interest alone, so then only a gain is said: it is at least this large
  const [outside, rest] = [value("outside_business"), value("outside_business_after_interest")];
  const afterInterest = outside === null && rest !== null && rest > 0;
  const amounts: [Kind, number | null, number | null][] = [...sales, ["outside", afterInterest ? rest : outside, null]];
  return amounts.flatMap(([kind, amount, without]): Found[] => {
    if (amount === null || !isLarge(amount, operating)) return [];
    // every typed reason explains a gain, so a loss never gets one
    const reason = amount > 0 ? reasons.find((r) => r.ticker === about.ticker && r.period === about.period && r.end === about.end && r.kind === kind) : undefined;
    return [{ kind, amount, operating, without, afterInterest: kind === "outside" && afterInterest, reason: reason ?? null }];
  }).sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount));
}

const income = (value: number): string => (value < 0 ? `an operating loss of ${longMoney(-value)}` : `an operating income of ${longMoney(value)}`);

/** What the page says near its large figures. */
export function sentenceOf({ kind, amount, operating, without, afterInterest, reason }: Found, { said }: Named): string {
  const [size, lifts, higher] = [longMoney(Math.abs(amount)), amount > 0 ? "lifts" : "lowers", amount > 0 ? "higher" : "lower"];
  const why = reason ? `: ${reason.why}` : "";
  if (kind === "outside") {
    const start = amount > 0 ? `In ${said}, ${size} of income${afterInterest ? ", after the interest paid," : ""} did not come from the business itself` : `In ${said}, ${size} was lost outside the business itself`;
    const counted = reason ? "" : amount > 0 ? " (interest received and gains on investments count here)" : " (losses on investments count here)";
    return `${start}${counted}${why}. It ${lifts} net income and earnings per share, but is not part of ${operating === 0 ? "operating income, which was zero" : `the ${income(operating).replace(/^an /, "")}`}.`;
  }
  const start = `In ${said}, a ${amount > 0 ? "gain" : "loss"} of ${size} on things the company sold is not income of the business itself${why}.`;
  const left = without === null ? "" : `without it there would be ${income(without)}`;
  if (reason?.inside_operating_income) return `${start} It stands inside operating income, so it ${lifts} operating income, its margin and EBITDA as well as net income and earnings per share${left && `; ${left} instead of ${income(operating)}`}.`;
  return `${start} It ${lifts} net income and earnings per share. If the company counts it inside operating income, that figure, its margin and EBITDA are ${higher} too${left && `, and ${left}`}.`;
}

/** What stands behind a tap on a figure that rests on such a period; null when this line does not hold the amount. */
export function noteOf({ kind, amount, without, reason }: Found, line: "net_income" | "operating_income", { said }: Named): string | null {
  const size = longMoney(Math.abs(amount));
  const what = kind === "outside" ? (amount > 0 ? `${size} from outside the business itself` : `a loss of ${size} from outside the business itself`) : `a ${amount > 0 ? "gain" : "loss"} of ${size} on things the company sold`;
  if (line === "net_income") return `Net income of ${said} includes ${what}, before tax: this figure rests on it.`;
  if (kind === "outside") return null;
  const inside = reason?.inside_operating_income;
  const left = without === null ? "" : ` ${inside ? "Without" : "If it does, without"} it there would be ${income(without)}.`;
  return `Operating income of ${said} ${inside ? "includes" : "may include"} ${what}: this figure rests on it.${left}`;
}

const STARTS = "This growth starts from the twelve months one year before.";
const sold = (amount: number): string => `a ${amount > 0 ? "gain" : "loss"} of ${longMoney(Math.abs(amount))} on things the company sold`;
/** For a growth over the last twelve months: the job stores nothing of the twelve months one year before, so only what a stored amount itself says
 *  of a part of them is told: of the part a report gives alone (`dates`), or of the fiscal year that ends in them (`year`). */
export const startNote = (amount: number, where: { dates: string } | { year: string }): string =>
  "dates" in where ? `${STARTS} In them, ${where.dates}, stands ${sold(amount)}.` : `${STARTS} Part of ${where.year}, which held ${sold(amount)}, lies in them.`;
