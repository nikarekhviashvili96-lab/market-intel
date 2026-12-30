// PLAN-0016 T6 and its deviations of 2026-12-28 (SPEC-0025 REQ-2501, REQ-2502, REQ-2514, REQ-2516, REQ-2517): how a stored
// Research report is read and shown, and what the form may ask. fixtures/research-report.json is a full report of form 2
// about a country that does not exist; tests/test_research_report.py holds its shape to the one the real code stores.
// fixtures/research-overview.json is a report of the first form. The browser's part: e2e/research.spec.ts.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }) })); // Delete (T8)
import ReportView from "@/app/components/research/ReportView";
import ResearchList from "@/app/components/research/ResearchList";
import { entryOf, loadEntries, loadReport, parseReportBody, parseRequest, REFUSALS, REPORT_COLUMNS, type Report } from "@/lib/research";
import { FOCUS_MAX, readRequest, TOPICS } from "@/lib/research-request";

afterEach(cleanup);

const WEB = join(import.meta.dirname, "..");
const read = (...path: string[]) => JSON.parse(readFileSync(join(WEB, ...path), "utf8"));
const BODY = read("tests", "fixtures", "research-report.json");
const FIRST_FORM = read("tests", "fixtures", "research-overview.json");
const FORM = read("..", "ingest", "research", "form", "form.json");
const ASKED = { id: "00000000-0000-4000-8000-000000000601", created_at: "2026-12-25T10:00:00Z", mode: "overview", country: "Meridia", topic: "resolution", own_topic: null };
const reportOf = (body: unknown): Report => ({ id: 1, createdAt: "2026-12-25T12:00:00Z", request: parseRequest(ASKED)!, body: parseReportBody(body)! });
const show = (body: unknown = BODY) => render(<ReportView report={reportOf(body)} />);
type Json = Record<string, unknown>;
/** A copy of the sample with the value at one place changed; `undefined` takes the field away. */
function changed(path: (string | number)[], to: unknown): Json {
  const copy = structuredClone(BODY);
  const last = path.at(-1)!;
  const at = path.slice(0, -1).reduce((o, key) => o[key], copy);
  if (to === undefined) delete at[last];
  else at[last] = to;
  return copy;
}

