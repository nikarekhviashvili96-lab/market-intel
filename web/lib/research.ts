// Stored Research reports (SPEC-0025 REQ-2501, REQ-2514, REQ-2516, REQ-2517; PLAN-0016 and its deviations of 2026-12-28): the
// owner's requests and the reports the run stored, read with the owner's own session — row-level security answers nobody else.
//
// The page shows form 2 only, which ingest/research/report.py `body` makes: one text with its source numbers, the quotations
// behind them and one list of sources. The queries name the parts of the page (PAGE_PARTS), so what the run counted,
// doubted or left out (`record`, `methods`, `review`) is never even read here, and no statement's id leaves this file. The
// body is not trusted: every field is checked for its type and length, and one that does not hold — a source number
// without its source or its quotation above all — refuses the whole body. Nothing throws, an address becomes a link only
// through safeLink, and every string is shown as a text node.
//
// The list shows finished reports only; what came to nothing is folded away (the owner's order of 2026-12-29).
// Not in the cross-request cache, on purpose, as the issues are not. A read that fails never shows an error's text: the
// list says that nothing could be read, a report is "not found".
import type { SupabaseClient } from "@supabase/supabase-js";
import { isRecord, parseIssueId, present, safeLink, text } from "./issues";
import { countryMeant } from "./research-countries";
import { isTopic, TOPICS } from "./research-request";

export const RESEARCH_PATH = "/regulatory/research";

/** Why there is no report, for a reader: one plain sentence for each code of ingest/research/form/form.json "refusals"
 *  (tests/research.test.tsx holds the two lists of codes together). */
export const REFUSALS: Record<string, string> = {
  no_answer: "Nothing was found that could be proved, or a part of the work stopped early, so there is no report.",
  shape: "One part of the work came back incomplete, so there was no report to show.",
  plain_text: "The draft held something other than plain text, so it was not accepted.",
  document_not_read: "The draft named a document that had not been read, so it was not accepted.",
  quote_not_read: "The draft quoted words that do not stand in its sources, so it was not accepted.",
  too_many_failed: "More than half of what was found could not be proved from the sources, so no report was written.",
  conclusion_length: "The summary came out too long, so the report was not accepted.",
  conclusion_basis: "No sentence of the text could be proved from what was found, so there was no report to show.",
  comparison_rows: "The comparison was not complete, so the report was not accepted.",
  georgian: "The Georgian text was not complete, so the report was not accepted.",
  review_answer: "The check of the draft came back in a form that cannot be used, so there was no report to show.",
  method_differs: "The way of working had been changed in the meantime, so the run stopped.",
  plan_limit: "The plan's usage limit was reached before the report was ready. It can work again later.",
  check_fault: "Something went wrong while the report was being checked, so nothing was accepted.",
};
export const STOPPED = "The work stopped before the report was ready.";
export const NEVER_STARTED = "The work never started.";
const NOT_SHOWABLE = "A report was written, but it cannot be shown.";
const FIRST_FORM = "Made with the first form of the report, which is no longer shown.";

/** A quotation as it was read, and its translation by the AI when it is not English. */
export type Passage = { article: string | null; text: string; translation: string | null };
export type Source = { number: number; title: string; publisher: string; date: string | null; href: string | null };
/** One number in the text: the source it names and the quotations behind it, by their places in `passages`. */
export type Cite = { source: number; passages: number[] };
/** `pressOnly`: it rests on the press alone and its own words do not say so, so the page does. */
export type Sentence = { text: string; cites: Cite[]; pressOnly: boolean };
export type Block = { kind: "text"; sentences: Sentence[] } | { kind: "table"; columns: string[]; rows: Row[] };
export type Row = { cells: string[]; cites: Cite[]; pressOnly: boolean };
/** What stands on top when more than half of the main questions are open, or a part of the work is missing (ingest/research/
 *  report.py `standing`): how many are answered, how many of those without the figure of today they ask for, the names of the
 *  open ones, and in one plain line each what is missing and why. */
