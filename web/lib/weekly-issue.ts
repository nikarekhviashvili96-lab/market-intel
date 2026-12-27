// A stored Weekly letter as its page shows it (SPEC-0020 REQ-2002; PLAN-0011 T6). The body is what
// ingest/weekly_render.py stored: the writer's sentences and the lines code added. It is not trusted, exactly as
// lib/issues.ts does not trust the regulatory one: every field is checked, a broken one is left out, nothing throws, and
// a stored link becomes an address only when safeLink lets it through.
import { WORDS_A_MINUTE } from "./issue-look";
import { isRecord, list, parseIssueRow, present, safeLink, text, type IssueRow } from "./issues";

/** Part one's second heading (REQ-2002). What stands under it is the page's own line, never the stored letter's
 *  (REQ-2004; lib/weekly-portfolio.ts). */
export const PORTFOLIO_HEADING = "Your portfolio against its benchmark";
/** That line as the page shows it: the sentence of a saved week ("figures"), or one of the two fixed lines ("none"). */
export type PortfolioSection = { kind: "figures" | "none"; text: string };

export type SourceLine = { text: string; href: string | null };
export type WeeklyItem = { opening: string; text: string; practical: string | null; source: SourceLine | null; addedByYou: boolean };
export type WeeklyUnread = { title: string; publisher: string | null; date: string | null; href: string | null; words: string | null };
export type WeeklyBody = {
  /** The week in words, by code: "December 12 – 18, 2026". */
  week: string | null;
  market: { text: string; source: SourceLine | null }[];
  ai: WeeklyItem[];
  notInThisIssue: string[];
  unread: WeeklyUnread[];
};
export type WeeklyRow = Omit<IssueRow, "body"> & { body: WeeklyBody };

function readSource(raw: unknown): SourceLine | null {
  if (!isRecord(raw)) return null;
  const line = text(raw.text);
  return line ? { text: line, href: safeLink(raw.link) } : null;
}

function readParagraph(raw: unknown): WeeklyBody["market"][number] | null {
  if (!isRecord(raw)) return null;
  const words = text(raw.text);
  return words ? { text: words, source: readSource(raw.source) } : null;
}

function readItem(raw: unknown): WeeklyItem | null {
  if (!isRecord(raw)) return null;
  const [opening, rest] = [text(raw.opening), text(raw.text)];
  if (!opening || !rest) return null;
  return { opening, text: rest, practical: text(raw.what_is_practical), source: readSource(raw.source), addedByYou: raw.added_by_you === true };
}

function readUnread(raw: unknown): WeeklyUnread | null {
  if (!isRecord(raw)) return null;
  const title = text(raw.title);
  return title ? { title, publisher: text(raw.publisher), date: text(raw.date), href: safeLink(raw.link), words: text(raw.words) } : null;
}

export function parseWeeklyBody(raw: unknown): WeeklyBody {
  const body = isRecord(raw) ? raw : {};
  return {
    week: text(body.week),
    market: list(body.market).map(readParagraph).filter(present),
    ai: list(body.ai).map(readItem).filter(present),
    notInThisIssue: list(body.not_in_this_issue).map(text).filter(present),
    unread: list(body.could_not_be_read).map(readUnread).filter(present),
  };
}

/** One stored row, or null when it is not a row with an id and a title. */
export function parseWeeklyRow(raw: unknown): WeeklyRow | null {
  const row = parseIssueRow(raw);
  return row && isRecord(raw) ? { ...row, body: parseWeeklyBody(raw.body) } : null;
}

/** Whole minutes to read the letter's own sentences, at the reading speed of every issue; never less than one. */
export function weeklyMinutes(body: WeeklyBody): number {
  const texts = [...body.market.map((p) => p.text), ...body.ai.flatMap((i) => [i.opening, i.text, i.practical ?? ""])];
  return Math.max(1, Math.ceil(texts.join(" ").split(/\s+/).filter(Boolean).length / WORDS_A_MINUTE));
}

/** What the letter's card in the list says: its first sentences, the number of AI items, the minutes to read. */
export function weeklyCard({ body }: WeeklyRow): { point: string | null; facts: string[] } {
  const n = body.ai.length;
  return {
    point: body.market.at(0)?.text ?? body.ai.at(0)?.opening ?? null,
    facts: [...(n ? [`${n} AI ${n === 1 ? "item" : "items"}`] : []), `${weeklyMinutes(body)} min read`],
  };
}