describe("the report page", () => {
  it("the title, the date, In short, At a glance, the sections, the sources, and what is not covered at the very end", () => {
    show();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Meridia — Resolution");
    expect(screen.getByTestId("research-date").textContent).toBe("December 25, 2026");
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual(["In short", "At a glance", ...BODY.sections.map((s: Json) => s.heading), "Sources"]);
    expect(within(screen.getByTestId("research-in-short")).queryAllByRole("listitem")).toHaveLength(0);
    expect(screen.getByTestId("research-in-short").querySelectorAll("p"), "one connected paragraph").toHaveLength(1);
    const last = screen.getByTestId("research-report").lastElementChild!;
    expect(last.textContent).toBe("Not covered: Special manager; Liability of the authority’s staff.");
    expect(screen.getAllByText(/not covered/i)).toHaveLength(1);
    cleanup();
    show({ ...BODY, not_covered: null });
    expect(screen.getByTestId("research-report").textContent).not.toMatch(/not covered/i);
    expect(screen.getByTestId("research-report").lastElementChild).toBe(screen.getByTestId("research-sources"));
  });

  it("nothing else: every word on the page is a text of the reader's part, or one of the page's few fixed words", () => {
    show();
    // a sentence's last word stands with its numbers: put back, each sentence is one text again
    for (const word of screen.getAllByTestId("research-word")) {
      const cites = word.closest("[data-testid=research-cites]")!;
      cites.parentElement!.insertBefore(document.createTextNode(`${cites.previousSibling?.textContent ?? ""}${word.textContent}`), cites);
      if (cites.previousSibling!.previousSibling?.nodeType === Node.TEXT_NODE) cites.previousSibling!.previousSibling!.remove();
      word.remove();
    }
    const nodes: string[] = [];
    const walk = document.createTreeWalker(screen.getByTestId("research-report"), NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) nodes.push(walk.currentNode.textContent!.trim());
    const texts = (v: unknown): string[] => (typeof v === "string" ? [v] : v && typeof v === "object" ? Object.entries(v).flatMap(([key, x]) => (key === "rests_on" || key === "address" || key === "kind" ? [] : texts(x))) : []);
    const known = new Set(["in_short", "glance", "sections", "sources", "not_covered"].flatMap((name) => texts(BODY[name])));
    for (const s of BODY.sources) known.add([s.publisher, s.date].filter(Boolean).join(" · "));
    const more = nodes.filter((words) => words && !known.has(words) && !/^\d+(, \d+)*$/.test(words));
    expect([...new Set(more)]).toEqual(["Meridia — Resolution", "December 25, 2026", "In short", "At a glance", "Question", "Answer", "Sources"]);
  });

  it("nothing of the record, the methods, the review or a statement's id is read into the page's data", () => {
    const sent = JSON.stringify(parseReportBody(BODY));
    expect(JSON.stringify(BODY)).toContain("RECORD ONLY");
    expect(sent).not.toMatch(/RECORD ONLY|record-only|4321|report-editor|rests_on|"s\d+"/);
    expect(Object.keys(parseReportBody(BODY)!).sort()).toEqual(["banking", "glance", "inShort", "notCovered", "partial", "passages", "plain", "sections", "sources"]);
    // and the query does not even ask for them
    expect(REPORT_COLUMNS).toBe("id, request_id, created_at, status, reason, form:body->form, in_short:body->in_short, glance:body->glance, banking:body->banking, sections:body->sections, plain:body->plain, evidence:body->evidence, sources:body->sources, partial:body->partial, not_covered:body->not_covered");
  });

  it("a paragraph is one text of linked sentences; a table and the glance have their columns, the numbers at the end of the last", () => {
    show();
    const first = screen.getAllByTestId("research-section")[0];
    const paragraphs = [...first.querySelectorAll("p")];
    expect(paragraphs).toHaveLength(2);
    expect(paragraphs[1].textContent).toBe("Other authorities meet in the Financial Stability Committee, which the Minister of Finance chairs and to which the Central Bank and the Deposit Guarantee Fund belong.11 The committee is a place to coordinate; the decision to open a resolution stays with the Central Bank under the law.1, 11");
    const tables = screen.getAllByRole("table");
    expect(tables.map((t) => [...t.querySelectorAll("thead th")].map((h) => h.textContent))).toEqual([["Question", "Answer"], ["Tool", "What happens", "Limit in the law"], ["From", "Share of risk-weighted assets"]]);
    expect([...tables[0].querySelectorAll("tbody tr:nth-child(5) > *")].map((c) => c.textContent)).toEqual(["Loss-absorbing funds", "18% from January 2027, 22% from January 2029, systemic banks only3"]);
  });

  it("the sources: one list with readable titles as links, never an address to read", () => {
    show();
    const list = within(screen.getByTestId("research-sources"));
    expect(list.getAllByRole("listitem")).toHaveLength(16);
    expect(list.getAllByRole("link").map((a) => [a.textContent, a.getAttribute("href"), a.getAttribute("target"), a.getAttribute("rel")])).toEqual(BODY.sources.map((s: Json) => [s.title, s.address, "_blank", "noopener noreferrer"]));
    expect(list.getAllByRole("listitem")[0].textContent).toBe("1Law on the Recovery and Resolution of Banks, consolidated textOfficial · 1 July 2026");
    expect(document.body.textContent).not.toMatch(/https?:|www\./);
  });

  it("without In short and At a glance their boxes are not there", () => {
    show({ ...BODY, in_short: [], glance: [] });
    expect(screen.queryByTestId("research-in-short")).toBeNull();
    expect(screen.queryByTestId("research-glance")).toBeNull();
    expect(screen.getAllByTestId("research-section")).toHaveLength(BODY.sections.length);
  });

  it("stored markup is text, and only a whole https address is a link", () => {
    const X = '<img src=x onerror="window.__hit=1"><script>window.__hit=1</script>';
    const rests = { cites: [1], rests_on: ["s1"] };
    const { container } = show({
      form: 2, in_short: [{ text: `short ${X}`, ...rests }], glance: [{ question: `question ${X}`, answer: `answer ${X}`, ...rests }],
      sections: [{ heading: `heading ${X}`, blocks: [{ kind: "text", sentences: [{ text: `text ${X}`, ...rests }] }, { kind: "table", columns: [`column ${X}`, "b"], rows: [{ cells: [`cell ${X}`, "b"], ...rests }] }] }],
      evidence: { s1: [{ source: 1, article: `article ${X}`, text: `quote ${X}`, translation: `translation ${X}` }] },
      sources: [{ n: 1, title: `title ${X}`, publisher: "Press", date: `date ${X}`, address: "javascript:window.__hit=1" }], not_covered: `not covered ${X}`,
    });
    fireEvent.click(screen.getAllByRole("button", { name: "Source 1" })[0]);
    for (const words of ["short", "question", "answer", "heading", "text", "column", "cell", "article", "quote", "translation", "title", "date", "not covered"]) expect(container.textContent).toContain(`${words} ${X}`);
    expect(container.querySelectorAll("img, script, iframe, form")).toHaveLength(0);
    expect([...container.querySelectorAll("a")].map((a) => a.getAttribute("href"))).toEqual(["/regulatory/research", "#in-short", "#at-a-glance", "#section-1", "#sources"]);
  });
});

