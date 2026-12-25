// How a stored issue is shown (PLAN-0006 T20; the owner's nine points, 2026-12-23): the pure parts of the look — the
// head's two lines, the quiet line under them, the minutes to read, one pill per topic, which logo stands for an
// institution, and what every link to a source carries. Nothing here reads or changes what is stored: it takes the
// values lib/issues.ts already checked.
import { sourceInitials, sourceLogoPath } from "./logos";
import { INSTITUTIONS } from "./radar-institutions";
import { LITTLE } from "./newsletter-new-items";
import type { IssueBody, IssueItem, IssueRow } from "./issues";

/** Every link to a source opens in a new tab and tells the other site nothing of this one (point 8). */
export const SOURCE_LINK = { target: "_blank", rel: "noopener noreferrer" } as const;

/** The reading speed the minutes are counted with: a usual figure for careful reading of plain prose. */
export const WORDS_A_MINUTE = 200;

const SPLIT = " — ";

/** The head's two lines: the stored title is "International Regulatory Review — December 2026", so the name is the
 *  title and what follows the dash — the period as the job named it — the subtitle. A title without the dash stays
 *  whole, with the period's two dates under it when they are stored. */
export function issueHead(title: string, period: string | null): { title: string; subtitle: string | null } {
  const at = title.indexOf(SPLIT);
  if (at <= 0) return { title, subtitle: period };
  const rest = title.slice(at + SPLIT.length).trim();
  return { title: title.slice(0, at).trim(), subtitle: rest || period };
}

/** The stories of an issue: what was read and summarised — the topics' items and "Also worth knowing". */
export function storiesOf(body: IssueBody): IssueItem[] {
  return [...body.topics.flatMap((t) => t.items), ...body.also];
}

const words = (text: string | null): number => (text ? text.trim().split(/\s+/).filter(Boolean).length : 0);

/** Whole minutes to read the issue: the words of "In short" and of every story's headline, summary and "Why it
 *  matters", at WORDS_A_MINUTE, rounded up; never less than one. What could not be read is not counted. */
export function minutesToRead(body: IssueBody): number {
  const total =
    body.inShort.reduce((n, line) => n + words(line), 0) +
    storiesOf(body).reduce((n, item) => n + words(item.title) + words(item.summary) + words(item.why), 0);
  return Math.max(1, Math.ceil(total / WORDS_A_MINUTE));
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** How the issue was started — the kind's own word for a scheduled one, or "Generated"; null when it is not stored. */
export function issueStarted(issue: Pick<IssueRow, "origin">, scheduled: string): string | null {
  return issue.origin === "scheduled" ? scheduled : issue.origin === "generated" ? "Generated" : null;
}

/** The number of stories and the minutes to read: "5 stories", "3 min read". */
export function issueSize(body: IssueBody): string[] {
  return [plural(storiesOf(body).length, "story", "stories"), `${minutesToRead(body)} min read`];
}

/** The quiet line after "Draft" on the issue page: how the issue was started, the stories, the minutes to read. */
export function issueFacts(issue: IssueRow, scheduled: string): string[] {
  return [issueStarted(issue, scheduled), ...issueSize(issue.body)].filter((f): f is string => f !== null);
}

/** What a generated issue says of its choice of items (SPEC-0022 REQ-2207): what "Skip what I already have" left out,
 *  and that few items were there to choose from. A scheduled issue, and one stored without the counts, says neither. */
export function choiceLines(issue: IssueRow): string[] {
  const from = issue.body.chosenFrom;
  if (!from || issue.origin !== "generated") return [];
  const { skip, canBeSummarised: n, leftOut } = from;
  return [
    skip && leftOut > 0 ? `Left out, because an earlier issue already had ${leftOut === 1 ? "it" : "them"}: ${plural(leftOut, "item", "items")}.` : null,
    n >= 1 && n <= LITTLE ? `Short issue: only ${skip ? plural(n, "new item", "new items") : plural(n, "item", "items")} in this period.` : null,
  ].filter((line) => line !== null);
}

/** Where a topic's part stands on the page: the address its pill jumps to. */
export const topicAnchor = (topic: number) => `topic-${topic}`;

/** One pill per topic shown, in the page's order, with the number of its stories (point 4). */
export function topicPills(body: IssueBody): { topic: number; name: string; count: number; anchor: string }[] {
  return body.topics.map((t) => ({ topic: t.topic, name: t.name, count: t.items.length, anchor: topicAnchor(t.topic) }));
}

/** The number in the disclosure's title (point 6). The writer stores only a few of what could not be read or may not
 *  be summarised, while the counts hold them all: when the counts say more than the list shows, "5 of 22 shown";
 *  otherwise the plain number of what is listed. */
export function unreadCount(body: IssueBody): string {
  const listed = body.unread.length;
  const all = body.counts ? body.counts.notRead + body.counts.withheld : listed;
  return all > listed ? `${listed} of ${all} shown` : String(listed);
}

const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/** The logo of a story's institution (point 9; docs/domain/logos.md). `name` is what the tile component is given: the
 *  institution's short name when it is one the Radar knows, so that the site's saved file is found. `file`: the saved
 *  file in web/public/logos, when there is one. `domain`: the institution's own web domain — only for an institution
 *  of the Radar's list, never guessed from a stored name — whose logo the existing image route asks for when no file
 *  is saved. Neither: the tile shows `initials`. No institution stored: no tile at all. */
export function issueLogo(institution: string | null): { name: string; file: string | null; domain: string | null; initials: string } | null {
  const stored = institution?.trim();
  if (!stored) return null;
  const known = INSTITUTIONS.find((i) => plain(i.name) === plain(stored) || plain(i.short) === plain(stored));
  const name = known && sourceLogoPath(stored) === null ? known.short : stored;
  return { name, file: sourceLogoPath(name), domain: known?.domain ?? null, initials: sourceInitials(name) };
}
