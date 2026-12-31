// A partial Research report on the page (the owner's order of 2026-12-30: "It is shown as "Partial report", with one line on top:
// how many of the main questions are answered, and which are not"). fixtures/research-partial.json is what the real code stores
// for a made-up run with two of nine main questions answered: tests/test_research_partial.py makes that run, from the sessions'
// answers to the stored row, and holds the file to it.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }) }));
import ReportView from "@/app/components/research/ReportView";
import ResearchList from "@/app/components/research/ResearchList";
import { entryOf, parseReportBody, parseRequest, partialLine, REFUSALS, REPORT_COLUMNS } from "@/lib/research";

afterEach(cleanup);

const read = (name: string) => JSON.parse(readFileSync(join(import.meta.dirname, "fixtures", name), "utf8"));
const PARTIAL = read("research-partial.json");
const WHOLE = read("research-report.json");
const request = parseRequest({ id: "00000000-0000-4000-8000-000000000601", created_at: "2026-12-30T10:00:00Z", country: "Meridia", topic: "resolution", own_topic: null })!;
const show = (body: unknown) => render(<ReportView report={{ id: 1, createdAt: "2026-12-30T12:00:00Z", request, body: parseReportBody(body)! }} />);
const OPEN = [0, 2, 3, 5, 6, 7, 8].map((n) => `Matter ${n}`);

