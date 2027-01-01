// PLAN-0017 T6 (SPEC-0026 REQ-2609 to REQ-2611; AC-2610 to AC-2612): the playbooks on a company's page, on the INVENTED company of
// tests/fixtures/companies-sample.json, and the owner's choice. The files themselves are checked by tests/test_companies_playbooks.py.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({ role: "owner" as string | null, user: "owner-id" as string | null, kind: "ordinary" as string | null, refusal: null as { code: string } | null, rows: [] as unknown[], asked: [] as string[], refreshed: 0 }));
vi.mock("next/cache", () => ({ refresh: () => void db.refreshed++ }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: db.user ? { id: db.user } : null } }) },
    schema: () => ({
      rpc: async () => ({ data: db.role, error: null }),
      from: (table: string) => (db.asked.push(table), {
        select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: db.kind ? { kind: db.kind } : null, error: null }) }) }),
        insert: async (row: unknown) => (db.refusal ? { error: db.refusal } : (db.rows.push([table, row]), { error: null })),
      }),
    }),
  }),
}));

import { chooseIndustry } from "@/app/companies/actions";
import CompanyView from "@/app/companies/CompanyView";
import { IndustryBlock, IndustryNotes, PlaybookText } from "@/app/companies/Industry";
import { companiesTables } from "@/e2e/companies-sample";
import type { IndustryRow, Stored } from "@/lib/companies/load";
import { calculated, isDraft, OUTSIDE, parseChoice, playbookOf, PLAYBOOKS, referenceOf, refused, sentence, type Playbook } from "@/lib/companies/playbooks";
import { buildShown } from "@/lib/companies/periods";
import { buildPage, LINE_ORDER } from "@/lib/companies/view";
import { percent } from "@/lib/companies/words";

const ROOT = path.resolve(__dirname, "../..");
const text = (...names: string[]) => readFileSync(path.join(ROOT, ...names), "utf8");
const tables = companiesTables();
const COMPANY = tables.company_list.find((c) => c.ticker === "ZZTOOL")! as unknown as Stored["company"];
const of = (name: string) => tables[name].filter((row) => row.company_id === COMPANY.id);

function tool(industry: Partial<IndustryRow> | null = {}): Stored {
  const rests = new Map<number, number[]>();
  for (const { measure_id, figure_id } of of("measure_figures") as { measure_id: number; figure_id: number }[]) rests.set(measure_id, [...(rests.get(measure_id) ?? []), figure_id]);
  return structuredClone({
    company: COMPANY, rests, reading: null, documents: of("documents"), figures: of("figures_current"), checks: of("checks_current"), measures: of("measures_current"),
    definitions: tables.measure_definitions, lines: tables.lines, industry: industry && { ...of("industries_current")[0], ...industry },
  }) as unknown as Stored;
}
const parsed = (node: React.ReactNode) => new DOMParser().parseFromString(renderToStaticMarkup(node), "text/html");
/** The part "Industry" alone: the whole page is drawn once, for the company as it is stored. */
const shown = (stored: Stored) => parsed(<IndustryBlock page={buildPage(stored)} />);
const doc = parsed(<CompanyView page={buildShown(tool(), "year").page} />);
const part = (doc: Document, id: string) => doc.querySelector(`[data-testid="${id}"]`);
const words = (doc: Document, id: string) => part(doc, id)!.textContent!;

describe("the site's copy of the playbooks", () => {
  it("is the same as ingest/companies, file for file: copy a changed file to web/lib/companies", () => {
    const names = readdirSync(path.join(ROOT, "ingest/companies/playbooks")).sort();
    expect(names).toHaveLength(5);
    expect(readdirSync(path.join(ROOT, "web/lib/companies/playbooks")).sort()).toEqual(names);
    for (const name of names) expect(text("web/lib/companies/playbooks", name) === text("ingest/companies/playbooks", name), name).toBe(true);
    expect(text("web/lib/companies/industries.json") === text("ingest/companies/industries.json")).toBe(true);
    expect(PLAYBOOKS.map((book) => `${book.playbook}.json`).sort()).toEqual(names);
  });
  it("holds no level: the page has no place for one yet, and must get it when the owner gives the first", () => {
    for (const book of PLAYBOOKS) for (const measure of book.measures) {
      expect(measure, `${book.playbook}: ${measure.id}`).not.toHaveProperty("levels");
      expect(measure.no_level, `${book.playbook}: ${measure.id}`).toMatch(/^no level: /);
    }
  });
});