describe("a number in the text", () => {
  const numbers = (part: string) => within(screen.getByTestId(part)).getAllByRole("button");
  const panels = () => screen.queryAllByTestId("research-source-panel");
  const tap = (el: Element) => { fireEvent.pointerDown(el); fireEvent.click(el); }; // as a finger or a mouse does

  it("is a button that opens the document, the article, the quotation and its translation, and the link; again closes it", () => {
    show();
    const [both, one] = numbers("research-in-short");
    expect([both.textContent, both.getAttribute("aria-label")], "two sources are one group and one button").toEqual(["1, 2", "Sources 1, 2"]);
    expect([one.tagName, one.textContent, one.getAttribute("aria-label"), one.getAttribute("aria-expanded")]).toEqual(["BUTTON", "1", "Source 1", "false"]);
    expect(panels()).toHaveLength(0);
    fireEvent.click(one);
    expect(one.getAttribute("aria-expanded")).toBe("true");
    expect(panels()[0].textContent).toMatch(/^1 Law on the Recovery and Resolution of Banks, consolidated textArticle 18[\s\S]*Unofficial translation by AI: [\s\S]*Open the document$/);
    tap(both);
    expect(panels()).toHaveLength(1);
    const panel = within(panels()[0]);
    expect(panels()[0].textContent).toContain("Article 4La Banque centrale de Meridia est l’autorité de résolution. Elle exerce cette fonction par un comité de résolution distinct des services de surveillance."
      + "Unofficial translation by AI: The Central Bank of Meridia is the resolution authority. It performs this function through a resolution board that is separate from the supervisory departments.Open the document");
    expect(panels()[0].textContent, "the second source stands under it").toContain("2 Organic Law on the Central Bank of Meridia");
    expect(panel.getAllByRole("link").map((a) => a.getAttribute("href"))).toEqual([BODY.sources[0].address, BODY.sources[1].address]);
    expect(panels()[0].closest("p, li"), "it stands in the text, so it may hold no block").not.toBeNull();
    expect(panels()[0].querySelectorAll("p, div, blockquote")).toHaveLength(0);
    fireEvent.click(both);
    expect(panels()).toHaveLength(0);
  });

  it("closing it leaves the page whole where the browser's scrollIntoView answers with a promise (Chrome of 2026)", () => {
    const scroll = vi.fn(() => Promise.resolve());
    Element.prototype.scrollIntoView = scroll as unknown as Element["scrollIntoView"];
    try {
      show();
      const [one] = numbers("research-in-short");
      fireEvent.click(one);
      fireEvent.click(one);
      expect(scroll).toHaveBeenCalledOnce();
      expect(panels()).toHaveLength(0);
      expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Meridia — Resolution");
    } finally {
      delete (Element.prototype as Partial<Element>).scrollIntoView;
    }
  });

  it("an English quotation has no translation; two passages of one document stand in one panel", () => {
    show();
    const imf = screen.getByText(/judged a staff of nine/).closest("p > span")!.querySelector("button")!;
    fireEvent.click(imf);
    expect(within(panels()[0]).queryByTestId("research-translation")).toBeNull();
    fireEvent.click(imf);
    fireEvent.click(screen.getByText(/A bank enters resolution when/, { selector: "p > span" }).querySelector("button")!);
    expect(within(panels()[0]).getAllByTestId("research-original")).toHaveLength(2);
    expect(panels()[0].textContent).toMatch(/Article 18.*Article 19/);
  });

  it("one is open at a time; Escape gives the focus back, a tap outside and the keyboard moving on close it", () => {
    show();
    const [one, two] = numbers("research-in-short");
    tap(one);
    tap(two);
    expect(panels()).toHaveLength(1);
    expect([one, two].map((b) => b.getAttribute("aria-expanded"))).toEqual(["false", "true"]);
    fireEvent.keyDown(document.body, { key: "a" });
    expect(panels()).toHaveLength(1);
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(panels()).toHaveLength(0);
    expect(document.activeElement).toBe(two);

    fireEvent.click(one);
    fireEvent.pointerDown(panels()[0]);
    expect(panels(), "a tap inside keeps it open").toHaveLength(1);
    fireEvent.pointerDown(document.body);
    expect(panels()).toHaveLength(0);

    fireEvent.click(one);
    fireEvent.focusIn(within(panels()[0]).getAllByRole("link")[1]);
    expect(panels(), "the keyboard reaches its link").toHaveLength(1);
    const other = numbers("research-glance")[0];
    fireEvent.focusIn(other);
    fireEvent.click(other);
    expect(panels()).toHaveLength(1);
    expect(other.getAttribute("aria-expanded")).toBe("true");
  });
});

