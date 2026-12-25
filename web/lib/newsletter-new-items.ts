// "Skip what I already have" on the site (SPEC-0022 REQ-2203, REQ-2205): which stored Radar items of a period are new,
// by the same rule as the job (ingest/newsletter.py `leave_out`). One fixture holds the two together:
// tests/fixtures/newsletter_new_items.json, read by tests/newsletter-new-items.test.ts and tests/test_newsletter_skip.py.
// Pure: items and issues in, counts and sentences out. A day is a UTC day, "YYYY-MM-DD".

export type StoredItem = {
  sourceId: string;
  title: string;
  link: string;
  publishedAt: string;
  /** when the Radar first took the item in (`feed_items.as_of`) */
  storedAt: string;
  /** a good issue of the kind wrote about this very item (`issue_sources.used`) */
  summarised: boolean;
};
/** A good issue of the kind: its first and last day, and the moment it was asked for. */
export type Earlier = { start: string; end: string; askedAt: string };
export type Period = { start: string; end: string };

/** The institutions whose texts may be given to the writer: the "True" rows of ingest/newsletter_terms.py. A source
 *  missing here may not, as in the job; a test compares the two lists. */
export const SUMMARISED_SOURCES: ReadonlySet<string> = new Set(["bis", "fsb", "ecb", "eba", "fed", "esrb"]);

/** How far before the period the original of a copy may lie. */
export const COPY_DAYS = 30;

export const addDays = (day: string, n: number): string => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
export const utcDay = (at: string | Date): string => new Date(at).toISOString().slice(0, 10);

/** A title without letter case and punctuation (ingest/newsletter_topics.py `title_key`). */
const titleKey = (title: string): string => title.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim() || title.trim();
const storyKey = (item: StoredItem) => `${item.sourceId}\n${titleKey(item.title)}`;

/** Asks whether an item is new for a period that starts on a given day. */
export function newFor(items: readonly StoredItem[], issues: readonly Earlier[]): (item: StoredItem, start: string) => boolean {
  const summarised = new Map<string, string[]>(); // an institution's title → the days it was summarised from
  for (const item of items) {
    if (item.summarised) summarised.set(storyKey(item), [...(summarised.get(storyKey(item)) ?? []), utcDay(item.publishedAt)]);
  }
  return (item, start) => {
    const day = utcDay(item.publishedAt);
    // considered: the issue's period holds its day, and it was stored before the issue was asked for
    if (issues.some((i) => i.start <= day && day <= i.end && Date.parse(item.storedAt) < Date.parse(i.askedAt))) return false;
    const floor = addDays(start, -COPY_DAYS);
    return !(summarised.get(storyKey(item)) ?? []).some((original) => floor <= original && original < day);
  };
}

export type Found = {
  /** with the skip: the new items, a title one institution stored twice once; without it: every item of the period */
  items: StoredItem[];
  /** already had by an earlier issue, copies included */
  leftOut: number;
  /** every stored item of the period */
  total: number;
};

export function itemsOf(all: readonly StoredItem[], issues: readonly Earlier[], period: Period, skip: boolean): Found {
  const inside = all.filter((i) => period.start <= utcDay(i.publishedAt) && utcDay(i.publishedAt) <= period.end);
  if (!skip) return { items: inside, leftOut: 0, total: inside.length };
  const isNew = newFor(all, issues);
  const fresh = inside.filter((i) => isNew(i, period.start));
  const first = new Map<string, StoredItem>();
  const byTime = (a: StoredItem, b: StoredItem) => Date.parse(a.publishedAt) - Date.parse(b.publishedAt) || (a.link < b.link ? -1 : 1);
  for (const item of [...fresh].sort(byTime)) if (!first.has(storyKey(item))) first.set(storyKey(item), item);
  return { items: [...first.values()], leftOut: inside.length - fresh.length, total: inside.length };
}

/** What the form says of a choice. `refusal`: nothing can be written from it, so no run is started. */
export type Said = { count: string; short: string | null; refusal: string | null };

const NO_RUN = "No issue was started, and no run was used.";
/** This many items or fewer make a short issue. */
export const LITTLE = 4;

export function say(found: Found, skip: boolean): Said {
  const can = found.items.filter((i) => SUMMARISED_SOURCES.has(i.sourceId)).length;
  const only = found.items.length - can;
  const items = (n: number) => `${n} ${skip ? "new " : ""}${n === 1 ? "item" : "items"}`;
  const count = [
    skip ? items(can) : `${items(can)} in this period`,
    ...(found.leftOut ? [`${found.leftOut} left out (an earlier issue already had ${found.leftOut === 1 ? "it" : "them"})`] : []),
    ...(only === 1 ? ["1 more is title and link only (its source's terms do not allow a summary)"] : []),
    ...(only > 1 ? [`${only} more are title and link only (their source's terms do not allow a summary)`] : []),
  ].join(" · ");
  if (can) return { count, short: can <= LITTLE ? `Only ${items(can)} in this period. The issue will be short.` : null, refusal: null };
  let refusal = "No Radar items in this period.";
  if (only) {
    const terms = only === 1 ? "is from a source whose terms do not allow it" : "are from sources whose terms do not allow it";
    refusal = skip ? `Nothing new that can be summarised: the ${items(only)} ${terms}.` : `Nothing that can be summarised: the ${items(only)} of this period ${terms}.`;
  } else if (found.total) refusal = "Nothing new: an earlier issue already had every Radar item of this period.";
  return { count, short: null, refusal: `${refusal} ${NO_RUN}` };
}
