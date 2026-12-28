// Stored Research reports (SPEC-0025 REQ-2501, REQ-2514, REQ-2516, REQ-2517; PLAN-0016 T6): the owner's requests and the
// reports the run stored, read with the owner's own session — row-level security answers nobody else.
//
// The body is what ingest/research/check.py `body` made: the parts in their order with their headings, tables, marks and
// sentences. The page renders what it is given, so the form is corrected in one place (ingest/research/form). It is not
// trusted here, as lib/issues.ts does not trust an issue's: every field is checked for its type, a broken one is left out
// (one that would weaken a statement refuses the whole body, `honest`), nothing throws, and an address becomes a link only through safeLink. Every string is shown as a text node.
//
// Not in the cross-request cache, on purpose, as the issues are not. A read that fails never shows an error's text: the
// list says that nothing could be read, a report is "not found".
import type { SupabaseClient } from "@supabase/supabase-js";
import { WORDS_A_MINUTE } from "./issue-look";
import { isRecord, parseIssueId, present, safeLink, text } from "./issues";
import { isTopic, TOPICS } from "./research-request";

export const RESEARCH_PATH = "/regulatory/research";
export const MODES = { overview: "Overview", comparison: "Comparison" } as const;
export type Mode = keyof typeof MODES;

/** Why there is no report, in plain words: the English sentences of ingest/research/form/form.json "refusals"
 *  (tests/research.test.tsx holds the two lists together). */
export const REFUSALS: Record<string, string> = {
  no_answer: "A part of the run ended without an answer.",
  shape: "An answer did not have the agreed form.",
  plain_text: "An answer held markup, a web address or hidden characters.",
  document_not_read: "A statement named a document that was not read for it.",
  quote_not_read: "A quotation does not stand in what was read.",
  too_many_failed: "More than half of the statements failed the check.",
  conclusion_length: "The conclusions are too long.",
  conclusion_basis: "The conclusions do not rest on statements that passed.",
  comparison_rows: "The comparison does not have each requirement exactly once.",
  georgian: "The Georgian text is not complete or not mostly Georgian.",
  review_answer: "The reviewer's answer held something it may not hold.",
  method_differs: "The method used is not the one kept in the repository.",
  plan_limit: "The plan's usage limit was reached. Start the report again yourself later.",
  check_fault: "The check itself failed, so nothing was accepted.",
};

export type Source = { number: number; title: string; href: string | null; address: string | null; label: string | null };
export type Quote = { text: string; translation: string | null; source: Source | null };
export type Statement = {
  id: string;
  text: string | null;
  level: string | null;
  sources: Source[];
  quotes: Quote[];
  press: boolean;
  /** The sentences of the review at this statement: "The reviewer doubts this: …", "Not reviewed: …". */
  marks: string[];
  /** A table row's fields by name; null is a field that could not be established. */
  row: Record<string, string | null> | null;
  law: { title: string; date: string | null; version: string | null; textDate: string | null; warning: boolean } | null;
  requirement: { title: string | null; mark: string | null; gap: string | null; chosenByAi: boolean } | null;
};
export type Part = {
  id: string;
  heading: string;
  /** Sentences without a source of their own: the conclusions (each with the statements it rests on) and what code wrote. */
  sentences: { text: string; restsOn: string[] }[];
  statements: Statement[];
  /** A table's columns: the field each shows and its heading. */
  columns: { field: string; heading: string }[];
  /** The topics the review missed in this part, as sentences. */
  missing: string[];
  documents: Source[];
};
/** One entry of "Left out by the check": what a session gave and the check did not accept, with the rules it broke. */
export type LeftOut = { id: string; part: string | null; text: string | null; fields: string[]; quotes: Quote[]; sources: Source[]; rules: string[] };
export type ReportBody = {
  language: "en" | "ka";
  parts: Part[];
  notes: string[];
  /** How many statements were given and how many the check left out. */
  checkNotice: string | null;
  notice: string | null;
  removed: { heading: string; statements: (Statement & { sentence: string | null })[] } | null;
  leftOut: { heading: string; note: string; statements: LeftOut[] } | null;
  /** What the report itself rests on; a document only a left-out statement names is not one of them. */
  sources: Source[];
  methods: { name: string; version: number }[];
  marks: Record<string, string>;
  texts: typeof TEXTS;
};
export type Request = { id: string; createdAt: string | null; mode: Mode; country: string; topic: string };
export type Report = { id: number; createdAt: string | null; request: Request; body: ReportBody };
/** `key` is the request's id; `reported` is false while it has no report, good or refused. */
export type Card = { key: string; reported: boolean; href: string | null; label: string; state: string | null; title: string; point: string | null; facts: string[] };