describe("a stored body is read strictly", () => {
  it("the sample is read whole; a body that is none, or of another form, is no report", () => {
    expect(parseReportBody(BODY)!.sections).toHaveLength(8);
    for (const raw of [null, 7, "x", [], {}, { form: 2 }, FIRST_FORM, { ...BODY, form: 1 }, { ...BODY, form: "2" }, { ...BODY, form: 3 }]) expect(parseReportBody(raw)).toBeNull();
  });

  // Each would show a sentence without its proof, a source nobody can check, or a page of any size.
  it.each<[string, (string | number)[], unknown]>([
    ["a number without its source", ["in_short", 0, "cites"], [1, 99]],
    ["a number that no quotation of the sentence stands behind", ["in_short", 1, "cites"], [2]],
    ["a source that is behind the sentence but not named", ["in_short", 0, "cites"], [1]],
    ["the same number twice", ["in_short", 1, "cites"], [1, 1]],
    ["numbers that are no list", ["in_short", 0, "cites"], 1],
    ["no numbers", ["in_short", 0, "cites"], []],
    ["a statement without evidence", ["in_short", 0, "rests_on"], ["s1", "s404"]],
    ["a statement that is a word every object carries", ["in_short", 0, "rests_on"], ["constructor"]],
    ["nothing it rests on", ["glance", 0, "rests_on"], []],
    ["no word on what it rests on", ["sections", 0, "blocks", 0, "sentences", 0, "rests_on"], undefined],
    ["evidence without a quotation", ["evidence", "s1"], []],
    ["a quotation without its text", ["evidence", "s1", 0, "text"], " "],
    ["a quotation of a source that is not there", ["evidence", "s1", 0, "source"], 99],
    ["a translation that is no text", ["evidence", "s1", 0, "translation"], 5],
    ["no evidence at all", ["evidence"], undefined],
    ["a source without a title", ["sources", 0, "title"], ""],
    ["a source without an address", ["sources", 0, "address"], null],
    ["a source of an unknown kind", ["sources", 0, "publisher"], "Trusted"],
    ["two sources with one number", ["sources", 1, "n"], 1],
    ["an empty sentence", ["in_short", 0, "text"], ""],
    ["a sentence far too long", ["in_short", 0, "text"], "x".repeat(1001)],
    ["more sentences than a run can store", ["in_short"], Array(11).fill(BODY.in_short[0])],
    ["sections that are no list", ["sections"], null],
    ["a section without a block", ["sections", 0, "blocks"], []],
    ["a block of an unknown kind", ["sections", 0, "blocks", 0, "kind"], "html"],
    ["a paragraph without a sentence", ["sections", 0, "blocks", 0, "sentences"], []],
    ["a row with a cell too few", ["sections", 2, "blocks", 1, "rows", 0, "cells"], ["a", "b"]],
    ["a table of one column", ["sections", 2, "blocks", 1, "columns"], ["a"]],
    ["a glance that is no list", ["glance"], null],
    ["a last sentence that is none", ["not_covered"], ["x"]],
  ])("%s refuses it whole", (_what, path, to) => {
    expect(parseReportBody(changed(path, to))).toBeNull();
  });

  it("an address that is no whole https address keeps its title, without a link", () => {
    for (const address of ["http://plain.example/", "javascript:alert(1)", "www.bank.example"]) {
      show(changed(["sources", 0, "address"], address));
      const first = within(screen.getByTestId("research-sources")).getAllByRole("listitem")[0];
      expect([first.querySelectorAll("a").length, first.textContent]).toEqual([0, expect.stringContaining("Law on the Recovery")]);
      cleanup();
    }
  });

  it("a quotation comes once, however many sentences rest on it", () => {
    const { passages } = parseReportBody(BODY)!;
    expect(passages).toHaveLength(31);
    expect(new Set(passages.map((p) => p.text)).size).toBe(31);
  });
});

