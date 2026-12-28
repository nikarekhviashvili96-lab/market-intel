// What the Research form asks and what the database will take (SPEC-0025 REQ-2502, AC-2502; the checks of
// `markets.research_requests`, PLAN-0016 T3 and its deviation on the focus). The form's browser code and the route read this one file, so it holds
// nothing of a report. Comparison and Georgian are not offered yet (PLAN-0016 T6): a request for either is refused here.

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
export type Topic = keyof typeof TOPICS;
/** A code of the list. Its own names only: "constructor" is a word every object carries. */
export const isTopic = (v: unknown): v is Topic => typeof v === "string" && Object.hasOwn(TOPICS, v);

export const COUNTRY_MAX = 100;
export const OWN_TOPIC_MAX = 300;
export const FOCUS_MAX = 400;

/** One row of `markets.research_requests` as the form can ask for it. */
export type NewRequest = { mode: "overview"; language: "en"; country: string; topic: Topic | null; own_topic: string | null; focus: string | null; standards: string[] };

const CONTROL = /[\p{Cc}\p{Zl}\p{Zp}]/u;
const typed = (v: unknown) => (typeof v === "string" ? v.trim() : "");

/** The request to store, or the plain sentence that says what is wrong with a field. */
export function readRequest(raw: unknown): NewRequest | { error: string } {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return { error: "The request could not be read." };
  const asked = raw as Record<string, unknown>;
  const country = typed(asked.country);
  const own = typed(asked.own_topic);
  const focus = typed(asked.focus).replace(/\s+/g, " "); // two sentences on two lines are stored on one
  if (asked.mode !== "overview") return { error: "Only an Overview can be asked for now." };
  if (asked.language !== "en") return { error: "Only a report in English can be asked for now." };
  if (!country) return { error: "Name a country." };
  if (country.length < 2 || country.length > COUNTRY_MAX) return { error: `The country's name must have 2 to ${COUNTRY_MAX} characters.` };
  const listed = isTopic(asked.topic) ? asked.topic : null;
  if (!listed && !own) return { error: "Choose a topic, or write one in your own words." };
  if (!listed && own.length > OWN_TOPIC_MAX) return { error: `The topic may have at most ${OWN_TOPIC_MAX} characters.` };
  if (focus.length > FOCUS_MAX) return { error: `"What interests me most" may have at most ${FOCUS_MAX} characters.` };
  if (CONTROL.test(country) || CONTROL.test(focus) || (!listed && CONTROL.test(own))) return { error: "The text holds a character that cannot be stored. Write it on one line." };
  return { mode: "overview", language: "en", country, topic: listed, own_topic: listed ? null : own, focus: focus || null, standards: [] };
}
