// The cash river moves by itself (SPEC-0028 REQ-2849; AC-2845; D-783 C): what holds without a browser. Where everything stands at a moment of the
// building and of a change of the year; and the component with a view, a clock and a printer made up here: it builds once, "Pause" stops all
// of it, and whatever ends a movement leaves the picture exactly as the server drew it. The eye's half is e2e/companies-cash-river.spec.ts.
import { readFileSync } from "node:fs";
import path from "node:path";
import { Activity } from "react";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import CashRiver from "@/app/companies/CashRiver";
import { forecastYears, type EngineYear } from "@/lib/companies/cash-river";
import { BUILD_MS, building, CHANGE_MS, changing, closed, countText, finished, onTheWay, roomFor, WAIT_MS } from "@/lib/companies/river-motion";

const NAMES = { revenue: "Revenue", profit: "Operating profit", tax: "Tax", reinvestment: "Reinvestment", free: "Free cash flow" };
const sample = (name: string) => forecastYears((JSON.parse(readFileSync(path.resolve(__dirname, `fixtures/${name}.json`), "utf8")) as { whole: { lab: { views: { cases: Record<string, { forecast: { years: EngineYear[] } }> } } } }).whole.lab.views.cases.base.forecast.years, NAMES);
const YEARS = sample("valuation-lab-sample");
const BELOW = sample("valuation-lab-negative-sample");
const [one, five] = [YEARS[0].picture!, YEARS[4].picture!];

describe("an amount on its way", () => {
  it("is written in the form of its exact text, and at the end it is that text", () => {
    expect(countText("5.71bn", 2.5)).toBe("2.50bn");
    expect(countText("$1,234.5", 1000.04)).toBe("$1,000.0");
    expect(countText("987", 1234.4)).toBe("1,234");
    expect(countText("\u2212121", 0)).toBe("\u22120");
    for (const text of ["5.71bn", "1,234", "0.10", "12345"]) expect(countText(text, Number(text.replace(/[^\d.]/g, "")))).toBe(text);
  });
  it("is the text itself where no single number stands", () => {
    for (const text of ["not given", "the flows that leave it, together", "1 of 2"]) expect(countText(text, 1)).toBe(text);
    expect(countText("5.71bn", null)).toBe("5.71bn");
  });
});

describe("the building", () => {
  const end = finished(one);
  const at = (t: number) => onTheWay(closed(end), end, building(end, t));
  it("takes two to three seconds, begins closed and ends as the finished picture, exactly", () => {
    expect(BUILD_MS).toBeGreaterThanOrEqual(2000);
    expect(BUILD_MS).toBeLessThanOrEqual(3000);
    for (const n of Object.values(at(0).nodes)) expect([n.h, n.seen, n.count?.value]).toEqual([0, 0, 0]);
    for (const l of Object.values(at(0).links)) expect([l.width, l.front]).toEqual([0, 0]);
    for (const years of [YEARS, BELOW]) for (const { picture } of years) {
      const whole = finished(picture!);
      expect(onTheWay(closed(whole), whole, building(whole, 1))).toEqual(whole);
    }
  });
  it("goes from left to right, revenue first, and never back or past the end", () => {
    const early = at(0.2);
    expect(early.nodes.revenue.h).toBeGreaterThan(0);
    expect(early.nodes.owners.h).toBe(0);
    expect(early.links["revenue-profit"].front).toBeGreaterThan(0);
    expect(early.links["free-owners"].front).toBe(0);
    let before = at(0);
    for (let t = 0.02; t <= 1; t += 0.02) {
      const now = at(t);
      for (const [id, l] of Object.entries(now.links)) {
        expect(l.width, id).toBeGreaterThanOrEqual(before.links[id].width);
        expect(l.width, id).toBeLessThanOrEqual(end.links[id].width);
      }
      for (const [id, r] of Object.entries(now.rows)) expect(r.share, id).toBeLessThanOrEqual(end.rows[id].share);
      before = now;
    }
  });
});