describe("a partial report", () => {
  it("two of nine: the label, the count and the names of the open questions stand on top, before anything else", () => {
    show(PARTIAL);
    const top = screen.getByTestId("research-partial");
    expect(top.querySelector("p")!.textContent).toBe("Partial report: 2 of 9 main questions are answered.");
    expect(within(top).getAllByRole("listitem").map((li) => li.textContent)).toEqual(OPEN);
    expect(top.closest("header")!.contains(screen.getByRole("heading", { level: 1 })), "under the title").toBe(true);
    expect(top.compareDocumentPosition(screen.getByTestId("research-in-short")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByTestId("research-in-short").textContent).toContain("The Bank supervises commercial");
    expect(screen.getByTestId("research-glance").textContent).toContain("Matter 1");
    expect(within(top).getByText("Not answered:")).toBeTruthy();
    for (const name of OPEN) expect(screen.getByTestId("research-not-covered").textContent, "and the end says the same").toContain(name);
  });

  it("in the list its card says so; a whole report's card and an older one's do not", () => {
    const stored = { id: 1, created_at: "2026-12-30T12:00:00Z", status: "ok" };
    const older: Record<string, unknown> = { ...WHOLE };
    delete older.partial;
    const at = (id: string) => ({ ...request, id });
    render(<ResearchList entries={[entryOf(at("c"), { ...stored, ...PARTIAL }), entryOf(at("b"), { ...stored, ...WHOLE }), entryOf(at("a"), { ...stored, ...older })]} />);
    expect(screen.getAllByTestId("issue-card").map((card) => card.textContent!.includes("Partial report"))).toEqual([true, false, false]);
  });

  it("a whole report, and one stored before there were partial ones, show nothing of it", () => {
    const older: Record<string, unknown> = { ...WHOLE };
    delete older.partial;
    for (const body of [WHOLE, older]) {
      show(body);
      expect(screen.queryByTestId("research-partial")).toBeNull();
      expect(screen.getByTestId("research-report").textContent).not.toMatch(/partial/i);
      cleanup();
    }
    expect(parseReportBody(older)).toEqual(parseReportBody(WHOLE));
  });

  it("the count in words", () => {
    const line = (answered: number, withoutFigure = 0) => partialLine({ answered, main: 9, withoutFigure, partly: [], open: [], why: [] });
    expect([line(0), line(1), line(1, 1), line(3), line(3, 1)]).toEqual([
      "None of the 9 main questions is answered.", "1 of 9 main questions is answered.", "1 of 9 main questions is answered, but its figure of today is not in this report.",
      "3 of 9 main questions are answered.", "3 of 9 main questions are answered, for 1 of them the figure of today is not in this report.",
    ]);
    const parts = (answered: number, partly: string[]) => partialLine({ answered, main: 9, withoutFigure: 0, partly, open: [], why: [] });
    expect([parts(2, ["a", "b", "c"]), parts(0, ["a"])]).toEqual(["2 of 9 main questions are answered, and 3 in part.", "None of the 9 main questions is answered in full, and 1 in part."]);
  });

  it("partly answered is a word of its own, neither answered nor open", () => {
    show({ ...PARTIAL, partial: { answered: 2, main: 9, partly: OPEN.slice(0, 3), open: OPEN.slice(3) } });
    const top = screen.getByTestId("research-partial");
    expect(top.textContent).toContain("2 of 9 main questions are answered, and 3 in part.");
    expect(within(top).getAllByRole("list").map((ul) => [ul.previousElementSibling!.textContent, ul.children.length])).toEqual([["Not answered:", 4], ["Partly answered:", 3]]);
  });

  it("a report stored before that word is read as it was", () => {
    const before = { answered: 2, main: 9, without_figure: 1, open: OPEN };
    expect(parseReportBody({ ...PARTIAL, partial: before })!.partial).toMatchObject({ partly: [], withoutFigure: 1 });
    show({ ...PARTIAL, partial: before, not_covered: "Not covered: Matter 0; Matter 2." });
    expect(screen.getByTestId("research-partial").textContent).not.toContain("Partly");
    expect(screen.getByTestId("research-not-covered").textContent).toBe("Not covered: Matter 0; Matter 2.");
  });

  it.each<[string, unknown]>([
    ["no record", "yes"], ["a count that is no number", { ...PARTIAL.partial, answered: "2" }], ["a count that does not add up", { ...PARTIAL.partial, answered: 3 }],
    ["below nothing", { ...PARTIAL.partial, without_figure: -1 }], ["more without a figure than answered", { ...PARTIAL.partial, without_figure: 3 }],
    ["half open only", { answered: 1, main: 2, without_figure: 0, open: ["Matter 0"] }], ["partly that is no list", { ...PARTIAL.partial, partly: 0 }],
    ["one counted twice", { ...PARTIAL.partial, partly: ["Matter 0"] }], ["a number in place of names", { ...PARTIAL.partial, open: 7 }],
    ["an empty name", { ...PARTIAL.partial, open: [...OPEN.slice(1), " "] }],
  ])("%s refuses the body", (_what, partial) => {
    expect(parseReportBody({ ...PARTIAL, partial })).toBeNull();
  });

  it("Not covered is six lines at most, and the rest is behind More", () => {
    show(PARTIAL);
    const end = screen.getByTestId("research-not-covered");
    const more = end.querySelector("details")!;
    expect([...end.querySelectorAll(":scope > ul > li")].map((li) => li.textContent)).toEqual(OPEN.slice(0, 6));
    expect(more.open).toBe(false);
    expect(more.querySelector("summary")!.textContent).toBe(`More (${more.querySelectorAll("li").length})`);
    expect(more.querySelector("li")!.textContent).toBe("Matter 8");
  });

  it.each<[string, unknown]>([
    ["seven lines", { lines: OPEN, more: [] }], ["nothing in it", { lines: [], more: [] }], ["no list", { lines: "a", more: [] }], ["an empty line", { lines: [" "], more: [] }],
    ["a line too long", { lines: ["x".repeat(301)], more: [] }], ["a number", 7],
  ])("Not covered with %s refuses the body", (_what, not_covered) => {
    expect(parseReportBody({ ...PARTIAL, not_covered })).toBeNull();
  });

  it("a name with markup is text", () => {
    show({ ...PARTIAL, partial: { ...PARTIAL.partial, open: [...OPEN.slice(1), "<img src=x onerror=alert(1)>"] } });
    expect(screen.getByTestId("research-partial").querySelectorAll("img")).toHaveLength(0);
    expect(screen.getByTestId("research-partial").textContent).toContain("<img src=x");
  });

  it("without a section In short stands alone; without any sentence there is nothing to open", () => {
    show({ ...PARTIAL, sections: [] });
    expect(screen.queryAllByTestId("research-section")).toHaveLength(0);
    expect(screen.getByTestId("research-in-short")).toBeTruthy();
    expect(entryOf(request, { id: 1, status: "ok", ...PARTIAL, sections: [] }).outcome).toBe("finished");
    expect(entryOf(request, { id: 1, status: "ok", ...PARTIAL, sections: [], in_short: [] }).outcome).toBe("failed");
    expect(parseReportBody({ ...PARTIAL, sections: [], in_short: [] })).toBeNull();
  });

  it("the page asks for the field, and no reason speaks of the main questions any more", () => {
    expect(REPORT_COLUMNS).toContain("partial:body->partial");
    expect(Object.values(REFUSALS).join(" ")).not.toContain("main question");
  });
});
