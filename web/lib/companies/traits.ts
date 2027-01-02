// What a company is, as the site shows it (SPEC-0028 REQ-2806, REQ-2807; PLAN-0019 T1): the stored values of companies.traits_current, each with where
// it comes from, and the words beside them. The rule itself is the job's (ingest/companies/kinds.py); nothing is found here. The owner's word stands before
// every value of the rule: the view decides that, not this file.
import type { Flag } from "@/lib/country-faces";
import { countryNamed } from "@/lib/research-countries";

export const TRAITS = ["group", "kind", "main_country", "registered_country", "sector", "currency", "accounting_rules"] as const;
export type TraitName = (typeof TRAITS)[number];
export type Standing = "set" | "proposed" | "stands in" | "not read" | "confirmed";
export type Trait = { trait: TraitName; value: string | null; standing: Standing; source: string | null; created_at: string };
export type Traits = Partial<Record<TraitName, Trait>>;

export const KINDS: Record<string, string> = { ordinary: "Ordinary company", payment_network: "Payment network", bank: "Bank", insurer: "Insurer", other_financial: "Other financial company" };
/** What the owner may say himself; the rest is read from the reports. */
export const HIS = ["kind", "main_country", "registered_country", "sector"] as const;
export type HisTrait = (typeof HIS)[number];

const NAMES: Record<TraitName, string> = { group: "Group", kind: "Kind", main_country: "Main country", registered_country: "Registered in", sector: "Sector", currency: "Currency of its reports", accounting_rules: "Accounting rules" };
const GROUPS: Record<string, string> = { us: "US companies", other: "Other" };
const RULES: Record<string, string> = { us_gaap: "US accounting rules", ifrs: "IFRS", other: "Other rules" };

const regions = new Intl.DisplayNames(["en"], { type: "region" });
const monies = new Intl.DisplayNames(["en"], { type: "currency" });
/** A code as the tables hold it: two capital letters. */
export const COUNTRY = /^[A-Z]{2}$/;
export const countryTitle = (code: string): string => (COUNTRY.test(code) ? (regions.of(code) ?? code) : code).replace(" SAR China", ""); // Hong Kong and Macao
export const flagOf = (code: string): Flag | null => countryNamed(countryTitle(code))?.flag ?? null;

const WORDS: Partial<Record<TraitName, (value: string) => string>> = {
  group: (value) => GROUPS[value] ?? value,
  kind: (value) => KINDS[value] ?? value,
  main_country: countryTitle,
  registered_country: countryTitle,
  currency: (value) => `${monies.of(value) ?? value} (${value})`,
  accounting_rules: (value) => RULES[value] ?? value,
};
export const wordsOf = ({ trait, value }: Pick<Trait, "trait" | "value">): string => (value === null ? "not read" : (WORDS[trait]?.(value) ?? value));

/** The mark beside a value that is not settled; null for one that is. */
export function markOf({ trait, standing, source }: Trait): string | null {
  if (standing === "proposed") return trait === "main_country" ? "not confirmed yet" : "proposed, not confirmed yet";
  // the rule's own sentence says which country stands in
  if (standing === "stands in") return `${source?.startsWith("The registered country") ? "registered country" : "business address"}, main country not confirmed yet`;
  return null;
}

export type TraitRow = { trait: TraitName; name: string; value: string; raw: string | null; mark: string | null; source: string; /** He can confirm the value as it stands. */ open: boolean; /** He can say another. */ his: boolean };

/** The rows of "What this company is", in the order of the page; a value that was never stored is left out. */
export const traitRows = (traits: Traits): TraitRow[] =>
  TRAITS.flatMap((name) => {
    const one = traits[name];
    if (!one) return [];
    const his = (HIS as readonly string[]).includes(name);
    return [{ trait: name, name: NAMES[name], value: wordsOf(one), raw: one.value, mark: markOf(one), source: one.standing === "confirmed" ? "Confirmed by you." : (one.source ?? ""), open: his && one.value !== null && markOf(one) !== null, his }];
  });

/** The main country with its mark, for the list and the suggestions; null when none is stored. */
export const mainCountry = (traits: Traits | undefined): { code: string; title: string; mark: string | null } | null => {
  const one = traits?.main_country;
  return one?.value ? { code: one.value, title: countryTitle(one.value), mark: markOf(one) } : null;
};

/** What the owner's word may be, checked before it reaches the database; null: it is none. */
export function cleanWord(trait: unknown, value: unknown): { trait: HisTrait; value: string } | null {
  if (typeof trait !== "string" || !(HIS as readonly string[]).includes(trait) || typeof value !== "string") return null;
  const text = value.normalize("NFC").replace(/[\p{C}\s]+/gu, " ").trim();
  const good = trait === "kind" ? Object.hasOwn(KINDS, text) : trait === "sector" ? text.length > 0 && text.length <= 100 : COUNTRY.test(text) && countryTitle(text) !== text;
  return good ? { trait: trait as HisTrait, value: text } : null;
}

/** A row of companies.search_companies beyond what search_listings gives. */
export type RecordRow = { registered_country?: string | null; business_country?: string | null; kind?: string | null; annual_form?: string | null; structured?: boolean | null };
const TO_CONFIRM = "main country to be confirmed";

/** The line of a suggestion: country, kind, and whether figures a program can read exist. `traits`: of a company that is on the site. Null: nothing is known. */
export function aboutOf(row: RecordRow, traits: Traits | undefined): string | null {
  const main = mainCountry(traits);
  const code = row.registered_country ?? row.business_country;
  const country = main ? `${main.title}${main.mark ? `, ${TO_CONFIRM}` : ""}` : code ? `${countryTitle(code)}${row.registered_country ? "" : " (business address)"}, ${TO_CONFIRM}` : null;
  const its = traits?.kind;
  const kind = its?.value ? `${wordsOf(its)}${its.standing === "proposed" ? " (proposed)" : ""}` : row.kind ? `${KINDS[row.kind] ?? row.kind} (proposed)` : null;
  const figures = row.structured ? "structured figures exist" : row.annual_form ? "no structured figures" : null;
  return [country, kind, figures].filter(Boolean).join(" · ") || null;
}
