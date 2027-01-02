// @vitest-environment jsdom
// The lab keeps what "Generate" gave and what is saved under a name (SPEC-0028 REQ-2846, REQ-2856, AC-2843; PLAN-0019 T9b): when it asks the server, and what it says
// of each answer. The server's side is tests/companies-kept-valuations.test.ts. INVENTED company, the real engine's answer.
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Lab from "../app/companies/lab/Lab";
import { EXCEL_PATH } from "../lib/companies/excel-ask";
import { KEPT_PATH, type Kept } from "../lib/companies/saved-valuations";
import { LAB_PARTS, VALUATION_PATH } from "../lib/companies/valuation";
import { forPage } from "../lib/companies/valuation-service";

const WHOLE = (JSON.parse(readFileSync(path.resolve(__dirname, "fixtures/valuation-lab-sample.json"), "utf8")) as { whole: object }).whole;
const COMPANY = "00000000-0000-4000-8000-0000d0000001";
const PRINT = "a".repeat(64);
const KEPT: Kept = { is: "kept", id: "00000000-0000-4000-8000-000000000001", on: "2026-03-02", again: false, named: { is: "none" } };
type Sent = { company: string; mine: object; lab: string[]; methods?: string[]; print?: string; name?: string };

let asked: Sent[];
let kept: Sent[];
let answers: (Kept | { status: number; error: string } | "nothing")[];
let figures: object | null;
let files: Record<string, unknown>[];
let file: () => Response;
beforeEach(() => {
  asked = [];
  kept = [];
  answers = [];
  figures = forPage(WHOLE);
  files = [];
  file = () => new Response("PK", { headers: { "Content-Disposition": 'attachment; filename="Forge-Works-valuation-2026-03-02.xlsx"' } });
  window.history.replaceState(null, "", "/companies/ZZFORG/valuation?growth_base=12"); // the sample's own question
  vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener: () => {}, removeEventListener: () => {} }));
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal("fetch", vi.fn(async (to: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body)) as Sent;
    if (to === VALUATION_PATH) {
      asked.push(body);
      return figures ? Response.json(figures, { headers: { "x-valuation-print": PRINT } }) : Response.json({ error: "the calculation did not answer" }, { status: 502 });
    }
    if (to === EXCEL_PATH) {
      files.push(JSON.parse(String(init.body)));
      return file();
    }
    expect(to).toBe(KEPT_PATH);
    kept.push(body);
    const answer = answers.shift() ?? KEPT;
    if (answer === "nothing") throw new TypeError("network");
    return "status" in answer ? Response.json({ error: answer.error }, { status: answer.status }) : Response.json(answer);
  }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

const open = () => render(<Lab company={COMPANY} name="Forge Works (invented)" ticker={null} bank={false} confirmed={false} version={null} />);
const ready = () => waitFor(() => expect(screen.getByTestId("lab").dataset.phase).toBe("ready"));
const line = () => screen.findByTestId("lab-kept");
const said = async () => within(await line()).getByRole("status").textContent;
async function generate() {
  open();
  fireEvent.click(screen.getByTestId("lab-start"));
  await ready();
}
/** The first slider of the rail (WACC) to another value. */
async function move(to: string) {
  const field = document.querySelector<HTMLInputElement>('[data-testid="lab"] input[type=range]')!;
  const before = asked.length;
  fireEvent.change(field, { target: { value: to } });
  await waitFor(() => expect(asked.length).toBeGreaterThan(before));
  await ready();
}
async function save(name: string) {
  if (!screen.queryByTestId("lab-save")) fireEvent.click(screen.getByTestId("lab-save-open"));
  const form = screen.getByTestId("lab-save");
  fireEvent.change(within(form).getByLabelText("Name"), { target: { value: name } });
  fireEvent.submit(form);
  return form;
}

describe("\"Generate\"", () => {
  it("opening the lab keeps nothing; one \"Generate\" asks once, with the inputs, the methods and the print, and no figure", async () => {
    open();
    expect([asked, kept]).toEqual([[], []]);
    cleanup();
    await generate();
    expect(await said()).toBe("Kept on Mar 2, 2026.");
    expect(kept).toEqual([{ company: COMPANY, mine: { base: { growth: "12" } }, lab: [...LAB_PARTS], methods: ["dcf", "economic_profit", "implied"], print: PRINT }]);
  });
  it("a slider's move keeps nothing and says so; what is not on the page as it was kept is not called kept", async () => {
    await generate();
    await line();
    await move("9");
    expect(await said()).toBe("Not kept: you changed it. \u201cSave my case\u201d keeps it.");
    expect(kept).toHaveLength(1);
  });
  it("a second \"Generate\" asks again", async () => {
    await generate();
    await line();
    fireEvent.click(screen.getByTestId("lab-generate-again"));
    fireEvent.click(screen.getByTestId("lab-start"));
    await waitFor(() => expect(kept).toHaveLength(2));
  });
  it("a \"Generate\" that fails asks for nothing and says nothing of keeping; \"Try again\" that succeeds is kept", async () => {
    const good = figures;
    figures = null;
    open();
    fireEvent.click(screen.getByTestId("lab-start"));
    await screen.findByTestId("lab-failed");
    expect(kept).toEqual([]);
    expect(screen.queryByTestId("lab-kept")).toBeNull();
    figures = good;
    fireEvent.click(within(screen.getByTestId("lab-failed")).getByRole("button"));
    expect(await said()).toBe("Kept on Mar 2, 2026.");
    expect(kept).toHaveLength(1);
  });
  it("the tables are not there: the lab is as it was, with no word and no button of keeping", async () => {
    answers = [{ is: "off" }];
    await generate();
    await waitFor(() => expect(kept).toHaveLength(1));
    await move("9");
    expect(screen.queryByTestId("lab-kept")).toBeNull();
    expect(document.body.textContent).not.toMatch(/save my case|not kept|be kept|kept (on|already)/i);
    expect(screen.getByTestId("lab-strip")).toBeTruthy();
  });
  it.each<[string, Kept | { status: number; error: string } | "nothing", string]>([
    ["kept already", { ...KEPT, again: true }, "Already kept on Mar 2, 2026; no second one was made."],
    ["the database refused", { is: "not kept", why: "the database has no room left" }, "This valuation could not be kept: the database has no room left."],
    ["the calculation did not come twice", { status: 502, error: "the calculation did not answer" }, "This valuation could not be kept: the calculation did not answer."],
    ["no answer", "nothing", "No answer came, so it is not known whether this valuation was kept. \u201cSave my case\u201d asks again; nothing is kept twice."],
  ])("%s: the valuation stays on the screen, and the line says it", async (_, answer, words) => {
    answers = [answer];
    await generate();
    expect(await said()).toBe(words);
    expect(screen.getByTestId("lab-strip")).toBeTruthy();
  });
});

