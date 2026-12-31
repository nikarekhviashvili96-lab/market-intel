// The tables of the topic "Banking Sector Overview" (the owner's order of 2026-12-30, Part 2): read strictly, and shown with a
// source at every figure. fixtures/research-banking.json is what the real check, review and body make of a made-up run about an
// invented country (tests/research_banking.py; tests/test_research_banking.py holds the two equal).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }) }));
import { dateSaid } from "@/app/components/research/BankingTables";
import ReportView from "@/app/components/research/ReportView";
import TopicField from "@/app/components/research/TopicField";
import { parseReportBody, parseRequest, type Report } from "@/lib/research";
import { BANKING, readRequest } from "@/lib/research-request";

afterEach(cleanup);
const BODY = JSON.parse(readFileSync(join(import.meta.dirname, "fixtures", "research-banking.json"), "utf8"));
const ASKED = { id: "00000000-0000-4000-8000-000000000601", created_at: "2026-12-25T10:00:00Z", country: "Freedonia", topic: null, own_topic: BANKING };
const show = (body: unknown = BODY) => render(<ReportView report={{ id: 1, createdAt: "2026-12-25T12:00:00Z", request: parseRequest(ASKED)!, body: parseReportBody(body)! } satisfies Report} />);
type Json = Record<string, unknown>;
/** The sample with one cell of the key figures changed. */
const withCell = (label: string, change: Json) => {
  const copy = structuredClone(BODY);
  const { cell } = copy.banking.key_figures.find((r: Json) => r.label === label);
  Object.assign(cell, change);
  for (const [name, value] of Object.entries(change)) if (value === undefined) delete cell[name];
  return copy;
};
const row = (label: string) => screen.getAllByTestId("research-key-figure").find((r) => r.querySelector("th")!.textContent!.startsWith(label))!;

describe("the page of a banking sector overview", () => {
  it("opens with At a glance, then the three tables, then the text; the list of sections says the same", () => {
    show();
    const headings = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
    expect(headings.slice(0, 5)).toEqual(["At a glance", "Key figures", "The largest banks", "Soundness, year by year", "In short"]);
    expect(headings).toContain("What changes next");
    for (const id of ["key-figures", "largest-banks", "soundness"]) expect(document.getElementById(id)).not.toBeNull();
    expect(screen.getByTestId("research-report").textContent).toContain("The World Bank's own site was not read");
  });

  it("a figure has its value, its date in words and its source, and opens its quotation", () => {
    show();
    const assets = row("Total assets");
    expect(assets.textContent).toContain("5,120.4 billion pesos");
    expect(assets.textContent).toContain("December 31, 2025");
    expect(assets.textContent).toContain("Banking sector statistics");
    fireEvent.click(within(assets).getByRole("button", { name: /^Source \d+$/ }));
    expect(screen.getByRole("dialog").textContent).toContain("Total assets | 4,480.0 | 5,120.4");
  });

  it("a calculated figure says so, with its formula and both figures and their sources one press away", () => {
    show();
    const ratio = row("Assets to GDP");
    const more = within(ratio).getByTestId("research-calculated");
    expect(more.querySelector("summary")!.textContent).toBe("Calculated");
    expect(more.textContent).toContain("Total assets divided by GDP of the same year:");
    expect(more.textContent).toMatch(/Total assets \(December 31, 2025\): 5,120\.4 billion pesos.*GDP \(2025\): 9,850 billion pesos/);
    expect(within(more).getAllByRole("button", { hidden: true })).toHaveLength(2);
  });

  it("a missing figure is a row that says which: not found, or the site refused us, with the site", () => {
    show();
    expect(row("CET1 ratio").textContent).toContain("Not found");
    expect(row("Loans to households").textContent).toContain("The site refused us");
    expect(row("Loans to households").textContent).toContain("www.fsb.org");
  });

  it("the banks: ten at most, each with assets, share, owner and whether it is systemically important; another date is told", () => {
    show();
    const banks = screen.getAllByTestId("research-bank");
    expect(banks).toHaveLength(7);
    expect(banks[0].textContent).toMatch(/Freedonia Savings Bank.*1,450,200 million pesos.*28\.3%.*Calculated.*Ministry of Finance of Freedonia.*Yes/);
    expect(banks.at(-1)!.textContent).toMatch(/Teasdale Bank.*June 2025.*Share\s*Not calculated: the bank/);
  });

  it("soundness: one source a row, an empty year is a dash that is explained, another source stands apart", () => {
    show();
    const [own, other] = [screen.getByRole("table", { name: "Soundness" }), screen.getByRole("table", { name: "Soundness in other sources" })];
    const [capital] = within(own).getAllByTestId("research-ratio");
    expect([...capital.querySelectorAll("td")].map((td) => td.lastElementChild!.textContent)).toEqual(["19.8%", "20.1%", "18.9%", "–Not given by this source", "18.4%"]);
    expect(own.textContent).toContain("Method: From 2023 non-performing loans are counted");
    expect(other.textContent).toContain("18.3%");
    expect(own.textContent).not.toContain("18.3%");
  });

  it("two sources that disagree are both at the figure, and a figure for later stands beside the one in force", () => {
    const [assets] = BODY.banking.key_figures.find((r: Json) => r.label === "Assets to GDP").cell.of;
    show(withCell("Total assets", { also: [{ ...assets, kind: "another source", shown: "4,900 billion pesos" }, { ...assets, kind: "later", shown: "6,000 billion pesos", date: "2028-01-01" }] }));
    const beside = within(row("Total assets")).getAllByTestId("research-beside").map((b) => b.textContent);
    expect(beside[0]).toMatch(/^Another source: 4,900 billion pesos/);
    expect(beside[1]).toMatch(/^From January 1, 2028: 6,000 billion pesos/);
    expect(parseReportBody(withCell("Total assets", { also: [{ ...assets, kind: "estimate" }] }))).toBeNull();
    expect(parseReportBody(withCell("Total assets", { also: [] }))).toBeNull();
  });

  it("the banks of another date are named in words, with why no share of the largest was calculated", () => {
    show();
    expect(screen.getByTestId("research-banks-note").textContent).toBe("Ranked by assets among the banks of December 31, 2025 only. Of another date, and not ranked with them: Teasdale Bank (June 2025).");
    const copy = structuredClone(BODY);
    copy.banking.largest_banks.note = null;
    cleanup();
    show(copy);
    expect(screen.queryByTestId("research-banks-note")).toBeNull();
  });

  it("a mid-year value stands at its ratio with its date, never in a year's column", () => {
    const copy = structuredClone(BODY);
    const [figure] = BODY.banking.key_figures.find((r: Json) => r.label === "Assets to GDP").cell.of;
    const series = copy.banking.soundness.rows[0];
    series.other_dates = [{ ...figure, shown: "18%", date: "2025-06" }];
    for (const cell of series.cells) Object.assign(cell, { state: "not found", shown: null, date: null }, { rests_on: undefined, cites: undefined });
    for (const cell of series.cells) for (const name of ["rests_on", "cites", "press_only", "not_reviewed"]) delete cell[name];
    show(copy);
    const first = screen.getAllByTestId("research-ratio")[0];
    expect(within(first).getByTestId("research-other-date").textContent).toMatch(/^June 2025: 18%/);
    expect(first.textContent).not.toContain("Not found");
  });

  it("dates as a reader writes them", () => expect(["2025", "2025-Q4", "2025-12", "2025-12-31"].map(dateSaid)).toEqual(["2025", "Q4 2025", "December 2025", "December 31, 2025"]));
});

