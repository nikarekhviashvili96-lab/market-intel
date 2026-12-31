// Nothing that was found is ever thrown away (the owner's order of 2026-12-30, evening): the page of a report whose run ended
// early or whose parts did not all come. The files fixtures/research-kept-*.json are what the real code stores for made-up
// runs: tests/test_research_keep_everything.py makes each run, from the sessions' answers to the stored row, and holds the file to it.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }) }));
import ReportView from "@/app/components/research/ReportView";
import ResearchList from "@/app/components/research/ResearchList";
import { entryOf, parseReportBody, parseRequest, PRESS_ONLY, REPORT_COLUMNS } from "@/lib/research";

afterEach(cleanup);

type Stored = { plain?: { question: string; statements: { text: string; not_reviewed: boolean; rests_on: string[] }[] }[]; partial: { why: string[]; open: string[] }; sources: { n: number; title: string; address: string }[] };
const read = (name: string): Stored => JSON.parse(readFileSync(join(import.meta.dirname, "fixtures", `research-kept-${name}.json`), "utf8"));
const WAYS = ["left-out", "not-reviewed", "no-text", "one-language", "limit"];
const request = parseRequest({ id: "00000000-0000-4000-8000-000000000601", created_at: "2026-12-30T10:00:00Z", country: "Meridia", topic: "resolution", own_topic: null })!;
const show = (body: unknown) => render(<ReportView report={{ id: 1, createdAt: "2026-12-30T12:00:00Z", request, body: parseReportBody(body)! }} />);
const lines = () => [...screen.getByTestId("research-partial").querySelectorAll("p")].map((p) => p.textContent);

