// PLAN-0007 T3 (SPEC-0022 REQ-2201, REQ-2202; AC-2202, AC-2203, AC-2213): the three period choices, worked out and checked
// on the server.
import { describe, expect, it } from "vitest";
import { olderLine, pastMonths, periodWords, resolveChoice, sinceMyLastIssue } from "@/lib/newsletter-period";
import { itemsOf, type Earlier, type StoredItem } from "@/lib/newsletter-new-items";

const TODAY = "2027-01-14";
const day = (first: string, n: number) => new Date(Date.parse(`${first}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const item = (date: string, more: Partial<StoredItem> = {}): StoredItem => ({ sourceId: "eba", title: `Title of ${date}`, link: `https://x.test/${date}`, publishedAt: `${date}T08:00:00+00:00`, storedAt: `${date}T08:00:00+00:00`, summarised: false, ...more });
const extra = (publishedAt: string, storedAt = publishedAt) => item(publishedAt.slice(0, 10), { title: `Extra ${publishedAt}`, link: `https://x.test/extra/${publishedAt}`, publishedAt, storedAt });
const issue = (start: string, end: string, askedAt: string): Earlier => ({ start, end, askedAt });

/** One item on every day from 1 December to 14 January. */
const DAILY = Array.from({ length: 45 }, (_, n) => item(day("2026-12-01", n)));
const december = issue("2026-12-01", "2026-12-31", "2027-01-03T04:30:00+00:00");
const NOVEMBER = [20, 21, 22, 23, 24].map((d) => extra(`2026-11-${d}T08:00:00+00:00`));
const OCTOBER = Array.from({ length: 12 }, (_, n) => extra(`2026-10-0${3 + (n % 7)}T${10 + n}:00:00+00:00`));
const first10 = issue("2027-01-01", "2027-01-10", "2027-01-10T23:00:00+00:00");
const B = [december, issue("2027-01-01", "2027-01-03", "2027-01-03T10:00:00+00:00"), issue("2027-01-04", "2027-01-14", "2027-01-14T09:00:00+00:00")];
const allHad = [december, issue("2027-01-01", "2027-01-14", "2027-01-14T09:00:00+00:00")];

describe("since my last issue", () => {
  const states: [string, StoredItem[], Earlier[], string][] = [
    ["(i) the December issue alone", DAILY, [december], "2027-01-01"],
    ["(ii) 1 and 2 January taken in by none", DAILY, [december, issue("2027-01-03", "2027-01-05", "2027-01-05T23:00:00+00:00")], "2027-01-01"],
    ["(iii) a From - to issue in the middle", DAILY, [december, issue("2027-01-10", "2027-01-12", "2027-01-12T23:00:00+00:00")], "2027-01-01"],
    ["(A) an item of 5 January stored on the 12th", [...DAILY, extra("2027-01-05T08:00:00+00:00", "2027-01-12T08:00:00+00:00")], [december, first10, issue("2027-01-11", "2027-01-14", "2027-01-14T09:00:00+00:00")], "2027-01-05"],
    ["(B) an item of the afternoon of an issue's last day", [...DAILY, extra("2027-01-03T16:00:00+00:00")], B, "2027-01-03"],
    ["(C) nothing new, 12 older items", [...DAILY, ...OCTOBER], [...B, issue("2026-09-01", "2026-09-30", "2026-10-01T04:30:00+00:00")], TODAY],
    ["(D) nothing new and nothing older", DAILY, allHad, TODAY],
    ["(E) no good issue at all", DAILY, [], "2026-12-16"],
    ["(F) items before the earliest issue's first day", [...DAILY, ...NOVEMBER], [december], "2027-01-01"],
    ["(G) nothing new but items before the earliest issue", [...DAILY, ...NOVEMBER], allHad, TODAY],
  ];
  // (iv), a refused issue, is not here: the reads give good issues only (newsletter-generate.test.ts asks for them so)
  it.each(states)("%s", (name, items, issues, start) => {
    const found = sinceMyLastIssue(items, issues, TODAY);
    expect([found.start, found.end]).toEqual([start, TODAY]);
    expect(found.start >= "2026-10-15", "never before today minus 91").toBe(true);
    if (issues.length) expect(found.start >= issues.map((i) => i.start).sort()[0], "never before the earliest issue's first day").toBe(true);
    expect(found.noEarlierIssue).toBe(issues.length === 0);
    expect(found.older).toEqual(name.startsWith("(C)") ? { count: 12, from: "2026-10-03" } : null);
    const nothing = /^\((C|D|G)\)/.test(name);
    expect(itemsOf(items, issues, found, true).items.length === 0).toBe(nothing);
    expect(sinceMyLastIssue(items, issues, TODAY), "asked again, the same answer").toEqual(found);
  });

  it("names the older items in one line", () => {
    expect(olderLine({ count: 12, from: "2026-10-03" })).toBe("12 older items, from October 3, 2026 on, are in no issue and are not in this one. Use 'From - to' for them.");
    expect(olderLine({ count: 1, from: "2026-10-03" })).toBe("1 older item, from October 3, 2026, is in no issue and is not in this one. Use 'From - to' for it.");
  });

  it("a copy of a summarised title does not pull the start back", () => {
    const original = item("2026-12-30", { title: "One title", summarised: true });
    const copy = item("2027-01-02", { title: "one TITLE!", link: "https://x.test/copy" });
    expect(sinceMyLastIssue([original, copy, item("2027-01-08")], [december], TODAY).start).toBe("2027-01-08");
  });
});

describe("the choice as the browser sends it", () => {
  const months = [{ month: "2026-12", label: "December 2026", partial: false }, { month: "2026-11", label: "November 2026", partial: true }];
  const ask = (body: unknown) => resolveChoice(body, { items: DAILY, issues: [december], today: TODAY, months });

  it.each([
    [{ choice: "range", from: "2026-12-01", to: "2026-12-20" }, "2026-12-01", "2026-12-20"],
    [{ choice: "range", from: "2027-01-14", to: "2027-01-14" }, "2027-01-14", "2027-01-14"],
    [{ choice: "range", from: "2026-10-15", to: "2027-01-14" }, "2026-10-15", "2027-01-14"], // exactly 92 days
    [{ choice: "month", month: "2026-12" }, "2026-12-01", "2026-12-31"],
    [{ choice: "month", month: "2026-11" }, "2026-11-01", "2026-11-30"], // partial is shown, and no reason to refuse
    [{ choice: "since" }, "2027-01-01", "2027-01-14"],
    [{ choice: "since", from: "2020-01-01", start: "2020-01-01", to: "2020-01-02" }, "2027-01-01", "2027-01-14"], // a start sent along is ignored
  ])("from - to, a past month, since: %j is accepted", (body, start, end) => {
    expect(ask(body)).toMatchObject({ start, end });
  });

  it.each([
    [{ choice: "range", from: "2026-10-14", to: "2027-01-14" }, "A period can hold at most 92 days."],
    [{ choice: "range", from: "2027-01-01", to: "2027-01-15" }, "The second date cannot be later than today."],
    [{ choice: "range", from: "2027-01-10", to: "2027-01-09" }, "The first date cannot be later than the second."],
    [{ choice: "range", from: "2026-13-45", to: "2027-01-09" }, "The first date is not a date."],
    [{ choice: "range", from: "2027-01-01", to: "2026-02-30" }, "The second date is not a date."],
    [{ choice: "range", from: "2027-01-01; drop table x", to: "2027-01-09" }, "The first date is not a date."],
    [{ choice: "range", from: "2027-01-01\n", to: "2027-01-09" }, "The first date is not a date."],
    [{ choice: "range", from: ["2027-01-01"], to: "2027-01-09" }, "The first date is not a date."],
    [{ choice: "range" }, "The first date is not a date."],
    [{ choice: "month", month: "2026-10" }, "This month is not on the list."],
    [{ choice: "month", month: "2027-01" }, "This month is not on the list."],
    [{ choice: "month", month: "2026-12-01" }, "This month is not on the list."],
    [{ choice: "last30" }, "Choose a period."], [{}, "Choose a period."], [null, "Choose a period."], ["since", "Choose a period."],
  ])("%j is refused in plain words", (body, error) => {
    expect(ask(body)).toEqual({ error });
  });
});

describe("the list of past months", () => {
  it("newest first, the ended ones that hold items, 'partial' while an institution's oldest item is later than the first day", () => {
    const dates = [["bis", "2026-10-20"], ["bis", "2026-12-05"], ["fsb", "2026-12-01"], ["fsb", "2027-01-02"], ["bis", "2027-01-03"]].map(([sourceId, d]) => ({ sourceId, publishedAt: `${d}T00:00:00+00:00` }));
    expect(pastMonths(dates, TODAY, ["bis", "fsb", "ecb"])).toEqual([
      { month: "2026-12", label: "December 2026", partial: false }, // each oldest item is on or before the 1st
      { month: "2026-10", label: "October 2026", partial: true },
    ]);
  });
  it("an institution that is no longer on the Radar does not make a month partial", () => {
    const dates = [{ sourceId: "bis", publishedAt: "2026-11-01T00:00:00+00:00" }, { sourceId: "old", publishedAt: "2026-11-20T00:00:00+00:00" }];
    expect(pastMonths(dates, TODAY, ["bis"])[0].partial).toBe(false);
  });
  it("a month is over once its last day is over", () => {
    const dates = [{ sourceId: "bis", publishedAt: "2026-12-01T00:00:00+00:00" }];
    expect(pastMonths(dates, "2026-12-31", ["bis"])).toEqual([]);
    expect(pastMonths(dates, "2027-01-01", ["bis"]).map((m) => m.month)).toEqual(["2026-12"]);
  });
});

it("the period in words", () => {
  expect(periodWords("2027-01-03", "2027-01-14")).toBe("From January 3 to January 14, 2027");
  expect(periodWords("2026-12-16", "2027-01-14")).toBe("From December 16, 2026 to January 14, 2027");
  expect(periodWords("2027-01-14", "2027-01-14")).toBe("January 14, 2027 only");
});
