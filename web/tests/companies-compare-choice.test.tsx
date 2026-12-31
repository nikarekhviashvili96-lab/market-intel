// The search field of Compare (the owner's order of 2026-12-30; SPEC-0026 REQ-2614): his own companies before a letter is typed and first after it,
// what a press asks of the server, and where it leads. In a browser: e2e/companies-compare.spec.ts.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import CompareChoice from "@/app/companies/compare/CompareChoice";
import type { CompanySuggestion } from "@/lib/companies/ask";

const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

const site = (symbol: string, name: string, comparison = false): CompanySuggestion => ({ source: "list", symbol, name, exchange: null, site: { href: `/companies/${symbol}`, ticker: symbol, comparison } });
const MINE = [site("ZZTOOL", "Invented Tools"), site("ZZMILL", "Invented Mills"), site("ZZLOSS", "Outlet Stores")];
const NEW: CompanySuggestion = { source: "sec", symbol: "ZZ-N", name: "INVENTED NEW", exchange: "NYSE", site: null };
let known: CompanySuggestion[];
let answer: { status: number; body: object };
let sent: unknown[];
const box = () => screen.getByRole("combobox") as HTMLInputElement;
const rows = () => screen.queryAllByRole("option").map((row) => row.getAttribute("data-symbol"));
const pass = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const show = (chosen: string[], left: number | null = null) => render(<CompareChoice chosen={chosen} tail="&angle=debt&period=year" mine={MINE} most={4} left={left} />);

beforeEach(() => {
  vi.useFakeTimers();
  [known, answer, sent] = [[], { status: 202, body: { started: true } }, []];
  router.push.mockReset();
  router.refresh.mockReset();
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    if (!url.startsWith("/api/companies/add")) return Response.json({ ok: true, suggestions: known });
    sent.push(JSON.parse(String(init?.body)));
    return Response.json(answer.body, { status: answer.status });
  }));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("choosing", () => {
  it("his companies stand there before a letter is typed, without those chosen; again after a choice, though the cursor never left", async () => {
    const { rerender } = show(["ZZTOOL"]);
    fireEvent.focus(box());
    expect(rows()).toEqual(["ZZMILL", "ZZLOSS"]);
    await act(async () => { fireEvent.click(screen.getAllByRole("option")[0]); });
    expect(router.push).toHaveBeenCalledWith("/companies/compare?companies=ZZTOOL,ZZMILL&angle=debt&period=year");
    expect([sent, rows()]).toEqual([[], []]);
    rerender(<CompareChoice chosen={["ZZTOOL", "ZZMILL"]} tail="" mine={MINE} most={4} left={null} />);
    fireEvent.click(box());
    expect(rows()).toEqual(["ZZLOSS"]);
  });
  it("typed: his that match come first, each once, then the others of the SEC's list", async () => {
    known = [NEW, { ...MINE[1], source: "sec" }];
    show(["ZZTOOL"]);
    fireEvent.change(box(), { target: { value: "inven" } });
    await pass(400);
    expect(rows()).toEqual(["ZZMILL", "ZZ-N"]);
  });
  it("one that is not on the site is asked for, for a comparison only, and then stands in the address", async () => {
    known = [NEW];
    show(["ZZTOOL"]);
    fireEvent.change(box(), { target: { value: "zz.n" } });
    await pass(400);
    await act(async () => { fireEvent.keyDown(box(), { key: "Enter" }); });
    expect(sent).toEqual([{ ticker: "ZZ-N", comparison: true }]);
    expect(router.push).toHaveBeenCalledWith("/companies/compare?companies=ZZTOOL,ZZ-N&angle=debt&period=year");
  });
  it("one read for a comparison before is only opened; a refusal and one that is chosen already are said, and lead nowhere", async () => {
    known = [site("ZZREAD", "INVENTED READ", true)];
    show(["ZZTOOL"]);
    fireEvent.change(box(), { target: { value: "zzread" } });
    await pass(400);
    await act(async () => { fireEvent.keyDown(box(), { key: "Enter" }); });
    expect([sent.length, router.push.mock.calls.length]).toEqual([0, 1]);
    answer = { status: 429, body: { error: "Enough for today." } };
    known = [NEW];
    for (const [typed, said] of [["zz-n", "Enough for today."], ["ZZTOOL", "ZZTOOL is chosen already."]]) {
      if (typed === "ZZTOOL") known = [MINE[0]];
      fireEvent.change(box(), { target: { value: typed } });
      await pass(400);
      await act(async () => { fireEvent.keyDown(box(), { key: "Enter" }); });
      expect([screen.getByTestId("compare-said").textContent, screen.getByTestId("compare-said").getAttribute("role")]).toEqual([said, "alert"]);
    }
    expect(router.push).toHaveBeenCalledTimes(1);
  });
  it("while one is on its way the page looks again by itself, and stops at the moment the server named", async () => {
    show(["ZZTOOL", "ZZ-N"], 40_000);
    await pass(31_000);
    expect(router.refresh).toHaveBeenCalledTimes(2);
    await pass(300_000);
    expect(router.refresh).toHaveBeenCalledTimes(3);
  });
});
