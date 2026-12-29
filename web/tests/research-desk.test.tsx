// The top of Regulatory → Research in the browser (the owner's order of 2026-12-29; PLAN-0016, deviations): when the card
// asks again by itself, what stands there after an answer, and Delete on an attempt that failed. And the list of a report's
// sections: which one is marked. The server's side: research-generate.test.ts; whole pages: e2e/research.spec.ts.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() })); // one object, as Next's own
vi.mock("next/navigation", () => ({ useRouter: () => router }));
import ResearchDesk from "@/app/components/research/ResearchDesk";
import SectionList from "@/app/components/research/SectionList";
import type { ResearchState } from "@/lib/research-live";

const NOW = "2026-12-28T12:00:00Z";
const FORM: ResearchState = { now: { kind: "form" }, refusal: null, nextAt: null, usual: 45, asked: true };
const RUNNING: ResearchState = { ...FORM, now: { kind: "running", title: "Georgia — Resolution", since: NOW, stage: "reading" }, refusal: "Another report is being made." };
const READY: ResearchState = { ...FORM, now: { kind: "ready", title: "Georgia — Resolution", href: "/regulatory/research/4" } };
const FAILED: ResearchState = { ...FORM, now: { kind: "failed", request: "r-1", title: "Georgia — Resolution", reason: "Why." } };

let state: ResearchState | null; // null: the site does not answer
let press: Response; // to a start or a delete
let looks: number;
const visible = (yes: boolean) => vi.spyOn(document, "visibilityState", "get").mockReturnValue(yes ? "visible" : "hidden");
const pass = (seconds: number) => act(() => vi.advanceTimersByTimeAsync(seconds * 1000));
/** The page as it opens: the first look is made at once. */
async function open(first: ResearchState) {
  state = first;
  render(<ResearchDesk initial={first} />);
  await pass(1);
  looks = 0;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(NOW));
  visible(true);
  router.refresh.mockClear();
  vi.stubGlobal("fetch", vi.fn(async (address: string) => {
    if (address !== "/api/research/state") return press.clone();
    looks++;
    if (!state) throw new Error("network");
    return Response.json(state);
  }));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("the page asks again by itself", () => {
  it("every 20 seconds while a report is made, and turns to ready without a touch", async () => {
    await open(RUNNING);
    await pass(18);
    expect(looks).toBe(0);
    await pass(2);
    expect(looks).toBe(1);
    await pass(40);
    expect(looks).toBe(3);
    state = READY;
    await pass(20);
    expect(screen.getByTestId("research-ready").textContent).toContain("Your report is ready.");
    expect(screen.queryByTestId("research-running")).toBeNull();
    expect(router.refresh, "the list under it is read again").toHaveBeenCalledOnce();
  });

  it("every two minutes behind another tab; back in view, at once and then every 20 seconds", async () => {
    visible(false);
    await open(RUNNING);
    await pass(118);
    expect(looks).toBe(0);
    await pass(2);
    expect(looks).toBe(1);
    visible(true);
    await act(async () => { document.dispatchEvent(new Event("visibilitychange")); });
    expect(looks).toBe(2);
    await pass(21);
    expect(looks).toBe(3);
  });

  it("never while the form stands there and nothing is held", async () => {
    await open(FORM);
    await pass(3600);
    expect(looks).toBe(0);
  });

  it("every 20 seconds while something that has no known end holds the next start", async () => {
    await open({ ...READY, refusal: "The last run is just finishing." });
    state = READY;
    await pass(20);
    expect(looks).toBe(1);
    expect((screen.getByRole("button", { name: "Start research" }) as HTMLButtonElement).disabled).toBe(false);
    await pass(600);
    expect(looks).toBe(1);
  });

  it("a held start is asked for after its moment; past it, or with a clock that runs ahead, at the usual pace", async () => {
    await open({ ...FORM, refusal: "The next can start at 16:10.", nextAt: "2026-12-28T12:10:00Z" });
    await pass(10 * 60);
    expect(looks, "not before the moment").toBe(0);
    await pass(5);
    expect(looks).toBe(1);
    state = null; // the look fails, the moment lies behind
    await pass(60);
    expect(looks, "every 20 seconds, not every 5").toBe(4);
  });
});

