// PLAN-0011 T6 (SPEC-0020 REQ-2002, AC-2007, AC-2018): how a stored Weekly letter is read and shown. The body has the
// shape ingest/weekly_render.py stores; every text here is made up.
// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import IssueList from "@/app/components/issues/IssueList";
import WeeklyIssueView from "@/app/components/issues/WeeklyIssueView";
import { OWN_DATES_SECTION } from "@/lib/weekly-own-dates";
import { parseWeeklyBody, parseWeeklyRow, weeklyCard, weeklyMinutes } from "@/lib/weekly-issue";

afterEach(cleanup);

const source = (text: string, link = "https://example.test/a") => ({ text, link });
const BODY = {
  week: "December 12 – 18, 2026",
  market: [
    { text: "Sample market paragraph.", source: null },
    { text: "Sample cause, according to Sample Press.", source: source("Source: Sample Press, December 17 — secondary source") },
  ],
  ai: [{ opening: "Sample opening.", text: "Sample text.", what_is_practical: "Sample advice.", source: source("Source: Sample Lab, December 16"), added_by_you: true }],
  not_in_this_issue: ["Sample figure: no value."],
  could_not_be_read: [{ title: "Sample unread", publisher: "Sample Lab", date: "December 15", link: "https://example.test/u", words: "Not read." }],
};
const ROW = { id: 4, title: "Weekly letter — Saturday, December 19, 2026", period_start: "2026-12-12", period_end: "2026-12-18", origin: "scheduled", created_at: "2026-12-19T05:40:00Z", body: BODY };

describe("a stored letter", () => {
  it("is read whole", () => {
    const body = parseWeeklyBody(BODY);
    expect(body.market.map((p) => p.source?.text ?? null)).toEqual([null, "Source: Sample Press, December 17 — secondary source"]);
    expect(body.ai[0]).toEqual({ opening: "Sample opening.", text: "Sample text.", practical: "Sample advice.", source: { text: "Source: Sample Lab, December 16", href: "https://example.test/a" }, addedByYou: true });
    expect(body.unread).toEqual([{ title: "Sample unread", publisher: "Sample Lab", date: "December 15", href: "https://example.test/u", words: "Not read." }]);
  });

  it("a broken body never stops the page: what is valid is kept", () => {
    for (const raw of [null, 7, "x", [], {}, { market: 3, ai: "x", not_in_this_issue: {} }]) {
      expect(parseWeeklyBody(raw)).toEqual({ week: null, market: [], ai: [], notInThisIssue: [], unread: [] });
    }
    const body = parseWeeklyBody({ market: [{ text: 5 }, null, { text: "Kept.", source: { text: "Source: X", link: "javascript:alert(1)" } }], ai: [{ opening: "No text" }] });
    expect(body.market).toEqual([{ text: "Kept.", source: { text: "Source: X", href: null } }]);
    expect(body.ai).toEqual([]);
    expect(parseWeeklyRow({ ...ROW, id: "x" })).toBeNull();
  });
});