/** The sentences the page puts at a statement, when a stored body brings none: the form's own in English. */
const TEXTS = {
  none_stated: "none stated",
  not_original: "The original text of this law was not read, only a translation; an article may have changed since.",
  ai_translation: "Unofficial translation by AI",
  press_only: "Rests only on the press",
  chosen_by_ai: "chosen by the AI",
  method: "Method: {name}, version {version}",
};
export const NOT_ESTABLISHED = "could not be established";

// A body that is not the run's must not make the page huge: above these totals, over all parts and the removed list, it is
// no report. A run stores far less (ingest/research/form/__init__.py): a Comparison with two standards has six sessions of at
// most 80 statements with at most 4 quotes each, so 480 and 1,920, or 960 and 3,840 if every one were also removed. A statement
// the check left out stands in its own list instead of its part (a comparison's fallen row in both, without its quotes).
const MAX_STATEMENTS = 2000;
const MAX_QUOTES = 8000;
const MAX_ENTRIES = 100;
const many = (v: unknown, most = MAX_ENTRIES): unknown[] => (Array.isArray(v) ? v.slice(0, most) : []);
const strings = (v: unknown): string[] => many(v).map(text).filter(present);
const time = (v: unknown): string | null => (typeof v === "string" && Number.isFinite(Date.parse(v)) ? v : null);

function readSource(raw: unknown): Source | null {
  if (!isRecord(raw) || typeof raw.number !== "number" || !Number.isSafeInteger(raw.number)) return null;
  const [address, href] = [text(raw.address), safeLink(raw.address)];
  return { number: raw.number, title: text(raw.title) ?? address ?? `Document ${raw.number}`, href, address, label: text(raw.label_text) };
}

type Known = Map<unknown, Source>; // by number; asked with stored values
/** The documents of these numbers, in the body's order: official and international first. */
const sourcesOf = (known: Known, raw: unknown): Source[] => {
  const wanted = new Set(many(raw));
  return [...known.values()].filter((s) => wanted.has(s.number));
};

/** False when what weakens a statement — the reviewer's marks, "only the press", its documents — is there but cannot be
 *  read whole. Left out, it would show a doubted statement as a sound one, so such a body is refused. */
function honest(s: Record<string, unknown>, known: Known): boolean {
  const { marks, press, documents } = s;
  return (
    (marks === undefined || (Array.isArray(marks) && marks.length <= MAX_ENTRIES && marks.every((m) => isRecord(m) && text(m.sentence)))) &&
    (press === undefined || typeof press === "boolean") &&
    (documents === undefined || (Array.isArray(documents) && documents.length <= MAX_ENTRIES && documents.every((n) => known.has(n))))
  );
}

/** Every statement of the body is honest, and there are not more of them than a run could store. */
function acceptable(raw: Record<string, unknown>, known: Known): boolean {
  const holders = [...many(raw.parts), raw.removed, raw.left_out].filter(isRecord);
  const lists = holders.map((h) => (Array.isArray(h.statements) ? (h.statements as unknown[]) : []));
  if (lists.reduce((n, l) => n + l.length, 0) > MAX_STATEMENTS) return false;
  const statements = lists.flat().filter(isRecord);
  if (statements.reduce((n, s) => n + (Array.isArray(s.quotes) ? s.quotes.length : 0), 0) > MAX_QUOTES) return false;
  return statements.every((s) => honest(s, known));
}

function readStatement(raw: unknown, known: Known): Statement | null {
  if (!isRecord(raw)) return null;
  const id = text(raw.id);
  if (!id || !/^[a-z]+[0-9]+$/.test(id)) return null; // it becomes an anchor of the page
  const [law, requirement] = [isRecord(raw.law) ? raw.law : null, isRecord(raw.requirement) ? raw.requirement : null];
  const lawTitle = text(law?.title);
  return {
    id,
    text: text(raw.text),
    level: text(raw.level),
    sources: sourcesOf(known, raw.documents),
    quotes: many(raw.quotes)
      .map((q) => (isRecord(q) && text(q.text) ? { text: text(q.text)!, translation: text(q.translation), source: known.get(q.document) ?? null } : null))
      .filter(present),
    press: raw.press === true,
    marks: many(raw.marks)
      .map((m) => (isRecord(m) ? text(m.sentence) : null))
      .filter(present),
    row: isRecord(raw.row) ? Object.fromEntries(Object.entries(raw.row).map(([name, value]) => [name, text(value)])) : null,
    law: law && lawTitle ? { title: lawTitle, date: text(law.date), version: text(law.version), textDate: text(law.text_date), warning: law.warning !== false } : null,
    requirement: requirement
      ? { title: text(requirement.title), mark: text(requirement.mark), gap: text(requirement.gap), chosenByAi: requirement.chosen_by_ai === true }
      : null,
  };
}

