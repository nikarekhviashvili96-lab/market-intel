// What the Research form asks and what the database will take (SPEC-0025 REQ-2502, AC-2502; the checks of
// `markets.research_requests`, PLAN-0016 T3 and its deviation on the focus). The form's browser code and the route read this one file, so it holds
// nothing of a report. Comparison and Georgian are not offered yet (PLAN-0016 T6): a request for either is refused here.

import { countryNamed, searchCountries } from "./research-countries";

/** The seven topics of the list, by the code that is stored. */
export const TOPICS = {
  resolution: "Resolution",
  supervision: "Supervision",
  "deposit-insurance": "Deposit insurance",
  "emergency-liquidity": "Emergency liquidity",
  crypto: "Crypto",
  payments: "Payments",
  aml: "AML",
} as const;
/** The first topic of the list (the owner's order of 2026-12-30, Part 2). It is stored in words, not by a code, and the run knows it
 *  by this exact name in any case of its letters (ingest/research/banking.py TOPIC; tests/test_research_banking.py holds the two equal). */
export const BANKING = "Banking Sector Overview";
export type Topic = keyof typeof TOPICS;
/** A code of the list. Its own names only: "constructor" is a word every object carries. */
export const isTopic = (v: unknown): v is Topic => typeof v === "string" && Object.hasOwn(TOPICS, v);

export const COUNTRY_MAX = 100;
export const TOPIC_MAX = 300;
export const FOCUS_MAX = 400;

/** One row of `markets.research_requests` as the form can ask for it. */
export type NewRequest = { mode: "overview"; language: "en"; country: string; topic: Topic | null; own_topic: string | null; focus: string | null; standards: string[] };

const CONTROL = /[\p{Cc}\p{Zl}\p{Zp}]/u;
const typed = (v: unknown) => (typeof v === "string" ? v.trim() : "");

const listed = (words: string) => (Object.keys(TOPICS) as Topic[]).find((code) => TOPICS[code].toLowerCase() === words.toLowerCase()) ?? null;
const FIELDS = ["country", "topic", "focus"];

export const NO_COUNTRY = "No country found. Check the spelling.";
export const CHOOSE_COUNTRY = "Choose the country from the list.";

/** The request to store, or the plain sentence that says what is wrong with a field. The country is one of the list, by any of
 *  its names, and is stored by the list's English one. The topic is one text: a name of the
 *  list, in any case of its letters, is stored by its code, anything else in the owner's own words. The mode and the
 *  language have one value each for now, so nobody is asked for them and a request that names one is refused. */
export function readRequest(raw: unknown): NewRequest | { error: string } {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw) || Object.keys(raw).some((name) => !FIELDS.includes(name))) return { error: "The request could not be read." };
  const asked = raw as Record<string, unknown>;
  const country = typed(asked.country);
  const words = typed(asked.topic);
  const focus = typed(asked.focus).replace(/\s+/g, " "); // two sentences on two lines are stored on one
  if (!country) return { error: "Name a country." };
  if (country.length < 2 || country.length > COUNTRY_MAX) return { error: `The country's name must have 2 to ${COUNTRY_MAX} characters.` };
  if (!words) return { error: "Write a topic, or choose one from the list." };
  if (words.length > TOPIC_MAX) return { error: `The topic may have at most ${TOPIC_MAX} characters.` };
  if (focus.length > FOCUS_MAX) return { error: `"What interests me most" may have at most ${FOCUS_MAX} characters.` };
  if (CONTROL.test(country) || CONTROL.test(words) || CONTROL.test(focus)) return { error: "The text holds a character that cannot be stored. Write it on one line." };
  const known = countryNamed(country);
  if (!known) return { error: searchCountries(country).length ? CHOOSE_COUNTRY : NO_COUNTRY };
  const topic = listed(words);
  return { mode: "overview", language: "en", country: known.name, topic, own_topic: topic ? null : words, focus: focus || null, standards: [] };
}