export type Partial = { answered: number; main: number; withoutFigure: number; partly: string[]; open: string[]; why: string[] };
/** The statements that passed the check and on which no part of the text rests, by question. */
export type Found = { question: string; statements: (Sentence & { notReviewed: boolean })[] };
/** One figure of a table that code made. "found": in a source; "calculated": from the figures in `of`; else why it is missing. */
export type Figure = { label: string; shown: string; date: string | null; cites: Cite[] };
export type FigureCell = {
  state: "found" | "calculated" | "not found" | "refused";
  shown: string | null;
  /** An amount of money rounded for the eye, "GEL 79.2 bn"; `shown` is then the exact one. null: `shown` is short already, and
   *  every report stored before 2026-12-31. */
  short: string | null;
  /** Older than twelve months at the run's day, and nothing newer was found. */
  newestFound: boolean;
  date: string | null;
  scope: string | null;
  reason: string | null;
  hosts: string[];
  cites: Cite[];
  pressOnly: boolean;
  notReviewed: boolean;
  formula: string | null;
  of: Figure[];
  /** What stands beside it: another source's figure of the same date that differs, and one adopted for a later date. */
  also: (Figure & { kind: "another source" | "later" })[];
};
export type Labelled = { label: string; cell: FigureCell };
/** `otherDates`: what no column holds: a mid-year value, and a source whose years end before the table's. */
export type Series = { label: string; scope: string | null; method: string[]; cells: FigureCell[]; otherDates: Figure[] };
export type BankRow = { bank: string; assets: FigureCell; share: FigureCell; owner: FigureCell; systemic: FigureCell };
/** The tables of the topic "Banking Sector Overview" (ingest/research/banking.py `for_page`); no other report has them. */
export type Banking = {
  keyFigures: Labelled[];
  /** `note`: which banks are of another date, and why no share of the largest was calculated. */
  banks: { date: string | null; rows: BankRow[]; top: Labelled[]; note: string | null };
  /** `missing`: the ratios of which nothing was found; a report stored before 2026-12-31 has an empty row for each instead. */
  soundness: { years: string[]; rows: Series[]; apart: Series[]; missing: string[] };
  /** The sites that refused us while a figure was sought there, said once under the tables. */
  refusedHosts: string[];
  note: string;
};
export type ReportBody = {
  /** null: every topic but "Banking Sector Overview". */
  banking: Banking | null;
  /** null: a whole report, and every report stored before 2026-12-30. */
  partial: Partial | null;
  inShort: Sentence[];
  glance: { question: string; answer: string; cites: Cite[]; pressOnly: boolean }[];
  sections: { heading: string; blocks: Block[] }[];
  /** The statements that passed and on which no part of the text rests. */
  plain: Found[];
  /** Each quotation once, however many sentences rest on it. */
  passages: Passage[];
  sources: Source[];
  notCovered: NotCovered | null;
};
/** `lines` stand open, `more` behind "More". A report stored before 2026-12-30's order has one line, `line`. */
export type NotCovered = { line: string | null; lines: string[]; more: string[] };
export type Request = { id: string; createdAt: string | null; country: string; topic: string };
export type Report = { id: number; createdAt: string | null; request: Request; body: ReportBody };
/** What became of a request. "none": it has no report, good or refused; it may still be on its way. */
export type Outcome = "none" | "finished" | "failed" | "first-form";
/** A request with what became of it; `reason` is set for "failed" and "first-form", the last three for "finished". */
export type Entry = { request: Request; outcome: Outcome; reason: string | null; madeAt: string | null; href: string | null; point: string | null; isPartial: boolean };

export const PARTIAL = "Partial report";
/** At what rests on the press alone without saying so: the words of ingest/research/form/form.json, "press_only". */
export const PRESS_ONLY = "Press report";
/** "2 of 9 main questions are answered, and 3 in part." An older report says instead how many lack their figure of today. */
export function partialLine({ answered, main, withoutFigure, partly }: Partial): string {
  const count = answered ? `${answered} of ${main} main questions ${answered === 1 ? "is" : "are"} answered` : `None of the ${main} main questions is answered${partly.length ? " in full" : ""}`;
  const figure = answered === 1 ? "but its figure of today is not in this report" : `for ${withoutFigure} of them the figure of today is not in this report`;
  return `${count}${partly.length ? `, and ${partly.length} in part` : ""}${withoutFigure ? `, ${figure}` : ""}.`;
}

const time = (v: unknown): string | null => (typeof v === "string" && Number.isFinite(Date.parse(v)) ? v : null);