describe("a change of the year", () => {
  const [from, to] = [finished(one), finished(five)];
  it("goes from where the widths stand to the other year's own, exactly", () => {
    expect(onTheWay(from, to, changing(0)).links["revenue-profit"].width).toBe(from.links["revenue-profit"].width);
    const half = onTheWay(from, to, changing(0.5)).rows.profit.count!.value;
    expect(half).toBeCloseTo((from.rows.profit.count!.value + to.rows.profit.count!.value) / 2, 6);
    expect(onTheWay(from, to, changing(1))).toEqual(to);
    // from the middle of another movement as well
    expect(onTheWay(onTheWay(from, to, changing(0.3)), from, changing(1))).toEqual(from);
  });
  it("opens from nothing what the year before did not hold, and does not count across units", () => {
    const below = finished(BELOW.find((y) => y.picture!.nodes.some((n) => n.id === "pool"))!.picture!);
    const start = onTheWay(from, below, changing(0));
    expect([start.nodes.pool.h, start.nodes.pool.seen]).toEqual([0, 0]);
    expect(onTheWay(from, below, changing(1))).toEqual(below);
    const [mn, bn] = [structuredClone(one), structuredClone(one)];
    mn.nodes[0].text = "950mn";
    bn.nodes[0].text = "1.02bn";
    expect(onTheWay(finished(mn), finished(bn), changing(0.1)).nodes[mn.nodes[0].id].count!.value).toBe(1.02);
  });
  it("gives every year the same room", () => {
    expect(roomFor(BELOW)).toBe(Math.max(...BELOW.map((y) => y.picture!.height)));
    expect(roomFor([{ key: "a", head: "a", name: "a", picture: null, reason: "none" }])).toBe(0);
  });
});

