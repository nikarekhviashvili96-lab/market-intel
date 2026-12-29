// PLAN-0017 T9 (SPEC-0026 REQ-2625, AC-2625): the box on the list of companies — what one press sends, the line under it, and when the
// list is read again by itself — and the sentences the server makes of the stored rows. The server's side of a press: companies-add.test.ts.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const router = vi.hoisted(() => ({ refresh: vi.fn() })); // one object, as Next's own
vi.mock("next/navigation", () => ({ useRouter: () => router }));
import AddCompany from "@/app/companies/AddCompany";
import { BAD_TICKER, type Said } from "@/lib/companies/ask";
import { listRows, saidOf } from "@/lib/companies/list";
import type { CompanyRow, Listed, Reading } from "@/lib/companies/load";

const NOW = new Date("2026-12-29T18:00:00Z");
const WAITS: Said = { text: "ZZNEW waits.", link: null, bad: false, left: 60_000 };
const DONE: Said = { text: "ZZNEW is on the site.", link: { href: "/companies/ZZNEW", name: "Invented New Company" }, bad: false, left: null };
let answer: Response;
let sent: [string, RequestInit][];
const line = () => screen.getByTestId("add-said");
const pass = (seconds: number) => act(() => vi.advanceTimersByTimeAsync(seconds * 1000));
async function press(ticker: string) {
  fireEvent.change(screen.getByRole("textbox", { name: "Ticker" }), { target: { value: ticker } });
  await act(async () => { fireEvent.submit(screen.getByTestId("add-company")); });
  await pass(0);
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  router.refresh.mockClear();
  sent = [];
  answer = Response.json({ started: true }, { status: 202 });
  vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
  vi.stubGlobal("fetch", vi.fn(async (address: string, init: RequestInit) => { sent.push([address, init]); return answer.clone(); }));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("one press", () => {
  it("sends the ticker alone, empties the box and has the list read again", async () => {
    render(<AddCompany said={null} />);
    expect(line().textContent).toContain("A US company by its ticker, at most ten new ones a day.");
    await press(" msft ");
    expect(sent.map(([address, init]) => [address, init.method, init.body])).toEqual([["/api/companies/add", "POST", '{"ticker":"MSFT"}']]);
    expect((screen.getByRole("textbox") as HTMLInputElement).value).toBe("");
    expect(router.refresh).toHaveBeenCalledOnce();
  });

  it("what is no ticker is said at once and sends nothing; the sentence goes with the next letter", async () => {
    render(<AddCompany said={null} />);
    await press("not a ticker");
    expect([line().textContent, line().getAttribute("role"), sent.length]).toEqual([BAD_TICKER, "alert", 0]);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Z" } });
    expect(line().getAttribute("role")).toBe("status");
  });

  it("a refusal keeps what was typed; one that is there already comes with its link, not as an error", async () => {
    render(<AddCompany said={null} />);
    answer = Response.json({ error: "Why not." }, { status: 429 });
    await press("ZZNEW");
    expect([line().textContent, line().getAttribute("role")]).toEqual(["Why not.", "alert"]);
    expect((screen.getByRole("textbox") as HTMLInputElement).value).toBe("ZZNEW");
    answer = Response.json({ error: "ZZTOOL is already on the site.", link: { href: "/companies/ZZTOOL", name: "Invented Tools Company" } }, { status: 409 });
    await press("ZZTOOL");
    expect([line().textContent, line().getAttribute("role")]).toEqual(["ZZTOOL is already on the site. Open Invented Tools Company", "status"]);
    expect(screen.getByRole("link").getAttribute("href")).toBe("/companies/ZZTOOL");
    expect(router.refresh, "nothing was stored").not.toHaveBeenCalled();
  });

  it("a start GitHub refused stays said while the company waits, and gives way to its answer", async () => {
    const { rerender } = render(<AddCompany said={null} />);
    answer = Response.json({ error: "GitHub did not accept the start.", stored: true }, { status: 502 });
    await press("ZZNEW");
    expect(router.refresh, "the wish is stored, so the list shows it").toHaveBeenCalledOnce();
    rerender(<AddCompany said={WAITS} />);
    expect(line().textContent).toBe("GitHub did not accept the start.");
    rerender(<AddCompany said={DONE} />);
    expect(line().textContent).toBe("ZZNEW is on the site. Open Invented New Company");
  });
});

describe("the list looks again by itself", () => {
  it("every 15 seconds while a company is on its way, once more after the last moment, and then no more", async () => {
    render(<AddCompany said={WAITS} />);
    await pass(14);
    expect(router.refresh).not.toHaveBeenCalled();
    await pass(1);
    expect(router.refresh).toHaveBeenCalledTimes(1);
    await pass(600);
    expect(router.refresh).toHaveBeenCalledTimes(5);
    expect(sent, "it only reads the page again").toEqual([]);
  });

  it("not behind another tab, but at once when it comes back", async () => {
    const seen = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    render(<AddCompany said={WAITS} />);
    await pass(45);
    expect(router.refresh).not.toHaveBeenCalled();
    seen.mockReturnValue("visible");
    act(() => { document.dispatchEvent(new Event("visibilitychange")); });
    expect(router.refresh).toHaveBeenCalledOnce();
  });

  it("never when nothing is on its way, nor after the answer came", async () => {
    const { rerender } = render(<AddCompany said={null} />);
    await pass(60);
    rerender(<AddCompany said={WAITS} />);
    rerender(<AddCompany said={DONE} />);
    await pass(60);
    expect(router.refresh).not.toHaveBeenCalled();
  });
});

describe("the sentence of the company asked for last", () => {
  const company = (more: Partial<CompanyRow> = {}): CompanyRow => ({ id: "c-1", name: "Invented New Company", ticker: "ZZNEW", year_end_month: 12, kind: "ordinary", financial_kind: null, accounting_rules: "us_gaap", latest_filed: null, ...more });
  const listed = (minutesAgo: number, reading: Partial<Reading> | null = null, about = company()): Listed => ({
    companies: [about],
    industries: [],
    wishes: [{ id: "w-2", ticker: "ZZNEW", created_at: new Date(NOW.getTime() - minutesAgo * 60_000).toISOString() }, { id: "w-1", ticker: "ZZOLD", created_at: "2026-12-29T16:01:00Z" }],
    readings: reading ? [{ addition_id: "w-2", company_id: null, ended_at: NOW.toISOString(), outcome: "stored", detail: "Why.", ...reading }] : [],
  });
  const LINK = { href: "/companies/ZZNEW", name: "Invented New Company" };

  it("while it waits: for 15 minutes, with the time that is left; after them, that no answer came", () => {
    expect(saidOf(listed(5), NOW)).toEqual({ text: "ZZNEW is asked for and waits to be read. This list looks again by itself for 15 minutes; you can leave the page.", link: null, bad: false, left: 10 * 60_000 });
    expect(saidOf(listed(15), NOW)).toEqual({ text: "No answer about ZZNEW came within 15 minutes: the reading did not start, or it failed. Add it again to start a new one.", link: null, bad: true, left: null });
    const row = (minutesAgo: number) => listRows({ ...listed(minutesAgo), companies: [] }, NOW)[0];
    expect(row(14)).toMatchObject({ name: "ZZNEW", state: "Asked for, waiting to be read", note: null });
    expect(row(15)).toMatchObject({ state: "No answer came", note: "The reading did not start, or it failed before it reached this company. Add it again to start a new one." });
  });

  it.each<[string, Partial<Reading>, Partial<CompanyRow>, string, object | null, boolean]>([
    ["stored", { company_id: "c-1" }, {}, "ZZNEW is on the site.", LINK, false],
    ["a bank", { company_id: "c-1" }, { kind: "financial", financial_kind: "bank" }, "ZZNEW is on the list with its name only. Banks, insurers and other financial companies come later, with a method of their own.", LINK, false],
    ["other accounting rules", { company_id: "c-1" }, { accounting_rules: "ifrs" }, "ZZNEW is on the list with its name only. Companies that do not report under US accounting rules come later.", LINK, false],
    ["there under another ticker", { company_id: "c-1", outcome: "already on the site" }, { ticker: "ZZOTHER" }, "ZZNEW is already on the site.", { ...LINK, href: "/companies/ZZOTHER" }, false],
    ["unknown", { outcome: "unknown ticker" }, {}, "The SEC’s list has no company with the ticker ZZNEW. Nothing was added.", null, true],
    ["the day's limit", { outcome: "day limit reached" }, {}, "Ten new companies a day is the limit, and today’s were used up before ZZNEW was read. Add it again after midnight.", null, true],
    ["failed", { outcome: "failed" }, {}, "ZZNEW could not be read. The list says why; add it again to try once more.", null, true],
    ["the SEC silent", { outcome: "could not be refreshed" }, {}, "ZZNEW could not be read. The list says why; add it again to try once more.", null, true],
  ])("%s", (_, reading, about, text, link, bad) => {
    expect(saidOf(listed(3, reading, company(about)), NOW)).toEqual({ text, link, bad, left: null });
  });

  it("an hour after the press, or when nothing was ever asked for, nothing is said", () => {
    expect(saidOf(listed(60), NOW)).toBeNull();
    expect(saidOf({ companies: [], industries: [], wishes: [], readings: [] }, NOW)).toBeNull();
  });
});