describe("the tables are read strictly", () => {
  it("the sample holds, and a report without tables has none", () => {
    expect(parseReportBody(BODY)!.banking!.keyFigures).toHaveLength(28);
    const plain = { ...BODY };
    delete plain.banking;
    expect(parseReportBody(plain)!.banking).toBeNull();
  });
  it.each<[string, unknown]>([
    ["a figure without its source", withCell("Total assets", { cites: [], rests_on: undefined })],
    ["a source number of another figure", withCell("Total assets", { cites: [1, 2, 3] })],
    ["a figure whose quotation is not there", withCell("Total assets", { rests_on: ["f999"] })],
    ["a missing figure with a value", withCell("CET1 ratio", { shown: "14%" })],
    ["a calculated figure without its parts", withCell("Assets to GDP", { of: undefined })],
    ["a calculated figure of one part", withCell("Assets to GDP", { of: BODY.banking.key_figures.find((r: Json) => r.label === "Assets to GDP").cell.of.slice(0, 1) })],
    ["a refusal of nobody", withCell("Loans to households", { hosts: [] })],
    ["another state", withCell("CET1 ratio", { state: "estimated" })],
    ["a date of another form", withCell("Total assets", { date: "31.12.2025" })],
    ["a figure not reviewed in a report that does not say so", withCell("Total assets", { not_reviewed: true })],
    ["a year too many", { ...BODY, banking: { ...BODY.banking, soundness: { ...BODY.banking.soundness, years: ["2020", "2021", "2022", "2023"] } } }],
    ["no table of the banks", { ...BODY, banking: { ...BODY.banking, largest_banks: null } }],
  ])("%s refuses the whole body", (_, body) => expect(parseReportBody(body)).toBeNull());
  it("no statement's id leaves the file", () => expect(JSON.stringify(parseReportBody(BODY))).not.toMatch(/rests_on|"[fs]\d+"/));
});

describe("the topic in the form", () => {
  it("is the first of the list and is stored in words", () => {
    render(<TopicField value="" onValue={() => {}} className="" />);
    fireEvent.focus(screen.getByRole("combobox"));
    fireEvent.click(screen.getByRole("combobox"));
    expect(screen.getAllByRole("option")[0].textContent).toBe(BANKING);
    expect(readRequest({ country: "Ireland", topic: BANKING, focus: "" })).toMatchObject({ topic: null, own_topic: BANKING });
  });
});
