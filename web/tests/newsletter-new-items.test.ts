// PLAN-0007 T3 (SPEC-0022 REQ-2203, REQ-2205; AC-2204, AC-2211): the new items of a period, counted on the site by the
// job's own rule — the same fixture and the same expected links as tests/test_newsletter_skip.py.
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { itemsOf, SUMMARISED_SOURCES, type Earlier, type StoredItem } from "@/lib/newsletter-new-items";

const root = path.resolve(import.meta.dirname, "../..");
type Fixture = {
  issues: { id: number; kind: string; status: string; start: string; end: string; asked_at: string }[];
  summarised: { issue: number; link: string }[];
  items: { source_id: string; title: string; link: string; published_at: string; stored_at: string }[];
  periods: { start: string; end: string; items: number; left_out: number; new: string[] }[];
};
const fixture = JSON.parse(readFileSync(path.join(root, "tests/fixtures/newsletter_new_items.json"), "utf-8")) as Fixture;
// what the site's reads give: the good issues of the kind, and which items one of those summarised
const good = fixture.issues.filter((i) => i.kind === "regulatory" && i.status === "ok");
const issues: Earlier[] = good.map((i) => ({ start: i.start, end: i.end, askedAt: i.asked_at }));
const used = new Set(fixture.summarised.filter((s) => good.some((i) => i.id === s.issue)).map((s) => s.link));
const items: StoredItem[] = fixture.items.map((i) => ({ sourceId: i.source_id, title: i.title, link: i.link, publishedAt: i.published_at, storedAt: i.stored_at, summarised: used.has(i.link) }));

describe("the new items of a period", () => {
  it.each(fixture.periods)("from $start to $end: the job's own list", (p) => {
    const found = itemsOf(items, issues, p, true);
    expect(found.total).toBe(p.items);
    expect(found.items.map((i) => i.link).sort()).toEqual(p.new);
    expect(found.leftOut).toBe(p.left_out);
  });

  it.each(fixture.periods)("from $start to $end with the tick off: every item, nothing left out", (p) => {
    const found = itemsOf(items, issues, p, false);
    expect([found.items.length, found.leftOut, found.total]).toEqual([p.items, 0, p.items]);
  });

  it("an item stored at the very moment an issue was asked for is new", () => {
    const at = (storedAt: string, n: number): StoredItem => ({ sourceId: "eba", title: `Title ${n}`, link: `https://x.test/${n}`, publishedAt: "2027-01-05T08:00:00+00:00", storedAt, summarised: false });
    const found = itemsOf([at("2027-01-10T09:59:59.999+00:00", 1), at("2027-01-10T10:00:00+00:00", 2)], issues, { start: "2027-01-01", end: "2027-01-14" }, true);
    expect(found.items.map((i) => i.link)).toEqual(["https://x.test/2"]);
  });

  it.each([["2026-12-12", 1], ["2026-12-11", 0]] as const)("a copy's original from %s, for a period from 11 January: %i left out", (day, leftOut) => {
    const first: StoredItem = { sourceId: "eba", title: "One title", link: "https://x.test/1", publishedAt: `${day}T08:00:00+00:00`, storedAt: `${day}T08:00:00+00:00`, summarised: true };
    const again: StoredItem = { ...first, link: "https://x.test/2", publishedAt: "2027-01-12T08:00:00+00:00", storedAt: "2027-01-12T08:00:00+00:00", summarised: false };
    expect(itemsOf([first, again], issues, { start: "2027-01-11", end: "2027-01-14" }, true).leftOut).toBe(leftOut);
  });
});

it("the same sources as the job: the ones its table marks as allowed, and no other", () => {
  const table = readFileSync(path.join(root, "ingest/newsletter_terms.py"), "utf-8");
  const rows = [...table.matchAll(/^ {4}"([a-z]+)": Terms\((True|False),/gm)];
  expect(rows.length).toBeGreaterThan(10); // the pattern still finds the table
  expect([...SUMMARISED_SOURCES].sort()).toEqual(rows.filter((r) => r[2] === "True").map((r) => r[1]).sort());
});