const readStatements = (raw: unknown, known: Known) =>
  many(raw, MAX_STATEMENTS)
    .map((s) => readStatement(s, known))
    .filter(present);

function readLeftOut(raw: unknown, known: Known): LeftOut | null {
  const s = readStatement(raw, known);
  if (!s || !isRecord(raw)) return null;
  return { id: s.id, part: text(raw.part), text: s.text, fields: strings(raw.fields), quotes: s.quotes, sources: s.sources, rules: strings(raw.rules) };
}

function readPart(raw: unknown, known: Known): Part | null {
  if (!isRecord(raw)) return null;
  const [id, heading] = [text(raw.id), text(raw.heading)];
  if (!id || !heading) return null;
  const fields = many(raw.fields);
  return {
    id,
    heading,
    sentences: many(raw.sentences)
      .map((s) => {
        const words = isRecord(s) ? text(s.text) : text(s);
        return words ? { text: words, restsOn: isRecord(s) ? strings(s.rests_on) : [] } : null;
      })
      .filter(present),
    statements: readStatements(raw.statements, known),
    columns: many(raw.columns)
      .map((c, i) => ({ field: text(fields[i]), heading: text(c) }))
      .filter((c): c is { field: string; heading: string } => c.field !== null && c.heading !== null),
    missing: strings(raw.missing),
    documents: sourcesOf(known, raw.documents),
  };
}

/** The stored body as the page shows it, or null when there is no report to show: it holds no part at all, or it is not
 *  `acceptable`. */
export function parseReportBody(raw: unknown): ReportBody | null {
  if (!isRecord(raw)) return null;
  const sources = many(raw.documents, MAX_STATEMENTS).map(readSource).filter(present);
  const known: Known = new Map<unknown, Source>(sources.map((s) => [s.number, s]));
  if (!acceptable(raw, known)) return null;
  const parts = many(raw.parts)
    .map((p) => readPart(p, known))
    .filter(present);
  if (!parts.length) return null;
  const removed = isRecord(raw.removed) ? raw.removed : null;
  const leftOut = isRecord(raw.left_out) ? raw.left_out : null;
  const unlisted = new Set(many(raw.documents, MAX_STATEMENTS).flatMap((d) => (isRecord(d) && d.listed === false ? [d.number] : [])));
  const methods = many(raw.methods)
    .map((m) => (isRecord(m) && text(m.name) && typeof m.version === "number" ? { name: text(m.name)!.replaceAll("-", " "), version: m.version } : null))
    .filter(present);
  const given = isRecord(raw.texts) ? raw.texts : {};
  return {
    language: raw.language === "ka" ? "ka" : "en",
    parts,
    notes: strings(raw.notes),
    checkNotice: text(raw.check_notice),
    notice: text(raw.notice),
    removed: removed
      ? {
          heading: text(removed.heading) ?? "What was removed by the review",
          statements: many(removed.statements, MAX_STATEMENTS)
            .map((s) => {
              const statement = readStatement(s, known);
              return statement && isRecord(s) ? { ...statement, sentence: text(s.sentence) } : null;
            })
            .filter(present),
        }
      : null,
    leftOut: leftOut
      ? {
          heading: text(leftOut.heading) ?? "Left out by the check",
          note: text(leftOut.note) ?? "Not reliable, and no part of the report.",
          statements: many(leftOut.statements, MAX_STATEMENTS)
            .map((s) => readLeftOut(s, known))
            .filter(present),
        }
      : null,
    sources: sources.filter((s) => !unlisted.has(s.number)),
    // several sessions use one method: it is named once
    methods: methods.filter((m, i) => methods.findIndex((o) => o.name === m.name && o.version === m.version) === i),
    marks: isRecord(raw.marks) ? Object.fromEntries(Object.entries(raw.marks).flatMap(([k, v]) => (text(v) ? [[k, text(v)!]] : []))) : {},
    texts: Object.fromEntries(Object.entries(TEXTS).map(([name, english]) => [name, text(given[name]) ?? english])) as typeof TEXTS,
  };
}

export function parseRequest(raw: unknown): Request | null {
  if (!isRecord(raw)) return null;
  const [id, country, own] = [text(raw.id), text(raw.country), text(raw.own_topic)];
  const topic = isTopic(raw.topic) ? TOPICS[raw.topic] : own;
  if (!id || !country || !topic || (raw.mode !== "overview" && raw.mode !== "comparison")) return null;
  return { id, createdAt: time(raw.created_at), mode: raw.mode, country, topic };
}

export const requestTitle = (r: Request) => `${r.country} — ${r.topic}`;