describe("the letter's page", () => {
  const show = (body: unknown = BODY) => render(<WeeklyIssueView issue={parseWeeklyRow({ ...ROW, body })!} />);

  it("the head, two parts in order, the lines made by code", () => {
    show();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Weekly letter — Saturday, December 19, 2026");
    expect(screen.getByTestId("weekly-week").textContent).toBe("December 12 – 18, 2026");
    expect(screen.getByTestId("issue-draft").textContent).toBe("Draft");
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual(["Part one — Investment", "Part two — AI", "Not in this issue", "Could not be read"]);
    expect(screen.getByRole("heading", { level: 3 }).textContent).toBe("The week in the markets");
    const item = screen.getByTestId("weekly-ai-item");
    expect(item.querySelector("strong")!.textContent).toBe("Sample opening.");
    expect(within(item).getByTestId("weekly-practical").textContent).toBe("What is practical: Sample advice.");
    expect(item.textContent).toContain("Added by you");
  });

  it("a letter over the owner's own dates is named by them once and calls no part of itself a week", () => {
    const week = "December 9 – 18, 2026";
    render(<WeeklyIssueView issue={parseWeeklyRow({ ...ROW, title: `Letter — ${week}`, origin: "generated", period_start: "2026-12-09", body: { ...BODY, week } })!} portfolio={OWN_DATES_SECTION} />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Letter — December 9 – 18, 2026");
    expect(screen.queryByTestId("weekly-week"), "the title says the dates already").toBeNull();
    expect(screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual(["The markets in this period", "Your portfolio against its benchmark"]);
    expect(screen.getByTestId("weekly-issue").querySelector("header")!.textContent + screen.getByTestId("weekly-portfolio").textContent!).not.toMatch(/this week|the week/i);
  });

  it("every source is a link in a new tab; a paragraph without one has no source line", () => {
    show();
    const [plain, cited] = screen.getAllByTestId("weekly-paragraph");
    expect(plain.querySelector("a")).toBeNull();
    const link = cited.querySelector("a")!;
    expect([link.textContent, link.getAttribute("href"), link.target, link.rel]).toEqual(["Source: Sample Press, December 17 — secondary source", "https://example.test/a", "_blank", "noopener noreferrer"]);
  });

  it("a thin week: an absent part has no heading, and nothing fills it", () => {
    show({ ...BODY, ai: [], could_not_be_read: [], not_in_this_issue: ["Sample reason."] });
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual(["Part one — Investment", "Not in this issue"]);
  });

  // PLAN-0011 T8 (SPEC-0020 REQ-2004, REQ-2008): the page's own line under Part one's second heading
  it("the portfolio line stands in Part one, after the week in the markets, as plain text", () => {
    const text = "Your portfolio returned +1.00% in this week and its blended benchmark +0.40%: a difference of +0.60 percentage points. Computed on December 19, 2026.";
    render(<WeeklyIssueView issue={parseWeeklyRow(ROW)!} portfolio={{ kind: "figures", text }} />);
    expect(screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual(["The week in the markets", "Your portfolio against its benchmark"]);
    const line = screen.getByTestId("weekly-portfolio");
    expect([line.textContent, line.dataset.kind, line.querySelector("a")]).toEqual([text, "figures", null]);
    expect(within(screen.getByTestId("weekly-part-one")).getByTestId("weekly-portfolio")).toBe(line);
    expect(line.closest(".print\\:hidden"), "it is on the paper too").toBeNull();
  });

  it("without a line from the page there is no portfolio heading; with one and no market text Part one holds it alone", () => {
    show();
    expect(screen.queryByTestId("weekly-portfolio")).toBeNull();
    expect(screen.queryByText("Your portfolio against its benchmark")).toBeNull();
    cleanup();
    render(<WeeklyIssueView issue={parseWeeklyRow({ ...ROW, body: { ...BODY, market: [] } })!} portfolio={{ kind: "none", text: "Sample fixed line." }} />);
    expect(screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual(["Your portfolio against its benchmark"]);
    expect(screen.getByTestId("weekly-part-one").textContent).toBe("Part one — InvestmentYour portfolio against its benchmarkSample fixed line.");
  });

  it("stored markup is text", () => {
    const { container } = show({ ...BODY, market: [{ text: "<img src=x onerror=alert(1)>", source: null }] });
    expect(container.querySelector("img")).toBeNull();
  });
});

describe("the list", () => {
  it("a letter's card: the day, its first sentence, how long it is", () => {
    const issue = parseWeeklyRow(ROW)!;
    expect(weeklyCard(issue)).toEqual({ point: "Sample market paragraph.", facts: ["1 AI item", "1 min read"] });
    expect(weeklyMinutes({ ...issue.body, market: [{ text: "word ".repeat(401), source: null }] })).toBe(3);
    render(<IssueList kind="weekly" issues={[{ ...issue, card: weeklyCard(issue) }]} />);
    const card = screen.getByTestId("issue-card");
    expect(card.getAttribute("href")).toBe("/markets/weekly/4");
    expect(card.textContent).toBe("WeeklyDraftSaturday, December 19, 2026Sample market paragraph.1 AI item · 1 min read");
  });

  it("no letter yet", () => {
    render(<IssueList kind="weekly" issues={[]} />);
    // one short line: Generate stands on the page now (PLAN-0011 T11), so nothing is said about when it opens
    expect(screen.getByTestId("issues-empty").textContent).toBe("The first letter comes on Saturday 9 January 2027.");
  });

  it("the regulatory newsletter's empty words are as they were", () => {
    render(<IssueList kind="regulatory" issues={[]} />);
    expect(screen.getByTestId("issues-empty").textContent).toBe("No newsletter yet");
  });
});
