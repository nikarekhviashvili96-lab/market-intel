// Stored issues (SPEC-0019 REQ-1901, REQ-1911; ADR-0108): one storage for every kind — `markets.issues`, written by
// the job, read by the owner alone through row-level security. This module is what the pages of a kind share: where
// the kind lives, how one stored row is read, and how its `body` (JSON the job wrote from a model's answer and from
// other sites' titles and links) is turned into values the page can show.
//
// The body is not trusted. Every field is checked for its type here; a field that is missing or of another type is
// left out and the rest is kept, so a broken body never stops the page. Nothing here makes HTML: the components show
// each string as a text node. A stored link becomes an address only when it is a whole `https:` URL (safeLink).
//
// Not in the cross-request cache (lib/cached.ts), on purpose: an issue written a moment ago is on the page at the
// next request, and the revalidate route's fixed list of tags stays as it is.
import type { SupabaseClient } from "@supabase/supabase-js";

export type IssueKind = "regulatory" | "weekly";

/** Where a kind is listed and how its page names things (`title`: the list page's). The Weekly `empty` line is the
 *  first sentence of the owner's words of 2026-12-27 (the line stood as "No weekly letter yet", SPEC-0020 REQ-2001);
 *  their second sentence, about when Generate opens, went when Generate came to the page (PLAN-0011 T11). The line
 *  holds until the first letter is stored; if the date stops being true, the spec's plain words are the fallback. */
export const ISSUE_PLACES = {
  regulatory: { path: "/regulatory/newsletter", title: "International Regulatory Review", empty: "No newsletter yet", scheduled: "Monthly" },
  weekly: { path: "/markets/weekly", title: "Weekly letter", scheduled: "Weekly", empty: "The first letter comes on Saturday 9 January 2027." },
} as const satisfies Record<IssueKind, { path: string; title: string; empty: string; scheduled: string }>;
export type MountedKind = keyof typeof ISSUE_PLACES;

/** The only mark the job puts next to an item's date (REQ-1911, AC-1913); any other stored text is not shown. */
export const PRESS_RELEASE_MARK = "From the press release";

export type IssueItem = {
  institution: string | null;
  /** a calendar date, "YYYY-MM-DD" */
  date: string | null;
  title: string;
  /** an `https:` address, or null — then the title is shown without a link */
  href: string | null;
  mark: typeof PRESS_RELEASE_MARK | null;
  star: boolean;
  summary: string | null;
  why: string | null;
};
export type UnreadItem = { institution: string | null; date: string | null; title: string; href: string | null; words: string | null };
export type IssueTopic = { topic: number; name: string; items: IssueItem[] };
export type IssueBody = {
  focus: string[];
  inShort: string[];
  topics: IssueTopic[];
  also: IssueItem[];
  unread: UnreadItem[];
  counts: { read: number; notRead: number; withheld: number } | null;
  /** A generated issue only (SPEC-0022 REQ-2207): was "Skip what I already have" on, how many items it was chosen from. */
  chosenFrom: { skip: boolean; canBeSummarised: number; leftOut: number } | null;
};
export type IssueRow = {
  id: number;
  title: string;
  periodStart: string | null;
  periodEnd: string | null;
  origin: "scheduled" | "generated" | null;
  createdAt: string | null;
  body: IssueBody;
};

// Limits on what one page shows, far above what the job writes (12 to 15 items, texts of a few sentences): a body
// that is not the job's cannot make the page huge.
const MAX_TEXT = 4000;
const MAX_LIST = 60;
const MAX_URL = 2048;

/** `markets.issues.id` is a bigint identity: the address part must be a plain positive whole number, digits only —
 *  no sign, no space, no exponent, no leading zero — and small enough to be exact. Anything else is no issue. */
export function parseIssueId(raw: unknown): number | null {
  if (typeof raw !== "string" || !/^[1-9][0-9]{0,14}$/.test(raw)) return null;
  const id = Number(raw);
  return Number.isSafeInteger(id) ? id : null;
}