describe("the sentence, word for word as Python writes it", () => {
  const cases = JSON.parse(text("tests/fixtures/companies_sentences.json")) as { about: string; form: string; points: [number, string | null][]; reference: string; sentence: string | null }[];
  it("there are cases", () => expect(cases.length).toBeGreaterThanOrEqual(7));
  it.each(cases.map((one) => [one.about, one] as const))("%s", (_, one) => {
    expect(sentence(one.form, one.points, one.reference)).toBe(one.sentence);
    // and from the numbers the database hands over
    expect(sentence(one.form, one.points.map(([year, value]) => [year, value === null ? null : Number(value)] as const), one.reference)).toBe(one.sentence);
  });
  it("a half is rounded up from the decimal itself, in a cell as in a sentence", () => {
    expect([0.1005, 0.0285, 0.1995, -0.1005, -0.0004, 12.5].map(percent)).toEqual(["10.1%", "2.9%", "20.0%", "−10.1%", "0.0%", "1,250.0%"]);
  });
  it.each(["The share is cheap.", "It is undervalued.", "The price fell.", "It stands at 12× earnings.", "It is at 12 times.", "EV/EBITDA fell.", "It earned $5 million.", "It is within the range.", "It stands above others.", "A normal year.", "A good year.", "One should wait.", "One. Two.", "No end"])("refuses: %s", (one) => expect(refused(one)).toBe(true));
  it.each(["Margin was 40.0% in fiscal 2025.", "The group “Telecom. Equipment” was 1.0%."])("lets through: %s", (one) => expect(refused(one)).toBe(false));
  it("every form of every playbook gives a sentence", () => {
    for (const book of PLAYBOOKS) for (const measure of calculated(book)) {
      expect(sentence(measure.sentence!, [[2024, 0.1], [2025, -1]]), measure.id).toMatch(/^[A-Z].*−100\.0%.* fiscal 2025, down from 10\.0% in fiscal 2024\.$/);
    }
  });
});

describe("the published figure beside a company", () => {
  const share = playbookOf("software")!.measures.find((m) => m.id === "share_based_pay_share")!;
  it("only of the groups of its own industry code; else the reason", () => {
    expect(referenceOf("7372", share)).toEqual({ text: "for comparison: the total of the US group “Software (System & Application)” was 7.8% (January 2026)", none: "" });
    expect(referenceOf("7370", share).text).toBe("for comparison: the totals of the 3 US groups “Software (Entertainment)”, “Software (Internet)” and “Software (System & Application)” ran from 7.5% to 14.9% (January 2026)");
    for (const code of ["7371", "3490", "9999", "100"]) expect(referenceOf(code, share), code).toEqual({ text: "", none: OUTSIDE });
    expect(referenceOf("7372", playbookOf("software")!.measures[0])).toEqual({ text: "", none: "no reference: no published figure found that is counted as ours is" });
  });
  it("the reason is Python's", () => expect(text("ingest/companies/industries.py")).toContain(OUTSIDE.replace("no reference: ", "{playbooks.NO_REFERENCE}")));
});