// ── form 2, read strictly ──────────────────────────────────────────────────────────────────────────────────────────
// The limits stand a little above what the run can store (the SCHEMAs of ingest/research/report.py and findings.py).
class Broken extends Error {}
function insist(holds: boolean): asserts holds {
  if (!holds) throw new Broken();
}
function said(v: unknown, most: number): string {
  insist(typeof v === "string" && v.length <= most && v.trim() !== "");
  return v.trim();
}
const maybe = (v: unknown, most: number): string | null => (v === null || v === undefined ? null : said(v, most));
function each<T>(v: unknown, most: number, read: (entry: Record<string, unknown>) => T, least = 0): T[] {
  insist(Array.isArray(v) && v.length >= least && v.length <= most);
  return v.map((entry: unknown) => {
    insist(isRecord(entry));
    return read(entry);
  });
}
function strings(v: unknown, least: number, most: number, length: number): string[] {
  insist(Array.isArray(v) && v.length >= least && v.length <= most);
  return v.map((entry) => said(entry, length));
}
/** "Company": a bank's own report or site, from which a figure of that bank was read (ingest/research/fields.py `is_own_site`). */
const PUBLISHERS = ["Official", "International body", "Company", "Press"];

/** A list of short lines, or the one line of an older report. */
function readNotCovered(raw: unknown): NotCovered | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === "string") return { line: said(raw, 6000), lines: [], more: [] };
  insist(isRecord(raw));
  const [lines, more] = [strings(raw.lines, 0, 6, 300), strings(raw.more, 0, 60, 300)];
  insist(lines.length + more.length > 0);
  return { line: null, lines, more };
}

/** Its numbers must agree with each other and with the names: a count nobody can follow is no report. */
function readPartial(raw: unknown): Partial | null {
  if (raw === null || raw === undefined) return null;
  insist(isRecord(raw));
  const { answered, main } = raw;
  const withoutFigure = raw.without_figure ?? 0; // of an older report
  for (const n of [answered, main, withoutFigure]) insist(Number.isSafeInteger(n) && (n as number) >= 0);
  const open = strings(raw.open, 0, 50, 200);
  const partly = raw.partly === undefined ? [] : strings(raw.partly, 0, 50, 200);
  const why = raw.why === undefined ? [] : strings(raw.why, 1, 10, 400);
  const found = { answered: answered as number, main: main as number, withoutFigure: withoutFigure as number, partly, open, why };
  const left = open.length + partly.length;
  insist(found.answered + left === found.main && (2 * left > found.main || why.length > 0) && found.withoutFigure <= found.answered);
  return found;
}

const STATES = ["found", "calculated", "not found", "refused"];
const FIELD_DATE = /^(?:19|20)\d\d(?:-(?:0[1-9]|1[0-2])(?:-(?:0[1-9]|[12]\d|3[01]))?|-Q[1-4])?$/;
const fieldDate = (v: unknown): string | null => {
  const date = maybe(v, 10);
  insist(date === null || FIELD_DATE.test(date));
  return date;
};