describe("\"Save my case\"", () => {
  it("sends the name with what is on the screen now, and the line names it, as text", async () => {
    await generate();
    await line();
    await move("9");
    answers = [{ ...KEPT, named: { is: "added", name: "<b>Mine</b>" } }];
    await save("  <b>Mine</b> ");
    await waitFor(async () => expect(await said()).toBe("Kept on Mar 2, 2026 as \u201c<b>Mine</b>\u201d."));
    expect(kept[1]).toEqual({ ...asked.at(-1)!, methods: kept[0].methods, print: PRINT, name: "<b>Mine</b>" });
    expect(kept[1].mine).not.toEqual(kept[0].mine);
    expect(screen.queryByTestId("lab-save")).toBeNull();
  });
  it("without a name nothing is asked, and the form says what it needs", async () => {
    await generate();
    await line();
    const form = await save("   ");
    expect(within(form).getByRole("alert").textContent).toBe("Not kept: give it a name of one line, 1 to 60 characters.");
    expect(kept).toHaveLength(1);
  });
  it("only the result was kept: the line says both, one in each sentence", async () => {
    await generate();
    await line();
    answers = [{ ...KEPT, again: true, named: { is: "failed", why: "the database did not answer" } }];
    await save("Mine");
    await waitFor(async () => expect(await said()).toBe("Already kept on Mar 2, 2026; no second one was made.The valuation is kept, but not its name: the database did not answer. \u201cSave my case\u201d tries the name again."));
  });
  it("nothing was kept: the reason stands in the form with the name, and what was kept before is still said", async () => {
    await generate();
    await line();
    answers = [{ is: "not kept", why: "the database did not take one of its values" }];
    const form = await save("Mine");
    expect((await within(form).findByRole("alert")).textContent).toBe("This valuation could not be kept: the database did not take one of its values.");
    expect(within(form).getByLabelText<HTMLInputElement>("Name").value).toBe("Mine");
    expect(await said()).toBe("Kept on Mar 2, 2026.");
  });
});

describe("\"Save as Excel\"", () => {
  const button = () => screen.getByTestId("save-excel");
  let saved: string[];
  beforeEach(() => {
    saved = [];
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: () => "blob:x", revokeObjectURL: () => {} }));
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) { saved.push(this.download); });
  });
  afterEach(() => void vi.restoreAllMocks());

  it("stands beside \"Save as PDF\" in the same form, and saves the kept valuation under the name the server gave", async () => {
    await generate();
    await line();
    await waitFor(() => expect(button().dataset.kept).toBe((KEPT as { id: string }).id)); // before that it saves the same figures by their print
    const pdf = screen.getByRole("button", { name: "Save as PDF" });
    expect(pdf.nextElementSibling).toBe(button());
    expect(button().textContent).toBe("Save as Excel");
    for (const one of pdf.className.split(" ")) expect(button().className.split(" ")).toContain(one);
    fireEvent.click(button());
    await waitFor(() => expect(saved).toEqual(["Forge-Works-valuation-2026-03-02.xlsx"]));
    expect(files).toEqual([{ company: COMPANY, mine: {}, kept: (KEPT as { id: string }).id }]);
  });
  it("after a slider it saves what stands on the screen, known by its print, and not the kept one", async () => {
    await generate();
    await line();
    await move("9");
    fireEvent.click(button());
    await waitFor(() => expect(saved).toHaveLength(1));
    expect(files).toEqual([{ company: COMPANY, mine: asked.at(-1)!.mine, lab: LAB_PARTS, print: PRINT }]);
  });
  it("one press makes one file, and where there is none it says why", async () => {
    answers = [{ is: "off" }];
    await generate();
    await screen.findByTestId("save-excel");
    let give = () => {};
    const later = new Promise<void>((done) => (give = done));
    const answered = file;
    file = () => Response.json({ error: "the Excel file cannot carry years typed one by one" }, { status: 502 });
    const plain = globalThis.fetch;
    vi.stubGlobal("fetch", async (to: string, init: RequestInit) => (to === EXCEL_PATH && (await later), plain(to, init)));
    fireEvent.click(button());
    expect(button().textContent).toBe("Making the file\u2026");
    fireEvent.click(button());
    give();
    expect((await screen.findByTestId("save-excel-failed")).textContent).toBe("No Excel file was made: the Excel file cannot carry years typed one by one.");
    expect([files.length, saved.length, button().textContent]).toEqual([1, 0, "Save as Excel"]);
    file = answered;
    fireEvent.click(button());
    await waitFor(() => expect(saved).toHaveLength(1));
    expect(screen.queryByTestId("save-excel-failed")).toBeNull();
  });
});