describe("the industry on the page", () => {
  it("the playbook, and that it is proposed and why (AC-2612)", () => {
    expect(words(doc, "industry-which")).toBe("Industrials and aerospacedraftProposed from the SEC’s industry code, because the SEC lists the company under industry code 3490 (valves and other metal products), which fits the playbook “Industrials and aerospace”.");
    // the owner's wish of 2026-12-31: behind "More detail", first there, and his own choice with it
    const folds = [...doc.querySelectorAll('[data-testid="more"] details')];
    expect(folds.map((fold) => fold.contains(part(doc, "industry")))).toEqual(folds.map((_, i) => i === 0));
    expect(part(doc, "industry")!.textContent).toContain("Change");
  });
  it("each measure with its values, its kind, its mark and its sentence (AC-2610)", () => {
    const table = doc.querySelector('table[aria-label="Industry: Industrials and aerospace"]')!;
    const rows = [...table.querySelectorAll("[data-row]")];
    // customer advances have no figure in any year: the row stands only under "More detail", with its reason
    expect(rows.map((r) => r.getAttribute("data-row"))).toEqual(["inventory_share", "capital_expenditure_to_depreciation", "research_share"]);
    expect(doc.querySelector('table[aria-label="All measures"] [data-row="customer_advances_share"]')!.textContent).toContain("not reported by the company");
    // by hand from the sample: inventory 1,700 of 10,240 and 1,610 of 9,180 (1,290 of 7,810 in 2022); spending 565 of 420 and 530 of 398
    // (425 of 332); research 173 of 10,240 and 162 of 9,180 (129 of 7,810)
    expect(rows.map((r) => [...r.querySelectorAll("[data-value]")].map((cell) => cell.textContent))).toEqual([["16.6%", "17.5%"], ["134.5%", "133.2%"], ["1.7%", "1.8%"]]);
    expect([...table.querySelectorAll("[data-under]")].map((cell) => cell.textContent)).toEqual([
      "Inventory equalled 16.6% of a year's revenue at the end of fiscal 2026, up from 16.5% in fiscal 2022; for comparison: the total of the US group “Machinery” was 16.6% (January 2026). Calculated from the filings draft",
      "Spending on buildings and equipment equalled 134.5% of depreciation and amortisation in fiscal 2026, up from 128.0% in fiscal 2022. Calculated from the filings draft",
      "Research and development took 1.7% of revenue in fiscal 2026, the same as in fiscal 2022; for comparison: the total of the US group “Machinery” was 2.0% (January 2026). Calculated from the filings draft",
    ]);
  });
  it("under them once: no level, why there is no comparison, and the source of each comparison with its link and day", () => {
    const notes = part(doc, "industry-notes")!;
    expect([...notes.querySelectorAll("p")].map((p) => p.textContent).slice(0, -1), "and the mark").toEqual([
      "No level: no source gives one, and the owner has set none.",
      "No reference: no published figure found that is counted as ours is. This holds for: Customer advances as a share of revenue; Capital expenditure as a share of depreciation.",
      "The comparison for Inventory as a share of revenue was read on Dec 29, 2026: Aswath Damodaran, New York University, Stern School of Business: data by US industry group",
      "The comparison for Research and development as a share of revenue was read on Dec 29, 2026: Aswath Damodaran, New York University, Stern School of Business: data by US industry group",
    ]);
    expect([...notes.querySelectorAll("a")].map((a) => a.getAttribute("href"))).toEqual(["wcdata", "margin"].map((name) => `https://pages.stern.nyu.edu/~adamodar/New_Home_Page/datafile/${name}.html`));
  });
  it("no word and no colour of a verdict", () => {
    const block = part(doc, "industry")!;
    const own = [...block.querySelectorAll("[data-under], [data-testid=industry-which], [data-testid=industry-notes]")].map((el) => el.textContent).join(" ");
    expect(own.replace(/“[^”]*”/g, "")).not.toMatch(/\b(within|below|above|normal|good|weak|typical|average|better|worse|strong|poor)\b/i);
    expect(block.innerHTML).not.toMatch(/\b(text|bg)-(up|down)/);
  });
  it("a playbook that does not fit, one nobody proposed, and the owner's own choice", () => {
    const none = shown(tool({ playbook: "none", reason: "The SEC lists the company under industry code 4911, which none of the five playbooks fits." }));
    expect(words(none, "industry-which")).toBe("No playbook fitsThe SEC lists the company under industry code 4911, which none of the five playbooks fits.");
    for (const id of ["industry-notes", "draft"]) expect(part(none, id), id).toBeNull();
    expect(words(shown(tool(null)), "industry-which")).toContain("None has been proposed yet");
    const his = shown(tool({ playbook: "retail", reason: null, created_by: "x" }));
    expect(words(his, "industry-which")).toBe("RetaildraftIndustry chosen by you.");
    expect(parsed(<IndustryNotes industry={buildPage(tool({ playbook: "retail", reason: null, created_by: "x" })).industry} />).body.textContent, "his playbook is not that of the industry code").toContain("the industry code does not place the company");
    expect(words(shown(tool({ playbook: "none", reason: null, created_by: "x" })), "industry-which")).toBe("No playbook fitsIndustry chosen by you.");
  });
  it("the head says “No playbook fits” when that is stored or chosen, and “No industry yet” only when nothing is (C9)", () => {
    const head = (industry: Partial<IndustryRow> | null) => words(parsed(<CompanyView page={buildShown(tool(industry), "year").page} />), "head-industry");
    expect(head({ playbook: "none", reason: null, created_by: "x" })).toBe("No playbook fits");
    expect(head({ playbook: "none", reason: "The SEC lists the company under industry code 4911, which none of the five playbooks fits." })).toBe("No playbook fits");
    expect(head(null)).toBe("No industry yet");
  });
  it("two playbooks: a measure of both stands once, under the first (REQ-2611)", () => {
    const page = buildPage(tool({ second_playbook: "retail" }));
    const [first, second] = page.industry.books.map((one) => one.measures.map(({ row }) => row.id));
    expect(first).toContain("inventory_share");
    expect(second).toEqual(["gross_margin", "inventory_against_revenue", "operating_lease_cost_share", "capital_expenditure_share"]);
    expect(words(shown(tool({ second_playbook: "retail" })), "industry-which")).toContain("and Retail");
  });
  it("a measure newer than the last reading says so, and its sentence is not made up", () => {
    const stored = tool();
    stored.measures = stored.measures.filter((m) => m.measure_id !== "research_share");
    const found = buildPage(stored).industry.books[0].measures.find(({ row }) => row.id === "research_share")!;
    expect([found.row.cells[0].reason, found.sentence]).toEqual(["not calculated yet", null]);
  });
});