/** A figure stands with its source, a calculated one with the figures it is made of, and a missing one with no value at all. */
function readBanking(raw: unknown, citesOf: (entry: Record<string, unknown>) => Cite[], isPressOnly: (entry: Record<string, unknown>) => boolean): Banking | null {
  if (raw === null || raw === undefined) return null;
  insist(isRecord(raw));
  const figure = (f: Record<string, unknown>): Figure => ({ label: said(f.label, 300), shown: said(f.shown, 200), date: fieldDate(f.date), cites: citesOf(f) });
  const cell = (c: unknown): FigureCell => {
    insist(isRecord(c) && STATES.includes(c.state as string) && (c.not_reviewed === undefined || c.not_reviewed === true));
    const state = c.state as FigureCell["state"];
    const isThere = state === "found" || state === "calculated";
    const [shown, hosts] = [maybe(c.shown, 200), strings(c.hosts, state === "refused" ? 1 : 0, 50, 260)];
    insist(isThere === (shown !== null) && (state === "found") === (c.rests_on !== undefined) && (state === "calculated") === (c.of !== undefined));
    return {
      state, shown, hosts, short: isThere ? maybe(c.short, 60) : null, newestFound: c.newest_found === true, date: fieldDate(c.date), scope: maybe(c.scope, 60), reason: maybe(c.reason, 300),
      cites: state === "found" ? citesOf(c) : [],
      pressOnly: isPressOnly(c), notReviewed: c.not_reviewed === true,
      formula: state === "calculated" ? said(c.formula, 200) : null,
      of: state === "calculated" ? each(c.of, 8, figure, 2) : [],
      also: c.also === undefined ? [] : each(c.also, 6, (f) => {
        insist(f.kind === "another source" || f.kind === "later");
        return { ...figure(f), kind: f.kind };
      }, 1),
    };
  };
  const labelled = (r: Record<string, unknown>): Labelled => ({ label: said(r.label, 120), cell: cell(r.cell) });
  const { largest_banks: banks, soundness } = raw;
  insist(isRecord(banks) && isRecord(soundness));
  const years = strings(soundness.years, 0, 5, 4);
  const series = (r: Record<string, unknown>): Series => {
    insist(Array.isArray(r.cells) && r.cells.length === years.length);
    return { label: said(r.label, 120), scope: maybe(r.scope, 60), method: strings(r.method, 0, 10, 400), cells: r.cells.map(cell), otherDates: r.other_dates === undefined ? [] : each(r.other_dates, 3, figure) };
  };
  return {
    keyFigures: each(raw.key_figures, 40, labelled, 1),
    banks: { date: fieldDate(banks.date), rows: each(banks.rows, 10, (r) => ({ bank: said(r.bank, 200), assets: cell(r.assets), share: cell(r.share), owner: cell(r.owner), systemic: cell(r.systemic) })), top: each(banks.top, 2, labelled), note: maybe(banks.note, 1000) },
    soundness: { years, rows: each(soundness.rows, 12, series), apart: each(soundness.apart, 60, series), missing: soundness.missing === undefined ? [] : strings(soundness.missing, 0, 12, 120) },
    refusedHosts: raw.refused_hosts === undefined ? [] : strings(raw.refused_hosts, 0, 50, 260),
    note: said(raw.note, 400),
  };
}
const cellsOf = ({ keyFigures, banks, soundness }: Banking): FigureCell[] => [
  ...[...keyFigures, ...banks.top].map((r) => r.cell),
  ...banks.rows.flatMap((r) => [r.assets, r.share, r.owner, r.systemic]),
  ...[...soundness.rows, ...soundness.apart].flatMap((r) => r.cells),
];

function readBody(raw: Record<string, unknown>): ReportBody {
  insist(raw.form === 2 && isRecord(raw.evidence));
  const evidence = raw.evidence;
  const sources = each(raw.sources, 300, (s): Source => {
    insist(Number.isSafeInteger(s.n) && (s.n as number) > 0 && PUBLISHERS.includes(s.publisher as string) && typeof s.address === "string");
    return { number: s.n as number, title: said(s.title, 600), publisher: s.publisher as string, date: maybe(s.date, 100), href: safeLink(s.address) };
  });
  const numbers = new Set(sources.map((s) => s.number));
  insist(numbers.size === sources.length);

  const passages: Passage[] = [];
  const places = new Map<string, number>();
  const placeOf = (passage: Passage): number => {
    const key = JSON.stringify([passage.article, passage.text, passage.translation]);
    const known = places.get(key);
    if (known !== undefined) return known;
    places.set(key, passages.length);
    return passages.push(passage) - 1;
  };
  const quoted = new Map<string, Cite[]>(); // a statement's quotations, read once
  const quotesOf = (id: string): Cite[] => {
    const known = quoted.get(id);
    if (known) return known;
    insist(Object.hasOwn(evidence, id)); // "constructor" is a word every object carries
    const read = each(evidence[id], 10, (q): Cite => {
      insist(numbers.has(q.source as number));
      return { source: q.source as number, passages: [placeOf({ article: maybe(q.article, 200), text: said(q.text, 2000), translation: maybe(q.translation, 3000) })] };
    }, 1);
    quoted.set(id, read);
    return read;
  };
  /** The numbers of a sentence are exactly the sources of the quotations it rests on: none without a quotation, none kept back. */
  const citesOf = (entry: Record<string, unknown>): Cite[] => {
    const quotes = strings(entry.rests_on, 1, 10, 10).flatMap(quotesOf);
    const { cites } = entry;
    insist(Array.isArray(cites) && new Set(cites).size === cites.length && cites.length === new Set(quotes.map((q) => q.source)).size);
    return cites.map((source: unknown) => {
      const behind = quotes.filter((q) => q.source === source);
      insist(behind.length > 0);
      return { source: source as number, passages: [...new Set(behind.flatMap((q) => q.passages))] };
    });
  };
  /** Set by the code that checked the report, never by the model; a report stored before 2026-12-30 has none. */
  const isPressOnly = (entry: Record<string, unknown>): boolean => {
    insist(entry.press_only === undefined || entry.press_only === true);
    return entry.press_only === true;
  };
  const sentence = (s: Record<string, unknown>): Sentence => ({ text: said(s.text, 1000), cites: citesOf(s), pressOnly: isPressOnly(s) });

  const found = {
    partial: readPartial(raw.partial),
    banking: readBanking(raw.banking, citesOf, isPressOnly),
    inShort: each(raw.in_short, 10, sentence),
    glance: each(raw.glance, 20, (line) => ({ question: said(line.question, 200), answer: said(line.answer, 400), cites: citesOf(line), pressOnly: isPressOnly(line) })),
    sections: each(raw.sections, 12, (section) => ({
      heading: said(section.heading, 200),
      blocks: each(section.blocks, 15, (block): Block => {
        if (block.kind === "text") return { kind: "text", sentences: each(block.sentences, 15, sentence, 1) };
        insist(block.kind === "table");
        const columns = strings(block.columns, 2, 5, 120);
        return { kind: "table", columns, rows: each(block.rows, 30, (row) => ({ cells: strings(row.cells, columns.length, columns.length, 400), cites: citesOf(row), pressOnly: isPressOnly(row) }), 1) };
      }, 1),
    })),
    plain: each(raw.plain ?? [], 50, (group): Found => ({
      question: said(group.question, 200),
      statements: each(group.statements, 700, (s) => {
        insist(typeof s.not_reviewed === "boolean");
        return { text: said(s.text, 1600), cites: citesOf(s), pressOnly: isPressOnly(s), notReviewed: s.not_reviewed };
      }, 1),
    })),
    passages,
    sources,
    notCovered: readNotCovered(raw.not_covered),
  };
  insist(found.inShort.length > 0 || found.sections.length > 0 || found.plain.length > 0 || found.banking !== null); // a page with nothing to read is no report
  // a list in the text's place, and one nobody reviewed, says on top why it is one; "Also found" needs no word
  const isWhole = (found.inShort.length > 0 || found.sections.length > 0) && !found.plain.some((group) => group.statements.some((s) => s.notReviewed)) && !(found.banking && cellsOf(found.banking).some((c) => c.notReviewed));
  insist(isWhole || (found.partial !== null && found.partial.why.length > 0));
  return found;
}

