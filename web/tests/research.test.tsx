// PLAN-0016 T6 (SPEC-0025 REQ-2501, REQ-2502, REQ-2514, REQ-2516, REQ-2517): how a stored Research report is read and
// shown, and what the form may ask. fixtures/research-overview.json is what a run stores: tests/test_research_page_body.py
// makes it again with the real check and review. Every text is made up. The browser's part: e2e/research.spec.ts.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }) })); // Start and Delete (T8)
import ReportView from "@/app/components/research/ReportView";
import ResearchList from "@/app/components/research/ResearchList";
import { cardOf, loadCards, loadReport, parseReportBody, parseRequest, REFUSALS, type Report } from "@/lib/research";
import { readRequest, TOPICS } from "@/lib/research-request";

afterEach(cleanup);

const WEB = join(import.meta.dirname, "..");
const BODY = JSON.parse(readFileSync(join(WEB, "tests", "fixtures", "research-overview.json"), "utf8"));
const FORM = JSON.parse(readFileSync(join(WEB, "..", "ingest", "research", "form", "form.json"), "utf8"));
const ASKED = { id: "00000000-0000-4000-8000-000000000601", created_at: "2026-12-25T10:00:00Z", mode: "overview", country: "Sampleland", topic: "supervision", own_topic: null };
const reportOf = (body: unknown): Report => ({ id: 1, createdAt: "2026-12-25T12:00:00Z", request: parseRequest(ASKED)!, body: parseReportBody(body)! });
const show = (body: unknown = BODY) => render(<ReportView report={reportOf(body)} />);
const statement = (id: string) => document.getElementById(id)!;
/** A copy of the sample with one part changed. */
const withPart = (id: string, change: object) => ({ ...BODY, parts: BODY.parts.map((p: { id: string }) => (p.id === id ? { ...p, ...change } : p)) });