/** A stored link as an address a browser may follow: a whole `https:` URL with a host and no user name or password
 *  in it. Everything else — `javascript:`, `data:`, `http:`, a relative path, text that is no URL — is null. */
export function safeLink(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const text = raw.trim();
  // a control character or a space inside an address is never the job's: URL() would drop some of them silently
  if (!text || text.length > MAX_URL) return null;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code <= 0x20 || code === 0x7f) return null;
  }
  if (!/^https:\/\//i.test(text)) return null;
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || !url.hostname || url.username || url.password) return null;
  return url.href;
}

export const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
export const list = (v: unknown): unknown[] => (Array.isArray(v) ? v.slice(0, MAX_LIST) : []);

/** A string field as text to show: trimmed, cut at the limit; null when it is not a string or is empty. */
export function text(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const t = v.trim();
  return t ? t.slice(0, MAX_TEXT) : null;
}

/** "YYYY-MM-DD" of a real calendar day, or null. */
export function isoDate(v: unknown): string | null {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  const [y, m, d] = v.split("-").map(Number);
  const day = new Date(Date.UTC(y, m - 1, d));
  return day.getUTCFullYear() === y && day.getUTCMonth() === m - 1 && day.getUTCDate() === d && y >= 1900 ? v : null;
}

const count = (v: unknown): number | null => (typeof v === "number" && Number.isSafeInteger(v) && v >= 0 ? v : null);

function readItem(raw: unknown): IssueItem | null {
  if (!isRecord(raw)) return null;
  const title = text(raw.title);
  if (!title) return null; // an item is its title: without one there is nothing to show
  return {
    institution: text(raw.institution),
    date: isoDate(raw.date),
    title,
    href: safeLink(raw.link),
    mark: raw.mark === PRESS_RELEASE_MARK ? PRESS_RELEASE_MARK : null,
    star: raw.star === true,
    summary: text(raw.summary),
    why: text(raw.why_it_matters),
  };
}

function readUnread(raw: unknown): UnreadItem | null {
  if (!isRecord(raw)) return null;
  const title = text(raw.title);
  if (!title) return null;
  return { institution: text(raw.institution), date: isoDate(raw.date), title, href: safeLink(raw.link), words: text(raw.words) };
}

export const present = <T,>(v: T | null): v is T => v !== null;

/** The stored `body` as the page shows it. Never throws: whatever is valid is kept, the rest is left out. The topics
 *  come in their fixed order (1 to 4), each number once, a topic with no valid item left out (REQ-1911). */
export function parseIssueBody(raw: unknown): IssueBody {
  const body = isRecord(raw) ? raw : {};
  const topics = new Map<number, IssueTopic>();
  for (const t of list(body.topics)) {
    if (!isRecord(t)) continue;
    const n = t.topic;
    if (typeof n !== "number" || !Number.isInteger(n) || n < 1 || n > 4 || topics.has(n)) continue;
    const items = list(t.items).map(readItem).filter(present);
    if (items.length) topics.set(n, { topic: n, name: text(t.name) ?? `Topic ${n}`, items });
  }
  const counts = isRecord(body.counts) ? body.counts : null;
  const read = counts ? count(counts.read) : null;
  const notRead = counts ? count(counts.not_read) : null;
  const from = isRecord(body.chosen_from) ? body.chosen_from : {};
  const [canBeSummarised, leftOut] = [count(from.can_be_summarised), count(from.left_out)];
  return {
    focus: list(body.focus).map(text).filter(present),
    inShort: list(body.in_short).map((s) => (isRecord(s) ? text(s.text) : null)).filter(present),
    topics: [...topics.values()].sort((a, b) => a.topic - b.topic),
    also: list(body.also_worth_knowing).map(readItem).filter(present),
    unread: list(body.could_not_be_read).map(readUnread).filter(present),
    counts: read !== null && notRead !== null ? { read, notRead, withheld: (counts ? count(counts.withheld) : null) ?? 0 } : null,
    chosenFrom: typeof from.skip === "boolean" && canBeSummarised !== null && leftOut !== null ? { skip: from.skip, canBeSummarised, leftOut } : null,
  };
}