describe("the river on the page", () => {
  let see: (ratio: number) => void;
  let [watched, left] = [0, 0];
  let asks: Record<string, { matches: boolean; calls: Set<() => void> }>;
  const query = (what: string) => (asks[what] ??= { matches: false, calls: new Set() });
  const turn = (what: string, on: boolean) => act(() => { query(what).matches = on; query(what).calls.forEach((call) => call()); });
  const LESS = "(prefers-reduced-motion: reduce)";
  const pass = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });
  const figure = (root: Element) => root.querySelector<HTMLElement>('[data-testid="cash-river"]')!;
  const motion = (root: Element) => figure(root).dataset.motion;
  const button = (root: Element, name: string) => root.querySelector<HTMLButtonElement>(`[data-testid="river-${name}"]`)!;
  /** What the server draws of a year, and what stands now: the same, character for character, whenever nothing moves. */
  const drawing = (root: Element) => ["river-wide", "river-upright"].map((id) => root.querySelector(`[data-testid="${id}"]`)!.outerHTML.replace(/ style=""/g, "").replace(/style="width: ?([^;"]+);?"/g, 'style="width: $1"')).join("\n");
  const served = (i: number) => {
    const html = document.createElement("div");
    html.innerHTML = renderToStaticMarkup(<CashRiver years={YEARS} what="Year" unit="" />);
    const other = document.createElement("div");
    // the year is chosen on a page where nothing can move
    const { container, unmount } = render(<CashRiver years={YEARS} what="Year" unit="" paper />, { container: document.body.appendChild(other) });
    fireEvent.click(container.querySelectorAll("[data-river-year]")[i]);
    const now = drawing(container);
    unmount();
    other.remove();
    if (i === YEARS.length - 1) expect(now).toBe(drawing(html));
    return now;
  };
  const LAST = YEARS.length - 1;
  const mount = () => {
    const main = document.body.appendChild(document.createElement("main"));
    return render(<CashRiver years={YEARS} what="Year" unit="" />, { container: main });
  };

  beforeEach(() => {
    asks = {};
    [watched, left] = [0, 0];
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "requestAnimationFrame", "cancelAnimationFrame", "performance"] });
    vi.stubGlobal("IntersectionObserver", class {
      constructor(call: (entries: object[]) => void) {
        see = (ratio) => act(() => call([{ isIntersecting: ratio > 0, intersectionRatio: ratio, intersectionRect: { height: 0 }, rootBounds: { height: 800 } }]));
      }
      observe() { watched += 1; }
      disconnect() { left += 1; }
    });
    vi.stubGlobal("matchMedia", (what: string) => ({
      get matches() { return query(what).matches; },
      addEventListener: (_: string, call: () => void) => query(what).calls.add(call),
      removeEventListener: (_: string, call: () => void) => query(what).calls.delete(call),
    }));
    vi.spyOn(Element.prototype, "getClientRects").mockReturnValue([{}] as unknown as DOMRectList);
  });
  afterEach(() => {
    cleanup();
    document.body.replaceChildren();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("stands finished out of view, builds once in view with the exact texts in the page all the while, and ends as the server drew it", () => {
    const exact = served(LAST);
    const { container } = mount();
    pass(5000);
    expect(drawing(container)).toBe(exact);
    expect(button(container, "pause").getAttribute("aria-disabled")).toBe("true");
    see(0.1);
    expect(motion(container)).toBe("wait");
    see(0.6);
    expect(motion(container)).toBe("build");
    expect(button(container, "pause").hasAttribute("aria-disabled")).toBe(false);
    pass(BUILD_MS / 2);
    expect(drawing(container)).not.toBe(exact);
    const amounts = [...container.querySelectorAll("[data-amount]")];
    expect(amounts.some((el) => el.hasAttribute("data-counting"))).toBe(true);
    // each amount in the page is the exact text, and the counted one is hidden from a screen reader
    expect(amounts.map((el) => el.textContent)).toEqual([...YEARS[LAST].picture!.nodes, ...YEARS[LAST].picture!.upright].map((n) => n.text));
    for (const over of container.querySelectorAll("[data-count]")) expect(over.closest("[aria-hidden=true]")).not.toBeNull();
    pass(BUILD_MS);
    expect(motion(container)).toBeUndefined();
    expect(drawing(container)).toBe(exact);
    expect(figure(container).classList.contains("river-run")).toBe(true);
    // away and back: the current stops and runs again, the building does not
    see(0);
    expect(figure(container).classList.contains("river-run")).toBe(false);
    see(1);
    expect(motion(container)).toBeUndefined();
    expect(figure(container).classList.contains("river-run")).toBe(true);
  });

  it("does not keep somebody waiting who stops with only its edge in view", () => {
    const { container } = mount();
    see(0.05);
    pass(WAIT_MS + 20);
    expect(motion(container)).toBe("build");
  });

  it("Pause stops the building, the current and the years, each time on the finished picture; Play goes on", () => {
    const { container } = mount();
    see(1);
    pass(BUILD_MS / 3);
    fireEvent.click(button(container, "pause"));
    expect(motion(container)).toBeUndefined();
    expect(drawing(container)).toBe(served(LAST));
    expect(figure(container).classList.contains("river-run")).toBe(false);
    fireEvent.click(button(container, "play"));
    expect(figure(container).dataset).toMatchObject({ playing: "yes", year: "y1", motion: "change" });
    pass(2600 + CHANGE_MS / 2);
    expect(figure(container).dataset).toMatchObject({ year: "y2", motion: "change" });
    fireEvent.click(button(container, "pause"));
    expect(figure(container).dataset.playing).toBe("no");
    expect(drawing(container)).toBe(served(1));
    pass(10_000);
    expect(figure(container).dataset.year).toBe("y2");
    // a year by hand while it is paused: at once, without a movement
    fireEvent.click(container.querySelectorAll("[data-river-year]")[4]);
    expect(motion(container)).toBeUndefined();
    expect(drawing(container)).toBe(served(4));
  });

  it("years pressed fast leave no wrong width and no wrong amount behind", () => {
    const { container } = mount();
    see(1);
    const years = container.querySelectorAll("[data-river-year]");
    for (const i of [3, 7, 0, 5, 2]) {
      fireEvent.click(years[i]);
      pass(130);
    }
    expect(motion(container)).toBe("change");
    pass(CHANGE_MS + 50);
    expect(motion(container)).toBeUndefined();
    expect(drawing(container)).toBe(served(2));
  });

  it("the years wait while the river is out of view", () => {
    const { container } = mount();
    see(1);
    pass(BUILD_MS + 50);
    fireEvent.click(button(container, "play"));
    see(0);
    pass(10_000);
    expect(figure(container).dataset.year).toBe("y1");
    see(1);
    pass(2700);
    expect(figure(container).dataset.year).toBe("y2");
  });

  it("less motion and paper: finished and still from the first moment, and in the middle of a movement too", () => {
    query(LESS).matches = true;
    const { container, unmount } = mount();
    see(1);
    expect(motion(container)).toBeUndefined();
    expect(drawing(container)).toBe(served(LAST));
    expect([button(container, "play").disabled, button(container, "pause").disabled]).toEqual([true, true]);
    unmount();
    query(LESS).matches = false;
    for (const stop of [() => turn(LESS, true), () => turn("print", true), () => act(() => { window.dispatchEvent(new Event("beforeprint")); })]) {
      const next = mount();
      see(1);
      pass(BUILD_MS / 2);
      expect(motion(next.container)).toBe("build");
      stop();
      expect(motion(next.container)).toBeUndefined();
      expect(drawing(next.container)).toBe(served(LAST));
      next.unmount();
      turn(LESS, false);
      turn("print", false);
    }
  });

  it("the river the lab draws for its document never moves in view, where the same river without `paper` does, and takes no building away from it", () => {
    const main = document.body.appendChild(document.createElement("main"));
    see = () => undefined;
    const sheet = render(<CashRiver years={YEARS} what="Year" unit="" paper />, { container: main });
    see(1);
    expect([watched, motion(main), figure(main).classList.contains("river-run")]).toEqual([0, undefined, false]);
    expect(button(main, "pause").getAttribute("aria-disabled")).toBe("true");
    act(() => { window.dispatchEvent(new Event("beforeprint")); });
    sheet.rerender(<CashRiver key="screen" years={YEARS} what="Year" unit="" />);
    see(1);
    expect([watched, motion(main), figure(main).classList.contains("river-run")]).toEqual([1, "build", true]);
  });

  it("printing before it came into view, or while it waits, leaves the building for later", () => {
    for (const before of [0, 0.1]) {
      const { container, unmount } = mount();
      see(before);
      turn("print", true);
      act(() => { window.dispatchEvent(new Event("beforeprint")); });
      pass(WAIT_MS + 50);
      expect(motion(container)).toBeUndefined();
      expect(drawing(container)).toBe(served(LAST));
      turn("print", false);
      see(0);
      see(1);
      expect(motion(container), String(before)).toBe("build");
      unmount();
    }
  });

  it("nothing moves and no year passes while the tab is hidden", () => {
    const tab = vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
    const hide = (hidden: boolean) => act(() => { tab.mockReturnValue(hidden ? "hidden" : "visible"); document.dispatchEvent(new Event("visibilitychange")); });
    const { container } = mount();
    see(1);
    pass(BUILD_MS / 2);
    hide(true);
    expect([motion(container), figure(container).classList.contains("river-run")]).toEqual([undefined, false]);
    expect(drawing(container)).toBe(served(LAST));
    hide(false);
    expect(figure(container).classList.contains("river-run")).toBe(true);
    fireEvent.click(button(container, "play"));
    hide(true);
    pass(10_000);
    expect(figure(container).dataset.year).toBe("y1");
  });

  it("stops watching the view when it goes away", () => {
    const { unmount } = mount();
    expect([watched, left]).toEqual([1, 0]);
    unmount();
    expect([watched, left]).toEqual([1, 1]);
  });

  it("a page that is left in the middle of a movement and comes back stands on the finished picture (Next keeps it hidden)", () => {
    const main = document.body.appendChild(document.createElement("main"));
    const page = (mode: "visible" | "hidden") => <Activity mode={mode}><CashRiver years={YEARS} what="Year" unit="" /></Activity>;
    const { rerender } = render(page("visible"), { container: main });
    see(1);
    pass(BUILD_MS / 2);
    expect(motion(main)).toBe("build");
    rerender(page("hidden"));
    expect(motion(main)).toBeUndefined();
    rerender(page("visible"));
    see(1);
    pass(50);
    expect(motion(main)).toBeUndefined();
    expect(drawing(main)).toBe(served(LAST));
    expect(main.querySelectorAll("[data-counting]")).toHaveLength(0);
    // and in the middle of a change of the year
    fireEvent.click(main.querySelectorAll("[data-river-year]")[2]);
    pass(CHANGE_MS / 2);
    rerender(page("hidden"));
    rerender(page("visible"));
    see(1);
    expect(drawing(main)).toBe(served(2));
  });

  it("Pause holds for the visit, over another case and a tab that was left, until Play is pressed", () => {
    const { container, rerender } = mount();
    see(1);
    fireEvent.click(button(container, "pause"));
    for (const next of ["bear", "bull"]) {
      if (next === "bull") rerender(<div />);
      rerender(<CashRiver key={next} years={YEARS} what="Year" unit="" />);
      see(1);
      pass(BUILD_MS);
      expect([motion(container), figure(container).classList.contains("river-run")], next).toEqual([undefined, false]);
      expect(drawing(container)).toBe(served(LAST));
    }
    fireEvent.click(button(container, "play"));
    expect(figure(container).classList.contains("river-run")).toBe(true);
    rerender(<CashRiver key="base" years={YEARS} what="Year" unit="" />);
    see(1);
    expect(figure(container).classList.contains("river-run")).toBe(true);
  });

  it("another answer with the same figures changes nothing; a tab that comes back does not build again", () => {
    const { container, rerender } = mount();
    see(1);
    pass(500);
    rerender(<CashRiver years={structuredClone(YEARS)} what="Year" unit="" />);
    expect(motion(container)).toBe("build");
    pass(BUILD_MS);
    rerender(<div />);
    rerender(<CashRiver years={YEARS} what="Year" unit="" />);
    see(1);
    expect(motion(container)).toBeUndefined();
  });
});