/** The stored body as the page shows it, or null when it is not form 2 whole. */
export function parseReportBody(raw: unknown): ReportBody | null {
  try {
    return isRecord(raw) ? readBody(raw) : null;
  } catch (e) {
    if (e instanceof Broken) return null;
    throw e;
  }
}

export function parseRequest(raw: unknown): Request | null {
  if (!isRecord(raw)) return null;
  const [id, country, own] = [text(raw.id), text(raw.country), text(raw.own_topic)];
  const topic = isTopic(raw.topic) ? TOPICS[raw.topic] : own;
  // a stored name is never changed; it is shown as the list writes it
  return id && country && topic ? { id, createdAt: time(raw.created_at), country: countryMeant(country)?.name ?? country, topic } : null;
}

export const requestTitle = (r: Request) => `${r.country} — ${r.topic}`;

const DATE = new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "Asia/Tbilisi" });
/** The Tbilisi day a stored time falls on. */
export const dayOf = (iso: string | null) => (iso ? DATE.format(new Date(iso)) : null);

/** The card's sentence: the first of the text, or of what is listed the first that was reviewed. What rests on the press alone
 *  says so on the card too; where nothing was reviewed the card has none (security review of 2026-12-30, S2). */
function pointOf(body: ReportBody): string | null {
  const first = body.inShort.at(0) ?? body.plain.flatMap((group) => group.statements).find((s) => !s.notReviewed);
  return first ? `${first.text}${first.pressOnly ? ` (${PRESS_ONLY})` : ""}` : null;
}

/** `stored` is the request's row of REPORT_COLUMNS, when it has one. A stored report that does not hold whole counts as an
 *  attempt that failed: there is nothing to open. */