/** One stored row as the page shows it, or null when it is not a row with an id and a title. */
export function parseIssueRow(raw: unknown): IssueRow | null {
  if (!isRecord(raw)) return null;
  const id = typeof raw.id === "number" ? (Number.isSafeInteger(raw.id) && raw.id > 0 ? raw.id : null) : parseIssueId(raw.id);
  const title = text(raw.title);
  if (id === null || !title) return null;
  const createdAt = typeof raw.created_at === "string" && Number.isFinite(Date.parse(raw.created_at)) ? raw.created_at : null;
  return {
    id,
    title,
    periodStart: isoDate(raw.period_start),
    periodEnd: isoDate(raw.period_end),
    origin: raw.origin === "scheduled" || raw.origin === "generated" ? raw.origin : null,
    createdAt,
    body: parseIssueBody(raw.body),
  };
}

const LIST_COLUMNS = "id, title, period_start, period_end, origin, created_at, body";
/** The newest good issues of one kind a list shows. */
export const LIST_LIMIT = 200;

type Answer = { data: unknown; error: { message: string } | null };

type Head = Pick<IssueRow, "id" | "createdAt">;
const newestFirst = (a: Head, b: Head) =>
  (b.createdAt ? Date.parse(b.createdAt) : 0) - (a.createdAt ? Date.parse(a.createdAt) : 0) || b.id - a.id;

export const loadIssues = (supabase: SupabaseClient, kind: IssueKind, limit = LIST_LIMIT) => readIssues(supabase, kind, parseIssueRow, limit);
export const loadIssue = (supabase: SupabaseClient, kind: IssueKind, id: number) => readIssue(supabase, kind, id, parseIssueRow);

/** Every good issue of a kind, or only the newest `limit`, newest first by the time written (REQ-1901); `parse` reads
 *  one stored row of the kind. Read with the caller's own session: row-level security answers the owner alone. A
 *  failed read throws — the site's own error page, no detail. */
export async function readIssues<T extends Head>(supabase: SupabaseClient, kind: IssueKind, parse: (raw: unknown) => T | null, limit = LIST_LIMIT): Promise<T[]> {
  const answer = (await supabase
    .schema("markets")
    .from("issues")
    .select(LIST_COLUMNS)
    .eq("kind", kind)
    .eq("status", "ok")
    .order("created_at", { ascending: false })
    .limit(limit)) as Answer;
  if (answer.error) throw new Error("issues: the list could not be read");
  return (Array.isArray(answer.data) ? answer.data : []).map(parse).filter(present).sort(newestFirst);
}

/** One good issue of a kind by its id (already checked by parseIssueId), or null: an id of another kind, of a
 *  refused run, or of no row at all is the same "not found". */
export async function readIssue<T extends Head>(supabase: SupabaseClient, kind: IssueKind, id: number, parse: (raw: unknown) => T | null): Promise<T | null> {
  const answer = (await supabase
    .schema("markets")
    .from("issues")
    .select(LIST_COLUMNS)
    .eq("id", id)
    .eq("kind", kind)
    .eq("status", "ok")
    .limit(1)) as Answer;
  if (answer.error) throw new Error("issues: the issue could not be read");
  const rows = Array.isArray(answer.data) ? answer.data : [];
  const row = rows.length ? parse(rows[0]) : null;
  return row && row.id === id ? row : null;
}

/** Calendar dates are formatted in UTC, so the machine's time zone can never move a day (as lib/format.ts). */
export const ISSUE_DATE_FORMAT = new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
const day = (iso: string) => ISSUE_DATE_FORMAT.format(new Date(`${iso}T00:00:00Z`));

/** "December 1, 2026 to December 31, 2026" (en-US), or null when either edge is missing. */
export function periodText(start: string | null, end: string | null): string | null {
  return start && end ? `${day(start)} to ${day(end)}` : null;
}

/** An item's date: "December 3, 2026". */
export const itemDate = (iso: string) => day(iso);