describe("a whole report: the run of 2026-12-30 by its numbers", () => {
  it("61 sentences on the press alone stand, each with the mark at its own end, and no other has it", () => {
    show(read("press"));
    expect(screen.queryByTestId("research-partial")).toBeNull();
    const text = [screen.getByTestId("research-in-short"), ...screen.getAllByTestId("research-section")];
    const marks = text.flatMap((part) => within(part).queryAllByTestId("research-press-only"));
    expect(marks).toHaveLength(61);
    for (const mark of marks) {
      expect(mark.textContent!.trim()).toBe(`(${PRESS_ONLY})`);
      expect(mark.parentElement!.textContent).toMatch(/ministry plans/);
      expect(mark.previousSibling!.textContent).toBe("\u00a0"); // glued to its sentence: it never begins a line or a page
    }
    expect(text.map((part) => part.textContent).join(" ").match(/The Bank supervises/g)!.length).toBeGreaterThan(0);
    expect(document.body.textContent).not.toContain("ECB");
  });

  it("the mark has the words the form already has", () => {
    const form = JSON.parse(readFileSync(join(import.meta.dirname, "../../ingest/research/form/form.json"), "utf8")) as { texts: { press_only: { en: string } } };
    expect(PRESS_ONLY).toBe(form.texts.press_only.en);
  });

  it("what passed and stands in no sentence is listed after the text, closed, with the count on its heading", () => {
    const body = read("press");
    show(body);
    const also = screen.getByTestId("research-also-found");
    expect(within(also).getByRole("heading", { level: 2 }).textContent).toBe("Also found (19)");
    expect(also.querySelector("details")!.open).toBe(false);
    const statements = within(also).getAllByTestId("research-statement");
    expect(statements).toHaveLength(19);
    for (const s of statements) expect(body.sources.map((x) => x.address)).toContain(s.querySelector("a")!.getAttribute("href"));
    expect(screen.queryByTestId("research-found")).toBeNull();
    expect(also.compareDocumentPosition(screen.getByTestId("research-sources")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("what nobody reviewed stays open beside the closed list", () => {
    const body = read("press");
    body.plain![0].statements[0].not_reviewed = true;
    expect(parseReportBody(body)).toBeNull(); // without a word on top
    show({ ...body, partial: { answered: 8, main: 8, without_figure: 0, open: [], why: ["One was not reviewed."] } });
    expect(within(screen.getByTestId("research-found")).getAllByTestId("research-statement")).toHaveLength(1);
    expect(within(screen.getByTestId("research-also-found")).getByRole("heading", { level: 2 }).textContent).toBe("Also found (18)");
  });

  it.each([false, "yes", null])("a mark that is %s refuses the body", (mark) => {
    const body = read("press") as unknown as { in_short: object[] };
    expect(parseReportBody({ ...body, in_short: [{ ...body.in_short[0], press_only: mark }] })).toBeNull();
  });
});

describe("a report of a run that did not go to its end", () => {
  it.each(WAYS)("%s: it is shown, marked, and says first what is missing", (name) => {
    const body = read(name);
    show(body);
    expect(lines()[0]).toBe(`Partial report: ${body.partial.why[0]}`);
    expect(lines().slice(1, body.partial.why.length)).toEqual(body.partial.why.slice(1));
    expect(lines().at(-1)).toMatch(/of the 8 main questions|of 8 main questions/);
    const entry = entryOf(request, { id: 1, created_at: "2026-12-30T12:00:00Z", status: "ok", ...body });
    expect([entry.outcome, entry.isPartial, !!entry.point]).toEqual(["finished", true, name !== "limit"]);
    cleanup();
    render(<ResearchList entries={[entry]} />);
    expect(screen.getByTestId("issue-card").textContent).toContain("Partial report");
  });

  it("many left out: how many stands on top, and nothing of what was left out stands anywhere", () => {
    show(read("left-out"));
    expect(lines()[0]).toContain("7 of the 13 statements found did not pass the check and were left out.");
    expect(screen.getByTestId("research-report").textContent).not.toContain("4321");
    expect(screen.queryByTestId("research-found")).toBeNull();
    expect(within(screen.getByTestId("research-also-found")).getAllByTestId("research-statement")).toHaveLength(3);
  });

  it("not reviewed: the word stands at each such statement and at no other", () => {
    const body = read("not-reviewed");
    show(body);
    const found = screen.getByTestId("research-found");
    expect(within(found).getByRole("heading", { level: 2 }).textContent).toBe("Found, but not reviewed");
    const statements = within(found).getAllByTestId("research-statement");
    expect(statements).toHaveLength(body.plain!.flatMap((q) => q.statements).length);
    for (const s of statements) expect(within(s).getByTestId("research-not-reviewed").textContent).toBe("Not reviewed");
    expect(within(screen.getByTestId("research-in-short")).queryByTestId("research-not-reviewed")).toBeNull();
  });

  it("no text: the statements by question, each with a link to its source and the source's date", () => {
    const body = read("no-text");
    show(body);
    const found = screen.getByTestId("research-found");
    expect(within(found).getByRole("heading", { level: 2 }).textContent).toBe("What was found");
    expect(within(found).getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual(body.plain!.map((q) => q.question));
    const statements = within(found).getAllByTestId("research-statement");
    expect(statements.map((s) => s.querySelector("p")!.textContent)).toEqual(body.plain!.flatMap((q) => q.statements.map((s) => expect.stringContaining(s.text))));
    for (const s of statements) expect(body.sources.map((x) => x.address)).toContain(within(s).getByRole("link").getAttribute("href"));
    expect(found.textContent).toContain("Detailed Assessment of Observance · International body · June 2018");
    expect(within(found).queryByTestId("research-not-reviewed")).toBeNull();
    expect(screen.queryByTestId("research-in-short")).toBeNull();
  });

  it("the usage limit: three lines, each its own, and the list", () => {
    show(read("limit"));
    expect(lines()).toHaveLength(4);
    expect(lines()[0]).toContain("usage limit was reached");
    expect(screen.getAllByTestId("research-not-reviewed")).toHaveLength(4);
  });

  it.each<[string, (b: Stored) => unknown]>([
    ["a list without a word why", (b) => ({ ...b, partial: null })],
    ["no line at all", (b) => ({ ...b, partial: { ...b.partial, why: [] } })],
    ["a line that is no text", (b) => ({ ...b, partial: { ...b.partial, why: [7] } })],
    ["a statement that does not say whether it was reviewed", (b) => ({ ...b, plain: b.plain!.map((q) => ({ ...q, statements: q.statements.map((s) => ({ ...s, not_reviewed: undefined })) })) })],
    ["a statement without its quotation", (b) => ({ ...b, plain: b.plain!.map((q) => ({ ...q, statements: q.statements.map((s) => ({ ...s, rests_on: ["s99"] })) })) })],
    ["a question without a statement", (b) => ({ ...b, plain: [{ question: "Matter 0", statements: [] }] })],
    ["nothing to read", (b) => ({ ...b, plain: [] })],
  ])("%s refuses the body", (_what, change) => {
    const body = read("limit");
    expect(parseReportBody(body)).not.toBeNull();
    expect(parseReportBody(change(body))).toBeNull();
  });

  it("a statement with markup is text", () => {
    const body = read("limit");
    body.plain![0].statements[0].text = "<img src=x onerror=alert(1)>";
    show(body);
    expect(screen.getByTestId("research-found").querySelectorAll("img")).toHaveLength(0);
  });

  it("the card's sentence is none that nobody reviewed, and one on the press alone says so", () => {
    const point = (body: unknown) => entryOf(request, { id: 1, created_at: "2026-12-30T12:00:00Z", status: "ok", ...(body as object) }).point;
    expect(point(read("limit"))).toBeNull(); // every statement of it is unreviewed
    const body = read("limit");
    body.plain![1].statements[0].not_reviewed = false;
    expect(point(body)).toBe(body.plain![1].statements[0].text);
    const press = read("press") as unknown as { in_short: { text: string }[] };
    expect(point(press)).toBe(`${press.in_short[0].text} (Press report)`);
    const listed = read("no-text");
    (listed.plain![0].statements[0] as { press_only?: true }).press_only = true;
    expect(point(listed)).toBe(`${listed.plain![0].statements[0].text} (Press report)`);
  });

  it("the page asks for the list", () => {
    expect(REPORT_COLUMNS).toContain("plain:body->plain");
  });
});