describe("the report page", () => {
  it("the fourteen parts stand in the stored order under their stored headings, then what the review removed", () => {
    show();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Sampleland — Supervision");
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual([...FORM.parts.overview.map((p: { en: string }) => p.en), "What was removed by the review"]);
    cleanup();
    show({ ...BODY, parts: [{ ...BODY.parts[2], heading: "A corrected heading" }, BODY.parts[0]] });
    expect(screen.getAllByRole("heading", { level: 2 }).slice(0, 2).map((h) => h.textContent), "the page renders what it is given").toEqual(["A corrected heading", "Conclusions"]);
  });

  it("a table has the stored columns; an empty field says that it could not be established", () => {
    show();
    const tables = screen.getAllByRole("table");
    expect(tables.map((t) => [...t.querySelectorAll("thead th")].map((h) => h.textContent))).toEqual([
      ["What", "Article"], ["What", "Amount or number"], ["What", "Amount or number"], ["What", "Amount or number", "Date"],
      ["What", "Principle", "Official grade", "Date", "Edition of the standard"],
    ]);
    const cells = (id: string) => [...statement(id).querySelectorAll("tr:first-child > *")].map((c) => c.textContent);
    expect(cells("s1")).toEqual(["Withdraw a licence", "Article 15"]);
    expect(cells("s2")).toEqual(["Supervise banks", "could not be established"]);
    expect(cells("s15")).toEqual(["Major acquisitions", "7", "Materially non-compliant", "June 2018", "September 2012"]);
    expect(statement("s15").textContent, "a grade stands with the title of its assessment").toContain("Assessment: Document 3");
    // what changed after the assessment is prose beside the table, not a row without fields
    expect(statement("s16").closest("table")).toBeNull();
  });

  it("each statement has its quote and its links, with the label of the source", () => {
    show();
    const s = within(statement("s6"));
    const links = s.getAllByRole("link");
    expect(links.map((a) => [a.textContent, a.getAttribute("href"), a.getAttribute("target"), a.getAttribute("rel")])).toEqual([["Document 1", "https://law.example/1", "_blank", "noopener noreferrer"]]);
    expect(statement("s6").textContent).toContain("Official");
    expect(s.getByTestId("research-original").textContent).toBe("The Bank supervises commercial banks and other credit institutions in the country.");
    expect(s.queryByTestId("research-translation"), "an English passage needs none").toBeNull();
    expect(statement("s14").textContent).toContain("Rests only on the press");
  });

  it("a passage in another language stands in the original with its translation beside it; a law shows its dates and the warning", () => {
    show();
    const s = within(statement("s5"));
    expect(s.getByTestId("research-original").textContent).toContain("Минимальный размер");
    expect(s.getByTestId("research-translation").textContent).toBe("Unofficial translation by AI: The least capital of a bank is 100 billion soums from 1 April 2024.");
    expect(s.getByTestId("research-law").textContent).toBe("Law on Banks · Date: 1 April 2024 · Version: none stated");
    expect(s.getByTestId("research-warning").textContent).toBe("The original text of this law was not read, only a translation; an article may have changed since.");
    expect(within(statement("s4")).getByTestId("research-law").textContent).toBe("Law on the National Bank · Date: none stated · Version: none stated");
    expect(within(statement("s4")).queryByTestId("research-warning")).toBeNull();
  });

  it("the review: a mark at its statement, a missing topic at its part, the removed list with its reason, a notice above the conclusions", () => {
    show();
    expect(screen.getAllByTestId("research-mark").map((m) => [m.closest("[id]")!.id, m.textContent])).toEqual([["s8", "The reviewer doubts this: the quoted passage does not support it."]]);
    expect(screen.getByTestId("research-part-p2").textContent).toContain("The reviewer found nothing here on: who decides in it and to whom it answers.");
    const removed = screen.getByTestId("research-removed");
    expect(removed.textContent).toContain("The Bank supervises every company.");
    expect(removed.textContent).toContain("The reviewer doubts this: it says more than its source.");
    expect(screen.queryByTestId("research-notice")).toBeNull();
    cleanup();
    show({ ...BODY, notice: "The reviewer doubted 6 of 16 statements.", removed: null });
    const notice = screen.getByTestId("research-notice");
    expect(notice.compareDocumentPosition(screen.getByTestId("research-part-p1")) & Node.DOCUMENT_POSITION_FOLLOWING, "above the conclusions").toBeTruthy();
    expect(screen.queryByTestId("research-removed"), "nothing removed, no such part").toBeNull();
  });

  it("what the check left out: the count on top, and at the end a closed list that says it is not reliable", () => {
    show();
    const notice = screen.getByTestId("research-check-notice");
    expect(notice.textContent).toBe("The check by code: 17 statements given, 1 left out.");
    expect(notice.compareDocumentPosition(screen.getByTestId("research-part-p1")) & Node.DOCUMENT_POSITION_FOLLOWING, "above the conclusions").toBeTruthy();
    const list = screen.getByTestId("research-left-out") as HTMLDetailsElement;
    expect(list.tagName === "DETAILS" && !list.open, "closed by default").toBe(true);
    expect(list.parentElement!.lastElementChild, "the last thing on the page").toBe(list);
    expect(list.querySelector("summary")!.textContent).toBe("Left out by the check (1)");
    for (const words of ["Not reliable", "The Bank supervises 4321 banks.", "It holds a number that does not stand in the documents or statements it rests on.", "s9 · Who the authority is"]) expect(list.textContent).toContain(words);
    expect(document.getElementById("s9"), "nothing of the report can lead to it").toBeNull();
    expect(screen.getAllByText(/4321/), "it stands nowhere else").toHaveLength(1);
    cleanup();
    show({ ...BODY, check_notice: null, left_out: null });
    expect(screen.queryByTestId("research-check-notice")).toBeNull();
    expect(screen.queryByTestId("research-left-out")).toBeNull();
  });

  it("a left-out statement is text only, its unknown documents are not named, and its document is no page read", () => {
    const X = '<img src=x onerror="window.__hit=1">';
    const entry = { id: "s9", part: `part ${X}`, text: `text ${X}`, fields: [`field ${X}`], quotes: [{ document: null, text: `quote ${X}`, translation: `translation ${X}` }], documents: [5], rules: [`rule ${X}`] };
    const body = { ...BODY, left_out: { heading: "Left out by the check", note: "Not reliable.", statements: [entry, null, 7, { id: "x y" }] },
      documents: [...BODY.documents, { number: 5, listed: false, address: "javascript:window.__hit=1", title: "Fifth", label_text: "Official" }] };
    const { container } = show(body);
    const list = screen.getByTestId("research-left-out");
    for (const words of ["part", "text", "field", "quote", "translation", "rule"]) expect(list.textContent).toContain(`${words} ${X}`);
    expect(container.querySelectorAll("img, script")).toHaveLength(0);
    expect(within(list).queryAllByRole("link", { hidden: true })).toHaveLength(0);
    expect(screen.getByTestId("research-facts").textContent).toContain("4 pages read");
    // the same limits as the report's own statements
    expect(parseReportBody({ ...body, left_out: { ...body.left_out, statements: Array(2001).fill(entry) } })).toBeNull();
  });

  it("a conclusion leads to the statements it rests on", () => {
    show();
    const links = within(screen.getByTestId("research-part-p1")).getAllByRole("link");
    expect(links.map((a) => a.getAttribute("href"))).toEqual(["#s1", "#s6", "#s5"]);
    for (const a of links) expect(document.getElementById(a.getAttribute("href")!.slice(1))).not.toBeNull();
  });

  it("the notes, what the check cannot prove, and each method once with its version", () => {
    show();
    expect(screen.getByTestId("research-notes").textContent).toContain("This is an analysis, not a legal opinion.");
    expect(screen.getByTestId("research-notes").textContent).toContain("The report has 143 words");
    expect(screen.getByTestId("research-limits").textContent).toMatch(/cannot prove: .*supports the sentence/);
    expect(screen.getByTestId("research-methods").textContent).toBe(
      "Method: legal analyst, version 1 · Method: sector analyst, version 1 · Method: standards assessor, version 1 · Method: skeptical reviewer, version 1 · Method: editor, version 1");
    const last = screen.getByTestId("research-part-p14").textContent;
    for (const words of ["Not found in this run: The 2025 report", "Could not be read: A scanned decree", "https://bank.example/2 refused; the text was read at https://lex.example/2."]) expect(last).toContain(words);
  });

  it("a comparison: one table a standard, a fallen row stays, a mark in the stored words, a practice chosen by the AI", () => {
    const columns = { columns: ["Requirement", "What the law says", "Article", "Finding", "Gap", "Source"], fields: ["requirement", "law_says", "article", "mark", "gap", "source"] };
    const row = (id: string, more: object) => ({ id, text: "The law says so.", documents: [1], quotes: [], row: { name: "x", article: "Article 15" }, press: false, requirement: { title: `Requirement ${id}`, mark: "partly", gap: "No deadline.", chosen_by_ai: false }, ...more });
    show({
      ...BODY, mode: "comparison", removed: null,
      parts: [
        { id: "c2", standard: "brrd", heading: "Comparison: BRRD", ...columns, statements: [row("s1", {}), row("s2", { text: "", documents: [], row: null, requirement: { title: "Requirement s2", mark: "could not be established", gap: null, chosen_by_ai: false } })] },
        { id: "c2", standard: "good-practice", heading: "Comparison: General good practice", ...columns, statements: [row("s3", { requirement: { title: "A practice", mark: "in place", gap: null, chosen_by_ai: true } })] },
      ],
    });
    expect(screen.getAllByRole("table")).toHaveLength(2);
    const cells = (id: string) => [...statement(id).querySelectorAll("tr:first-child > *")].map((c) => c.textContent);
    expect(cells("s1")).toEqual(["Requirement s1", "The law says so.", "Article 15", "partly", "No deadline.", "Document 1 · Official"]);
    expect(cells("s2")).toEqual(["Requirement s2", "could not be established", "could not be established", "could not be established", "—", "—"]);
    expect(cells("s3")[0]).toBe("A practice (chosen by the AI)");
  });

  it("stored markup is text, and only a whole https address is a link", () => {
    const X = '<img src=x onerror="window.__hit=1"><script>window.__hit=1</script>';
    const hostile = { ...BODY.parts[1], heading: `heading ${X}`, statements: [{ ...BODY.parts[1].statements[0], text: `text ${X}`, documents: [1, 2, 3], quotes: [{ document: 1, text: `quote ${X}`, translation: `translation ${X}` }] }] };
    const { container } = show({
      ...BODY, parts: [hostile], removed: null, notice: `notice ${X}`,
      documents: [{ number: 1, address: "javascript:window.__hit=1", title: `title ${X}`, label_text: "Official" }, { number: 2, address: "http://plain.example/", title: "Plain" }, { number: 3, address: "https://ok.example/", title: "Good" }],
    });
    expect(container.querySelectorAll("img, script, iframe, form")).toHaveLength(0);
    expect([...container.querySelectorAll("article a")].map((a) => a.getAttribute("href"))).toEqual(["/regulatory/research", "https://ok.example/"]);
    for (const words of ["heading", "text", "quote", "translation", "title", "notice"]) expect(container.textContent).toContain(`${words} ${X}`);
  });

  it("a broken body never throws: what is valid is kept, and one without a part is no report", () => {
    for (const raw of [null, 7, "x", [], {}, { parts: "x" }, { parts: [{ id: "p1" }] }]) expect(parseReportBody(raw)).toBeNull();
    const broken = { parts: [null, { id: "p2", heading: "Kept", statements: [null, { id: "x y" }, { id: "s1", quotes: [{}], row: 3, law: [] }], columns: [1], sentences: {} }], documents: [{}], methods: [{ name: 5 }], notes: 3, removed: { statements: 5 } };
    expect(parseReportBody(broken)!.parts.map((p) => [p.heading, p.statements.length])).toEqual([["Kept", 1]]);
    show(broken);
    expect(document.body.textContent).not.toMatch(/undefined|null|NaN|\[object/);
    // the list's own card of such a row says so and opens nothing
    expect(cardOf(parseRequest(ASKED)!, { id: 3, status: "ok", body: {} })).toMatchObject({ href: null, point: "The stored report could not be shown." });
  });

  // Each of these would otherwise draw a doubted or press-only statement as a sound one.
  it.each([
    ["marks that are no list", { marks: 5 }],
    ["marks that are null", { marks: null }],
    ["a mark that is no object", { marks: ["doubted"] }],
    ["a mark without its sentence", { marks: [{ reason: "quote_does_not_support" }] }],
    ["one mark of two without its sentence", { marks: [{ sentence: "Doubted." }, { sentence: 7 }] }],
    ["a mark with an empty sentence", { marks: [{ sentence: "  " }] }],
    ["more marks than can be shown", { marks: Array(101).fill({ sentence: "Doubted." }) }],
    ["press that is no yes or no", { press: "true" }],
    ["documents that are no list", { documents: "1" }],
    ["a document the report does not have", { documents: [1, 99] }],
  ])("a report with %s is refused whole, in its parts and in the removed list", (_what, change) => {
    const s = { ...BODY.parts[1].statements[0], ...change };
    expect(parseReportBody(withPart("p2", { statements: [s] }))).toBeNull();
    expect(parseReportBody({ ...BODY, removed: { heading: "Removed", statements: [s] } })).toBeNull();
  });

  it("a body with far more statements or quotes than a run can store is refused, however they are spread", () => {
    const { quotes, ...s } = BODY.parts[1].statements[0];
    const spread = (statements: number, quotesEach: number) => ({
      ...BODY, left_out: null,
      removed: { heading: "Removed", statements: Array(statements / 5).fill({ ...s, quotes: Array(quotesEach).fill(quotes[0]) }) },
      parts: [1, 2, 3, 4].map((n) => ({ id: `p${n}`, heading: "Part", statements: Array(statements / 5).fill({ ...s, quotes: Array(quotesEach).fill(quotes[0]) }) })),
    });
    // the most a run stores: six sessions of 80 statements, all of them removed too, four quotes each
    expect(parseReportBody(spread(960, 4))).not.toBeNull();
    expect(parseReportBody(spread(2000, 4))).not.toBeNull();
    expect(parseReportBody(spread(2005, 0))).toBeNull();
    expect(parseReportBody(spread(1000, 9))).toBeNull();
  });

  it("a stored finding that is a word every object carries is no finding, and the page still stands", () => {
    for (const mark of ["constructor", "__proto__", "toString"]) {
      show(withPart("p3", {
        columns: ["Requirement", "Finding"], fields: ["requirement", "mark"],
        statements: [{ ...BODY.parts[2].statements[0], requirement: { title: "A requirement", mark, gap: null, chosen_by_ai: false } }],
      }));
      expect([...statement("s1").querySelectorAll("tr:first-child > *")].map((c) => c.textContent), mark).toEqual(["A requirement", "could not be established"]);
      cleanup();
    }
  });

  it("an official source stands before the press, whatever order a statement names them in", () => {
    show(withPart("p2", { statements: [{ ...BODY.parts[1].statements[0], documents: [4, 3, 1] }] }));
    expect(within(statement("s6")).getAllByRole("link").map((a) => a.textContent)).toEqual(["Document 1", "Document 3", "Document 4"]);
  });
});

describe("the list", () => {
  const request = parseRequest(ASKED)!;

  it("a report's card is a link; a refused one and one not run yet say so and open nothing", () => {
    const cards = [
      cardOf({ ...request, id: "c" }, undefined), cardOf({ ...request, id: "b" }, { id: 2, status: "refused", reason: "plan_limit", body: null }), cardOf({ ...request, id: "a" }, { id: 1, status: "ok", body: BODY }),
    ];
    render(<ResearchList cards={cards} />);
    const shown = screen.getAllByTestId("issue-card");
    expect(shown.map((c) => c.textContent)).toEqual([
      "OverviewNot run yetSampleland — SupervisionRequest cAsked December 25, 2026",
      "OverviewRefusedSampleland — SupervisionThe plan's usage limit was reached. Start the report again yourself later.Asked December 25, 2026",
      "OverviewSampleland — SupervisionThe Bank supervises commercial banks and may withdraw a licence.4 pages read · 2 min read",
    ]);
    expect(shown.map((c) => c.getAttribute("href"))).toEqual([null, null, "/regulatory/research/1"]);
    expect(screen.getAllByTestId("research-actions").map((a) => a.textContent), "Start only where there is no report").toEqual(["StartDelete", "Delete", "Delete"]);
  });

  it("no report yet, and a list that could not be read, are two plain sentences", () => {
    render(<ResearchList cards={[]} />);
    expect(screen.getByTestId("research-empty").textContent).toBe("No report yet");
    cleanup();
    render(<ResearchList cards={null} />);
    expect(screen.getByTestId("research-empty").textContent).toBe("No report can be shown: the stored reports could not be read.");
  });

  it("the reasons are the form's own, one for one", () => {
    expect(REFUSALS).toEqual(Object.fromEntries(Object.entries(FORM.refusals as Record<string, { en: string }>).map(([code, text]) => [code, text.en])));
  });

  it("a read that fails or throws is no list and no report, never an error's text", async () => {
    const answering = (end: () => Promise<unknown>) => {
      const query: Record<string, unknown> = { then: (ok: (v: unknown) => unknown, no: (e: unknown) => unknown) => end().then(ok, no) };
      for (const step of ["select", "order", "limit", "eq"]) query[step] = () => query;
      return { schema: () => ({ from: () => query }) } as unknown as SupabaseClient;
    };
    for (const end of [() => Promise.resolve({ data: null, error: { message: "relation does not exist" } }), () => Promise.reject(new Error("network"))]) {
      expect(await loadCards(answering(end))).toBeNull();
      expect(await loadReport(answering(end), 1)).toBeNull();
    }
    expect(await loadCards(answering(() => Promise.resolve({ data: [], error: null })))).toEqual([]);
  });
});

describe("what the form may ask (AC-2502)", () => {
  const good = { mode: "overview", language: "en", country: " Sampleland ", topic: "aml", own_topic: "" };

  it("a listed topic, or the owner's own words", () => {
    expect(readRequest(good)).toEqual({ mode: "overview", language: "en", country: "Sampleland", topic: "aml", own_topic: null, standards: [] });
    expect(readRequest({ ...good, topic: "own", own_topic: " Shadow banks " })).toMatchObject({ topic: null, own_topic: "Shadow banks" });
    expect(Object.keys(TOPICS)).toEqual(["resolution", "supervision", "deposit-insurance", "emergency-liquidity", "crypto", "payments", "aml"]);
  });

  it("a bad field is refused with a plain sentence", () => {
    const said = (change: object) => (readRequest({ ...good, ...change }) as { error?: string }).error;
    expect(said({ country: "  " })).toBe("Name a country.");
    expect(said({ country: "A" })).toContain("2 to 100");
    expect(said({ country: "A".repeat(101) })).toContain("2 to 100");
    expect(said({ country: "A\nB" })).toContain("one line");
    expect(said({ topic: "own", own_topic: "" })).toContain("Choose a topic");
    expect(said({ topic: "constructor" })).toContain("Choose a topic");
    expect(said({ topic: "own", own_topic: "x".repeat(301) })).toBe("The topic may have at most 300 characters.");
    expect(said({ topic: "own", own_topic: "x".repeat(300) })).toBeUndefined();
    expect(said({ mode: "comparison" })).toBe("Only an Overview can be asked for now.");
    expect(said({ language: "ka" })).toBe("Only a report in English can be asked for now.");
    for (const raw of [null, "x", [], 5]) expect((readRequest(raw) as { error: string }).error).toBe("The request could not be read.");
  });
});
