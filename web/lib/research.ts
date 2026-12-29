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
// Not in the cross-request cache, on purpose, as the issues are not. A read that fails never shows an error's text: the
// list says that nothing could be read, a report is "not found".
import type { SupabaseClient } from "@supabase/supabase-js";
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

/** A quotation as it was read, and its translation by the AI when it is not English. */
export type Passage = { article: string | null; text: string; translation: string | null };
export type Source = { number: number; title: string; publisher: string; date: string | null; href: string | null };
/** One number in the text: the source it names and the quotations behind it, by their places in `passages`. */
export type Cite = { source: number; passages: number[] };
export type Sentence = { text: string; cites: Cite[] };
export type Block = { kind: "text"; sentences: Sentence[] } | { kind: "table"; columns: string[]; rows: { cells: string[]; cites: Cite[] }[] };
export type ReportBody = {
  inShort: Sentence[];
  glance: { question: string; answer: string; cites: Cite[] }[];
  sections: { heading: string; blocks: Block[] }[];
  /** Each quotation once, however many sentences rest on it. */
  passages: Passage[];
  sources: Source[];
  notCovered: string | null;
};
export type Request = { id: string; createdAt: string | null; mode: Mode; country: string; topic: string };
export type Report = { id: number; createdAt: string | null; request: Request; body: ReportBody };
/** `key` is the request's id; `reported` is false while it has no report, good or refused. */
export type Card = { key: string; reported: boolean; href: string | null; label: string; state: string | null; title: string; point: string | null; facts: string[] };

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
const PUBLISHERS = ["Official", "International body", "Press"];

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
  const sentence = (s: Record<string, unknown>): Sentence => ({ text: said(s.text, 1000), cites: citesOf(s) });

  return {
    inShort: each(raw.in_short, 10, sentence),
    glance: each(raw.glance, 20, (line) => ({ question: said(line.question, 200), answer: said(line.answer, 400), cites: citesOf(line) })),
    sections: each(raw.sections, 12, (section) => ({
      heading: said(section.heading, 200),
      blocks: each(section.blocks, 15, (block): Block => {
        if (block.kind === "text") return { kind: "text", sentences: each(block.sentences, 15, sentence, 1) };
        insist(block.kind === "table");
        const columns = strings(block.columns, 2, 5, 120);
        return { kind: "table", columns, rows: each(block.rows, 30, (row) => ({ cells: strings(row.cells, columns.length, columns.length, 400), cites: citesOf(row) }), 1) };
      }, 1),
    }), 1),
    passages,
    sources,
    notCovered: maybe(raw.not_covered, 6000),
  };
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
  if (!id || !country || !topic || (raw.mode !== "overview" && raw.mode !== "comparison")) return null;
  return { id, createdAt: time(raw.created_at), mode: raw.mode, country, topic };
}

export const requestTitle = (r: Request) => `${r.country} — ${r.topic}`;

const DATE = new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "Asia/Tbilisi" });
/** The Tbilisi day a stored time falls on. */
export const dayOf = (iso: string | null) => (iso ? DATE.format(new Date(iso)) : null);

const FIRST_FORM = "Made with the first form of the report; not shown any more. You can delete it.";

/** One card of the list. A request without a report says so and shows its id; a refused one shows its reason; one of the
 *  first form says that it is not shown any more. None of these has a page to open. `stored` is a row of REPORT_COLUMNS. */
export function cardOf(request: Request, stored: Record<string, unknown> | undefined): Card {
  const head = { key: request.id, reported: stored !== undefined, label: MODES[request.mode], title: requestTitle(request) };
  const on = (what: string, iso: string | null) => (iso ? [`${what} ${dayOf(iso)}`] : []);
  const asked = on("Asked", request.createdAt);
  if (!stored) return { ...head, href: null, state: "Not run yet", point: `Request ${request.id}`, facts: asked };
  if (stored.status !== "ok") {
    const reason = typeof stored.reason === "string" && Object.hasOwn(REFUSALS, stored.reason) ? REFUSALS[stored.reason] : "The stored report could not be shown.";
    return { ...head, href: null, state: stored.status === "refused" ? "Refused" : null, point: reason, facts: asked };
  }
  const made = on("Made", time(stored.created_at));
  if (stored.form === null || stored.form === undefined) return { ...head, href: null, state: null, point: FIRST_FORM, facts: made };
  const id = parseIssueId(String(stored.id));
  const body = parseReportBody(stored);
  if (!body || id === null) return { ...head, href: null, state: null, point: "The stored report could not be shown.", facts: made };
  return { ...head, href: `${RESEARCH_PATH}/${id}`, state: null, point: body.inShort.at(0)?.text ?? null, facts: made };
}

const REQUEST_COLUMNS = "id, created_at, mode, country, topic, own_topic";
/** The parts of a stored body that a page may show. Everything else of it stays in the database. */
const PAGE_PARTS = ["form", "in_short", "glance", "sections", "evidence", "sources", "not_covered"];
export const REPORT_COLUMNS = ["id", "request_id", "created_at", "status", "reason", ...PAGE_PARTS.map((part) => `${part}:body->${part}`)].join(", ");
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
    const body = row ? parseReportBody(row) : null;
    if (!row || !body || typeof row.request_id !== "string") return null;
    const asked = (await table(supabase, "research_requests").select(REQUEST_COLUMNS).eq("id", row.request_id).limit(1)) as Answer;
    const request = asked.error ? null : parseRequest(rowsOf(asked).at(0));
    return request ? { id, createdAt: time(row.created_at), request, body } : null;
  } catch {
    return null;
  }
}