describe("the list", () => {
  const request = parseRequest(ASKED)!;
  const made = { created_at: "2026-12-26T12:00:00Z", status: "ok" };
  const refused = { id: 3, status: "refused", reason: "plan_limit" };
  const at = (id: string, more: object = {}) => ({ ...request, id, ...more });

  it("finished reports only: the flag, the country, the topic, the first sentence and the day, and the whole card opens it", () => {
    render(<ResearchList entries={[entryOf(at("d"), undefined), entryOf(at("c", { country: "the United Kingdom" }), { id: 7, ...made, ...BODY }), entryOf(at("b"), refused), entryOf(at("a"), { id: 1, ...made, ...BODY })]} />);
    const cards = screen.getAllByTestId("issue-card");
    expect(cards.map((c) => c.textContent)).toEqual([`the United KingdomResolution${BODY.in_short[0].text}December 26, 2026`, `MeridiaResolution${BODY.in_short[0].text}December 26, 2026`]);
    expect(cards.map((c) => c.getAttribute("href"))).toEqual(["/regulatory/research/7", "/regulatory/research/1"]);
    expect(cards.map((c) => c.querySelector("img")?.getAttribute("src") ?? null), "a country without a flag has none").toEqual(["/flags/gb.svg", null]);
    expect(within(screen.getByTestId("research-list")).queryAllByRole("button"), "Delete is inside the report").toHaveLength(0);
  });

  it("what did not finish is one closed line with its reasons and Delete; the newest attempt is not in it, for it stands on top", () => {
    render(<ResearchList entries={[entryOf(at("e"), refused), entryOf(at("d"), undefined), entryOf(at("c"), refused), entryOf(at("b"), { id: 2, ...made, form: null })]} />);
    const fold = screen.getByTestId("research-fold");
    expect([fold.tagName, fold.hasAttribute("open"), fold.querySelector("summary")!.textContent]).toEqual(["DETAILS", false, "2 earlier attempts did not finish, 1 earlier report is no longer shown"]);
    expect([...fold.querySelectorAll("li > p:nth-child(2)")].map((p) => p.textContent)).toEqual([
      "The work stopped before the report was ready. December 25, 2026", `${REFUSALS.plan_limit} December 25, 2026`, "Made with the first form of the report, which is no longer shown. December 25, 2026",
    ]);
    expect(fold.querySelectorAll("button")).toHaveLength(3);
    expect(fold.querySelector("summary svg"), "a sign that it opens").not.toBeNull();
    expect(document.body.textContent, "no request's id in words").not.toContain("Request");
    cleanup();
    render(<ResearchList entries={[entryOf(at("e"), refused), entryOf(at("d"), undefined)]} />);
    expect(screen.getByTestId("research-fold").querySelector("summary")!.textContent).toBe("1 earlier attempt did not finish");
    cleanup();
    render(<ResearchList entries={[entryOf(at("e"), refused)]} />);
    expect(screen.queryByTestId("research-fold")).toBeNull();
    cleanup();
    render(<ResearchList entries={[entryOf(at("b"), { id: 2, ...made, form: null })]} />);
    expect(screen.getByTestId("research-fold").querySelector("summary")!.textContent, "the newest one of the first form too").toBe("1 earlier report is no longer shown");
  });

  it("a stored report that does not hold says so and opens nothing", () => {
    expect(entryOf(request, { id: 3, status: "ok", ...BODY, evidence: {} })).toMatchObject({ outcome: "failed", href: null, reason: "A report was written, but it cannot be shown." });
    expect(entryOf(request, { id: 3, status: "ok", form: 3 })).toMatchObject({ outcome: "failed", href: null });
    expect(entryOf(request, { id: 3, status: "ok", ...BODY, in_short: [] })).toMatchObject({ outcome: "finished", href: "/regulatory/research/3", point: null });
    expect(entryOf(request, { id: 3, status: "refused", reason: "constructor" }).reason).toBe("The work stopped before the report was ready.");
  });

  it("no report yet, and a list that could not be read, are two plain sentences", () => {
    render(<ResearchList entries={[]} />);
    expect(screen.getByTestId("research-empty").textContent).toBe("Your reports will appear here.");
    cleanup();
    render(<ResearchList entries={null} />);
    expect(screen.getByTestId("research-empty").textContent).toBe("No report can be shown: the stored reports could not be read.");
  });

  it("every reason a run can store has its plain sentence, and there is no other; the usage limit is named", () => {
    expect(Object.keys(REFUSALS).sort()).toEqual(Object.keys(FORM.refusals).sort());
    for (const words of Object.values(REFUSALS)) expect(words).toMatch(/^[A-Z][^_]{20,110}\.$/);
    expect(REFUSALS.plan_limit).toContain("The plan's usage limit was reached");
  });

  it("a read that fails or throws is no list and no report, never an error's text", async () => {
    const answering = (end: () => Promise<unknown>) => {
      const query: Record<string, unknown> = { then: (ok: (v: unknown) => unknown, no: (e: unknown) => unknown) => end().then(ok, no) };
      for (const step of ["select", "order", "limit", "eq"]) query[step] = () => query;
      return { schema: () => ({ from: () => query }) } as unknown as SupabaseClient;
    };
    for (const end of [() => Promise.resolve({ data: null, error: { message: "relation does not exist" } }), () => Promise.reject(new Error("network"))]) {
      expect(await loadEntries(answering(end))).toBeNull();
      expect(await loadReport(answering(end), 1)).toBeNull();
    }
    expect(await loadEntries(answering(() => Promise.resolve({ data: [], error: null })))).toEqual([]);
  });
});

