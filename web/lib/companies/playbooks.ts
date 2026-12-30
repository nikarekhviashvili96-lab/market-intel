// The five industry playbooks as the site reads them (SPEC-0026 REQ-2609 to REQ-2611; PLAN-0017 T6): ./playbooks/*.json and
// ./industries.json are copies of ingest/companies/playbooks/ and ingest/companies/industries.json, held equal by
// tests/companies-playbooks.test.tsx. That they are whole is checked where they live, by ingest/companies/playbooks.py. `sentence`
// and `referenceOf` give word for word what ingest/companies/sentences.py and industries.py give: tests/fixtures/companies_sentences.json.
import { VIEWS_ON_PRICE } from "./summary";
import { exactPercent } from "./words";
import industries from "./industries.json";
import consumerStaples from "./playbooks/consumer-staples.json";
import industrialsAndAerospace from "./playbooks/industrials-and-aerospace.json";
import retail from "./playbooks/retail.json";
import semiconductorsAndHardware from "./playbooks/semiconductors-and-hardware.json";
import software from "./playbooks/software.json";

export type Reference = { name: string; link: string; date: string; as_of: string; column: string; groups: { group: string; firms: number; cell: string }[] };
export type PlaybookMeasure = {
  id: string;
  kind: string;
  formula: string;
  comes_from: string;
  misleads: string;
  next: string;
  no_level?: string;
  reference?: Reference;
  no_reference?: string;
  /** The form of its sentence; a measure that a filing's text gives has none, but `waits`: why it is empty. */
  sentence?: string;
  waits?: string;
  label?: string;
};
export type Playbook = { playbook: string; version: number; status: string; title: string; companies: string; measures: PlaybookMeasure[]; read_by_owner?: string };

/** In the order of SPEC-0026 REQ-2610. */
export const PLAYBOOKS: readonly Playbook[] = [software, retail, semiconductorsAndHardware, industrialsAndAerospace, consumerStaples];
/** What a company's row names when no playbook fits. */
export const NONE = "none";
/** What stands in the place of an industry, on the list and at the head of a company's page. */
export const noIndustry = (playbook: string | null): string => (playbook === NONE ? "No playbook fits" : "No industry yet");
export const playbookOf = (name: string | null): Playbook | undefined => PLAYBOOKS.find((book) => book.playbook === name);
/** Until the owner has read the file, everything taken from it is marked "draft" (REQ-2610). */
export const isDraft = (book: Pick<Playbook, "status">): boolean => book.status !== "final";
/** The measures a sentence can be made for: those calculated from the filings. */
export const calculated = (book: Playbook): PlaybookMeasure[] => book.measures.filter((measure) => measure.sentence !== undefined);

/** The owner's choice as it may be stored, or null when it is not one of the list (REQ-2611). */
export function parseChoice(playbook: unknown, second: unknown): { playbook: string; second_playbook: string | null } | null {
  if (typeof playbook !== "string" || (playbook !== NONE && !playbookOf(playbook))) return null;
  if (second === null || second === undefined || second === "") return { playbook, second_playbook: null };
  if (typeof second !== "string" || !playbookOf(second) || second === playbook || playbook === NONE) return null;
  return { playbook, second_playbook: second };
}

// ── the sentence
const REFUSED: readonly RegExp[] = [
  ...VIEWS_ON_PRICE.map(([pattern]) => pattern),
  /[$€£₾]/, // these sentences hold shares and rates only
  /\b(should|recommend\w*|advi[sc]e\w*|attractive|investors?)\b/i,
  /\b(within|below|above|normal\w*|good|weak|typical\w*|average)\b/i, // a verdict: a level is the owner's to give
];

/** Whether this text may not be shown. */
export function refused(text: string): boolean {
  const counted = text.replace(/“[^”]*”/g, ""); // a point in a quoted name or inside a number ends no sentence
  return (counted.match(/[.!?](?=\s|$)/g) ?? []).length !== 1 || !text.endsWith(".") || REFUSED.some((pattern) => pattern.test(text));
}

export type YearValue = readonly [year: number, value: number | string | null];

/** `points` are the fiscal years shown, oldest first; the last is the one spoken of. Null when it has no value (the cell's own
 *  reason stands there instead) or when the text fails its check. An earlier year without a value is passed over. */
export function sentence(form: string, points: readonly YearValue[], reference = ""): string | null {
  const [year, now] = points.at(-1) ?? [0, null];
  if (now === null) return null;
  const is = exactPercent(now);
  let text = form.replace("{value}", () => is.text).replace("{year}", `fiscal ${year}`);
  const earlier = points.slice(0, -1).find(([, value]) => value !== null);
  if (earlier) {
    const was = exactPercent(earlier[1]!);
    text += was.rounded === is.rounded ? `, the same as in fiscal ${earlier[0]}` : `, ${is.rounded > was.rounded ? "up" : "down"} from ${was.text} in fiscal ${earlier[0]}`;
  }
  text += reference ? `; ${reference}.` : ".";
  return refused(text) ? null : text;
}

// ── the published figures that may stand beside a company
export const OUTSIDE = "no reference: the industry code does not place the company in one of the groups quoted here";

const cell = (reference: Reference, group: string): string => reference.groups.find((one) => one.group === group)!.cell.replace("%", "e-2");

/** The published totals of these groups in words, for the end of a sentence. */
export function compared(reference: Reference, groups: readonly string[]): string {
  const cells = groups.map((group) => cell(reference, group)).sort((a, b) => Number(a) - Number(b));
  const [lowest, highest] = [exactPercent(cells[0]).text, exactPercent(cells.at(-1)!).text];
  const names = groups.map((group) => `“${group}”`);
  return groups.length === 1
    ? `for comparison: the total of the US group ${names[0]} was ${lowest} (${reference.as_of})`
    : `for comparison: the totals of the ${groups.length} US groups ${names.slice(0, -1).join(", ")} and ${names.at(-1)} ran from ${lowest} to ${highest} (${reference.as_of})`;
}

/** The reference that may stand beside a company with this industry code, in words, or "" and the reason why there is none. */
export function referenceOf(code: string, measure: PlaybookMeasure): { text: string; none: string } {
  const { reference } = measure;
  if (!reference) return { text: "", none: measure.no_reference ?? "" };
  const four = code.padStart(4, "0");
  const groups = industries.codes.find((row) => row.from <= four && four <= row.to)?.groups ?? [];
  if (!groups.length || !groups.every((group) => reference.groups.some((one) => one.group === group))) return { text: "", none: OUTSIDE };
  return { text: compared(reference, groups), none: "" };
}