const plural = (n: number, one: string, more: string) => `${n} ${n === 1 ? one : more}`;
const words = (s: string | null) => (s ? s.split(/\s+/).filter(Boolean).length : 0);

/** "5 pages read", "14 min read". A page counts when a statement or a link of the report rests on it, so each was really
 *  read; the original wording of a quote that has a translation is not counted into the minutes. */
export function reportFacts(body: ReportBody): string[] {
  const of = (s: Statement) => words(s.text) + words(s.row?.name ?? null) + words(s.requirement?.gap ?? null) + s.quotes.reduce((n, q) => n + words(q.translation ?? q.text), 0);
  const total = body.parts.reduce((n, p) => n + p.sentences.reduce((m, s) => m + words(s.text), 0) + p.statements.reduce((m, s) => m + of(s), 0), 0);
  return [plural(body.sources.length, "page read", "pages read"), `${Math.max(1, Math.ceil(total / WORDS_A_MINUTE))} min read`];
}

const DATE = new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "Asia/Tbilisi" });
/** The Tbilisi day a stored time falls on. */
export const dayOf = (iso: string | null) => (iso ? DATE.format(new Date(iso)) : null);

/** One card of the list. A request without a report says so and shows its id; a refused one shows its reason; neither
 *  has a page to open. */
export function cardOf(request: Request, stored: Record<string, unknown> | undefined): Card {
  const head = { key: request.id, reported: stored !== undefined, label: MODES[request.mode], title: requestTitle(request) };
  const day = dayOf(request.createdAt);
  const asked = day ? [`Asked ${day}`] : [];
  if (!stored) return { ...head, href: null, state: "Not run yet", point: `Request ${request.id}`, facts: asked };
  const id = parseIssueId(String(stored.id));
  const body = stored.status === "ok" ? parseReportBody(stored.body) : null;
  if (body && id !== null) return { ...head, href: `${RESEARCH_PATH}/${id}`, state: null, point: body.parts[0].sentences.at(0)?.text ?? null, facts: reportFacts(body) };
  const reason = typeof stored.reason === "string" && Object.hasOwn(REFUSALS, stored.reason) ? REFUSALS[stored.reason] : "The stored report could not be shown.";
  return { ...head, href: null, state: stored.status === "refused" ? "Refused" : null, point: reason, facts: asked };
}

const REQUEST_COLUMNS = "id, created_at, mode, country, topic, own_topic";
const REPORT_COLUMNS = "id, request_id, created_at, status, reason, body";
/** The newest requests a list shows; at two runs a day this is more than a month. */
export const LIST_LIMIT = 100;

type Answer = { data: unknown; error: unknown };
const rowsOf = (a: Answer): Record<string, unknown>[] => (Array.isArray(a.data) ? a.data.filter(isRecord) : []);
const table = (supabase: SupabaseClient, name: "research_requests" | "research_reports") => supabase.schema("markets").from(name);

/** Every request with its report, newest request first, or null when they could not be read — as long as the tables are
 *  not on the live database (PLAN-0016 T3) that is always so. */
export async function loadCards(supabase: SupabaseClient): Promise<Card[] | null> {
  try {
    const [requests, reports] = (await Promise.all([
      table(supabase, "research_requests").select(REQUEST_COLUMNS).order("created_at", { ascending: false }).limit(LIST_LIMIT),
      table(supabase, "research_reports").select(REPORT_COLUMNS).order("created_at", { ascending: false }).limit(LIST_LIMIT),
    ])) as Answer[];
    if (requests.error || reports.error) return null;
    const byRequest = new Map(rowsOf(reports).map((r) => [r.request_id, r]));
    const at = (r: Request) => (r.createdAt ? Date.parse(r.createdAt) : 0);
    return rowsOf(requests).map(parseRequest).filter(present).sort((a, b) => at(b) - at(a)).map((r) => cardOf(r, byRequest.get(r.id)));
  } catch {
    return null;
  }
}

/** One finished report by its id (already checked by parseIssueId), or null: refused, broken, of nobody, or not read. */
export async function loadReport(supabase: SupabaseClient, id: number): Promise<Report | null> {
  try {
    const stored = (await table(supabase, "research_reports").select(REPORT_COLUMNS).eq("id", id).eq("status", "ok").limit(1)) as Answer;
    const row = stored.error ? undefined : rowsOf(stored).at(0);
    const body = row ? parseReportBody(row.body) : null;
    if (!row || !body || typeof row.request_id !== "string") return null;
    const asked = (await table(supabase, "research_requests").select(REQUEST_COLUMNS).eq("id", row.request_id).limit(1)) as Answer;
    const request = asked.error ? null : parseRequest(rowsOf(asked).at(0));
    return request ? { id, createdAt: time(row.created_at), request, body } : null;
  } catch {
    return null;
  }
}