describe("a press and a delete", () => {
  const again = () => act(async () => { fireEvent.click(screen.getByRole("button", { name: "Try again" })); });

  it("a press refused while its request stays stored: the reason stands on the card that takes the form's place", async () => {
    await open(FAILED);
    press = Response.json({ error: "Nothing was started." }, { status: 502 });
    state = RUNNING;
    await again();
    expect(screen.getByTestId("research-note").textContent).toBe("Nothing was started.");
  });

  it("a look that was under way when the press was made does not take the new card away", async () => {
    await open(FAILED);
    let late: (answer: Response) => void = () => {};
    vi.stubGlobal("fetch", vi.fn((address: string) => (address === "/api/research/state" ? new Promise<Response>((done) => { late = done; }) : Promise.resolve(Response.json({ started: true }, { status: 202 })))));
    act(() => { document.dispatchEvent(new Event("visibilitychange")); });
    await again();
    await act(async () => late(Response.json(FAILED)));
    expect(screen.getByTestId("research-running")).toBeTruthy();
  });

  it("the failed attempt: Delete is asked for once more, and then the form stands alone", async () => {
    await open(FAILED);
    const card = screen.getByTestId("research-failed");
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(card.textContent).toContain("Delete this attempt? This cannot be undone.");
    press = Response.json({ deleted: true });
    state = FORM;
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Delete attempt" })); });
    expect(screen.queryByTestId("research-failed")).toBeNull();
    expect(screen.getByTestId("research-form")).toBeTruthy();
    expect(router.refresh).toHaveBeenCalled();
  });
});

describe("the section that is marked", () => {
  const PARTS = ["one", "two", "sources"].map((id) => ({ id, label: id }));
  const marked = () => document.querySelector('[aria-current="location"]')!.textContent;
  /** A page of 1000 px whose sections begin at 200, 500 and 800, in a window of the given height. */
  function page(height: number) {
    const PLACE: Record<string, number> = { one: 200, two: 500, sources: 800 };
    vi.stubGlobal("innerHeight", height);
    vi.spyOn(document.documentElement, "scrollHeight", "get").mockReturnValue(1000);
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) { return { top: (PLACE[this.id] ?? 0) - window.scrollY } as DOMRect; });
    render(<>{PARTS.map((p) => <section key={p.id} id={p.id} />)}<SectionList parts={PARTS} /></>);
  }
  /** As the browser does: never past the end, and no word of it when nothing moves. */
  function to(y: number) {
    const next = Math.min(y, Math.max(0, 1000 - window.innerHeight));
    if (next === window.scrollY) return;
    vi.stubGlobal("scrollY", next);
    act(() => { window.dispatchEvent(new Event("scroll")); });
  }
  const jump = (id: string, y: number) => { fireEvent.click(screen.getByRole("link", { name: id })); to(y); };

  it("follows the reader, and is the first one again at the title", () => {
    page(400);
    expect(marked()).toBe("one");
    to(400);
    expect(marked()).toBe("two");
    to(0);
    expect(marked()).toBe("one");
  });

  it("at the page's end it is the last one, though its heading cannot come up to the line", () => {
    page(700);
    to(290);
    expect(marked()).toBe("one");
    to(300);
    expect(marked()).toBe("sources");
  });

  it("a jump marks the section jumped to, at the page's end and on a page that cannot scroll", () => {
    page(700);
    jump("two", 404);
    expect(marked()).toBe("two");
    jump("sources", 704);
    expect(marked()).toBe("sources");
    to(100);
    to(300);
    expect(marked(), "scrolled there by hand").toBe("sources");
    cleanup();
    vi.stubGlobal("scrollY", 0);
    page(1200);
    expect(marked()).toBe("one");
    jump("sources", 704);
    expect(marked()).toBe("sources");
  });
});