describe("draft (AC-2611)", () => {
  it("stands beside the title, every measure, the notes and the playbook to read", () => {
    for (const place of doc.querySelectorAll('[data-under], [data-testid="industry-which"], [data-testid="industry-notes"], [data-testid="playbook"] header')) expect(place.querySelector('[data-testid="draft"]'), place.textContent!).not.toBeNull();
    expect(doc.querySelectorAll('[data-testid="draft"]')).toHaveLength(7);
  });
  it("goes with the owner's word on the file, and only with it", () => {
    expect(PLAYBOOKS.map(isDraft)).toEqual(PLAYBOOKS.map((book) => book.read_by_owner === undefined));
    const read = { ...playbookOf("retail")!, status: "final", read_by_owner: "2027-01-10" };
    const html = renderToStaticMarkup(<PlaybookText book={read} labels={new Map()} />);
    expect(html).not.toContain("draft");
    expect(html).toContain("Read by you on Jan 10, 2027.");
  });
  it.each(PLAYBOOKS.map((book) => [book.title, book] as const))("the whole of it can be read: %s", (_, book: Playbook) => {
    const markup = parsed(<PlaybookText book={book} labels={new Map()} />);
    expect(markup.body.textContent).toContain(book.companies);
    const measures = [...markup.querySelectorAll('[data-testid="playbook-measure"]')];
    expect(measures).toHaveLength(book.measures.length);
    book.measures.forEach((measure, i) => {
      const said = measures[i].textContent!;
      for (const field of [measure.formula, measure.comes_from, measure.misleads, measure.next, measure.waits ?? "", ...(measure.reference?.groups.flatMap((one) => [`“${one.group}”`, one.cell]) ?? [])]) expect(said, measure.id).toContain(field);
      expect(said).not.toMatch(/[{}]|undefined/);
    });
  });
});

it("what a value was worked out from stands in the order of our lines, not in that of storage", () => {
  const stored = tool();
  for (const [measure, figures] of stored.rests) stored.rests.set(measure, [...figures].reverse());
  const page = buildPage(stored);
  const names = LINE_ORDER.map((id) => String(tables.lines.find((line) => line.id === id)!.name));
  let several = 0;
  for (const row of page.more.measures) for (const { from } of row.details) {
    const places = from.map(([line]) => names.indexOf(line.replace(/ \([A-Z][a-z]{2} \d.*\)$/, "")));
    expect(places, row.id).toEqual([...places].sort((a, b) => a - b));
    if (new Set(places).size > 1) several++;
  }
  expect(several).toBeGreaterThan(50);
  expect(page.more.measures, "whatever the storage gives").toEqual(buildPage(tool()).more.measures);
});

describe("the owner's choice", () => {
  beforeEach(() => Object.assign(db, { role: "owner", user: "owner-id", kind: "ordinary", refusal: null, rows: [], asked: [], refreshed: 0 }));
  it("is stored in his name, and the page is read again", async () => {
    expect(await chooseIndustry(COMPANY.id, "retail", "software")).toEqual({ ok: true });
    expect(await chooseIndustry(COMPANY.id, "none", null)).toEqual({ ok: true });
    expect(db.rows).toEqual([["industries", { company_id: COMPANY.id, created_by: "owner-id", playbook: "retail", second_playbook: "software" }], ["industries", { company_id: COMPANY.id, created_by: "owner-id", playbook: "none", second_playbook: null }]]);
    expect(db.refreshed).toBe(2);
  });
  it.each([["a viewer", { role: "viewer" }], ["an account without a role", { role: null }], ["nobody signed in", { user: null }]])("%s writes nothing and reads no company", async (_, who) => {
    Object.assign(db, who);
    expect(await chooseIndustry(COMPANY.id, "retail", null)).toEqual({ ok: false, message: "Not saved: only the site's owner can do this." });
    expect([db.rows, db.asked, db.refreshed]).toEqual([[], [], 0]);
  });
  it("the database's own refusal is said", async () => {
    db.refusal = { code: "42501" };
    expect(await chooseIndustry(COMPANY.id, "retail", null)).toMatchObject({ ok: false });
    expect(db.refreshed).toBe(0);
  });
  it("a value outside the list, or a bank, is refused", async () => {
    for (const [company, playbook, second] of [[COMPANY.id, "../software", null], [COMPANY.id, "banks", null], [COMPANY.id, "retail", "retail"], [COMPANY.id, "none", "retail"], [COMPANY.id, "retail", "none"], ["x", "retail", null]] as const) {
      expect(await chooseIndustry(company, playbook, second), `${playbook}, ${second}`).toMatchObject({ ok: false, message: expect.stringContaining("not one of the list") });
    }
    db.kind = "financial";
    expect(await chooseIndustry(COMPANY.id, "retail", null)).toMatchObject({ ok: false });
    expect(db.rows).toEqual([]);
    expect(parseChoice({ playbook: "retail" }, null)).toBeNull();
  });
});