export function entryOf(request: Request, stored: Record<string, unknown> | undefined): Entry {
  const nothing = { request, reason: null, madeAt: null, href: null, point: null, isPartial: false };
  if (!stored) return { ...nothing, outcome: "none" };
  if (stored.status !== "ok") {
    const known = typeof stored.reason === "string" && Object.hasOwn(REFUSALS, stored.reason);
    return { ...nothing, outcome: "failed", reason: known ? REFUSALS[stored.reason as string] : STOPPED };
  }
  if (stored.form === null || stored.form === undefined) return { ...nothing, outcome: "first-form", reason: FIRST_FORM };
  const id = parseIssueId(String(stored.id));
  const body = parseReportBody(stored);
  if (!body || id === null) return { ...nothing, outcome: "failed", reason: NOT_SHOWABLE };
  return { ...nothing, outcome: "finished", madeAt: time(stored.created_at), href: `${RESEARCH_PATH}/${id}`, point: pointOf(body), isPartial: body.partial !== null };
}

const REQUEST_COLUMNS = "id, created_at, country, topic, own_topic";
/** The parts of a stored body that a page may show. Everything else of it stays in the database. */
const PAGE_PARTS = ["form", "in_short", "glance", "banking", "sections", "plain", "evidence", "sources", "partial", "not_covered"];
export const REPORT_COLUMNS = ["id", "request_id", "created_at", "status", "reason", ...PAGE_PARTS.map((part) => `${part}:body->${part}`)].join(", ");
/** The newest requests a list shows; at two runs a day this is more than a month. */
export const LIST_LIMIT = 100;

type Answer = { data: unknown; error: unknown };
const rowsOf = (a: Answer): Record<string, unknown>[] => (Array.isArray(a.data) ? a.data.filter(isRecord) : []);
const table = (supabase: SupabaseClient, name: "research_requests" | "research_reports") => supabase.schema("markets").from(name);

const at = (r: Request) => (r.createdAt ? Date.parse(r.createdAt) : 0);

/** Every request with what became of it, newest first, or null when they could not be read. */
export async function loadEntries(supabase: SupabaseClient): Promise<Entry[] | null> {
  try {
    const [requests, reports] = (await Promise.all([
      table(supabase, "research_requests").select(REQUEST_COLUMNS).order("created_at", { ascending: false }).limit(LIST_LIMIT),
      table(supabase, "research_reports").select(REPORT_COLUMNS).order("created_at", { ascending: false }).limit(LIST_LIMIT),
    ])) as Answer[];
    if (requests.error || reports.error) return null;
    const byRequest = new Map(rowsOf(reports).map((r) => [r.request_id, r]));
    return rowsOf(requests).map(parseRequest).filter(present).sort((a, b) => at(b) - at(a)).map((r) => entryOf(r, byRequest.get(r.id)));
  } catch {
    return null;
  }
}

/** The newest request alone, for the card that asks every some seconds; null when nothing is stored. Throws when it cannot
 *  be read. `made`: when the newest reports of today's form were stored, for the usual time. */
export async function loadNewest(supabase: SupabaseClient): Promise<{ entry: Entry | null; made: number[] }> {
  const [requests, reports] = (await Promise.all([
    table(supabase, "research_requests").select(REQUEST_COLUMNS).order("created_at", { ascending: false }).limit(1),
    table(supabase, "research_reports").select("created_at, form:body->form").eq("status", "ok").order("created_at", { ascending: false }).limit(20),
  ])) as Answer[];
  if (requests.error || reports.error) throw new Error("the requests could not be read");
  const made = rowsOf(reports).filter((r) => r.form === 2).map((r) => Date.parse(String(r.created_at)));
  const request = parseRequest(rowsOf(requests).at(0));
  if (!request) return { entry: null, made };
  const own = (await table(supabase, "research_reports").select(REPORT_COLUMNS).eq("request_id", request.id).limit(1)) as Answer;
  if (own.error) throw new Error("the report could not be read");
  return { entry: entryOf(request, rowsOf(own).at(0)), made };
}

/** One finished report by its id (already checked by parseIssueId), or null: refused, broken, of nobody, or not read. */
export async function loadReport(supabase: SupabaseClient, id: number): Promise<Report | null> {
  try {
    const stored = (await table(supabase, "research_reports").select(REPORT_COLUMNS).eq("id", id).eq("status", "ok").limit(1)) as Answer;
    const row = stored.error ? undefined : rowsOf(stored).at(0);
    const body = row ? parseReportBody(row) : null;
    if (!row || !body || typeof row.request_id !== "string") return null;
    const asked = (await table(supabase, "research_requests").select(REQUEST_COLUMNS).eq("id", row.request_id).limit(1)) as Answer;
    const request = asked.error ? null : parseRequest(rowsOf(asked).at(0));
    return request ? { id, createdAt: time(row.created_at), request, body } : null;
  } catch {
    return null;
  }
}