describe("what the form may ask (AC-2502)", () => {
  const good = { country: " Georgia ", topic: "aml", focus: "" };

  it("one topic field: a name of the list in any case is stored by its code, anything else in the owner's own words", () => {
    expect(readRequest(good)).toEqual({ mode: "overview", language: "en", country: "Georgia", topic: "aml", own_topic: null, focus: null, standards: [] });
    for (const [code, name] of Object.entries(TOPICS)) for (const typed of [name, name.toUpperCase(), ` ${name.toLowerCase()} `]) expect(readRequest({ ...good, topic: typed })).toMatchObject({ topic: code, own_topic: null });
    for (const own of ["Shadow banks", "Crypto custody", "deposit-insurance", "constructor"]) expect(readRequest({ ...good, topic: ` ${own} ` })).toMatchObject({ topic: null, own_topic: own });
    expect(Object.keys(TOPICS)).toEqual(["resolution", "supervision", "deposit-insurance", "emergency-liquidity", "crypto", "payments", "aml"]);
  });

  it("What interests me most: for a listed topic and for own words, on one line; empty is none", () => {
    for (const topic of [{}, { topic: "Shadow banks" }]) {
      expect(readRequest({ ...good, ...topic, focus: "  Who pays into the fund?\nHow large is it? " })).toMatchObject({ focus: "Who pays into the fund? How large is it?" });
      for (const focus of ["", " \n ", undefined, null, 5]) expect(readRequest({ ...good, ...topic, focus })).toMatchObject({ focus: null });
      expect(readRequest({ ...good, ...topic, focus: "x".repeat(400) })).toMatchObject({ focus: "x".repeat(400) });
      expect(readRequest({ ...good, ...topic, focus: "x".repeat(401) })).toEqual({ error: '"What interests me most" may have at most 400 characters.' });
      expect(readRequest({ ...good, ...topic, focus: "a\u0000b" })).toEqual({ error: "The text holds a character that cannot be stored. Write it on one line." });
    }
    // the database's own limit is the same
    expect(readFileSync(join(WEB, "..", "supabase", "migrations", "20261228003000_spec0025_research_focus.sql"), "utf8")).toContain(`length(focus) <= ${FOCUS_MAX}`);
  });

  it("a bad field is refused with a plain sentence", () => {
    const said = (change: object) => (readRequest({ ...good, ...change }) as { error?: string }).error;
    expect(said({ country: "  " })).toBe("Name a country.");
    expect(said({ country: "A" })).toContain("2 to 100");
    expect(said({ country: "A".repeat(101) })).toContain("2 to 100");
    expect(said({ country: "A\nB" })).toContain("one line");
    for (const topic of ["", "  ", undefined, 5]) expect(said({ topic })).toBe("Write a topic, or choose one from the list.");
    expect(said({ topic: "x".repeat(301) })).toBe("The topic may have at most 300 characters.");
    expect(said({ topic: "x".repeat(300) })).toBeUndefined();
    expect(said({ topic: "a\nb" })).toContain("one line");
    for (const more of [{ mode: "comparison" }, { mode: "overview" }, { language: "ka" }, { own_topic: "x" }]) expect(said(more), "nobody is asked for these").toBe("The request could not be read.");
    for (const raw of [null, "x", [], 5]) expect((readRequest(raw) as { error: string }).error).toBe("The request could not be read.");
  });
});
