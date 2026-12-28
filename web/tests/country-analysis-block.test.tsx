// SPEC-0018 REQ-1810, REQ-1812 to REQ-1814; AC-1813 — PLAN-0014 T7, the block "What is happening" of a country page.
// The owner's alone (PLAN-0014 §5 line 3): a viewer's page holds nothing of it, whatever was read. The stored text is
// shown as plain text; a link comes only from the stored list of headlines and only as a whole https address. The
// Generate control asks for its state when the page opens and starts a run only when it is pressed.
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import CountryView from "@/app/economy/CountryView";
import CountryAnalysisCard from "@/app/components/CountryAnalysisCard";
import GenerateAnalysis from "@/app/components/GenerateAnalysis";
import { countryOf } from "@/lib/economy/countries";
import { analysisCodeOf, figuresChanged, loadCountryAnalysis, storedAnalysis, type CountryAnalysis } from "@/lib/load-country-analysis";
import type { SeriesData } from "@/lib/load-many";

vi.mock("@/app/components/lazy-charts", () => ({ LinesChart: () => null, BarsLineChart: () => null }));
vi.mock("@/app/components/AppNav", () => ({ AccountLinks: () => null }));
const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  refresh.mockReset();
});

const NOW = new Date("2026-12-27T12:00:00Z");
// A made-up address that carries a user name and a password, joined here from harmless parts so that a secret scanner
// does not hide the line. Neither part is real.
const NAMED_PARTS = ["sampleuser", "sampleword"];
const NAMED_LINK = ["https://" + NAMED_PARTS[0], NAMED_PARTS[1]].join(":") + "@example.test/b";
const ROW = {
  created_at: "2026-12-26T21:05:00Z", // 01:05 on 27 December in Tbilisi
  body: {
    sentences: [
      { text: "Inflation was 11.2% in November 2026.", kind: "figure", item_ids: [], figure_ids: ["f1"] },
      { text: "A <b>bold</b> <script>alert(1)</script> claim stays text.", kind: "meaning", item_ids: [], figure_ids: [] },
      { text: "The bank opened a branch.", kind: "event", item_ids: ["n1", "n2", "n3", "n4"], figure_ids: [] },
    ],
    items: [
      { id: "n1", link: "https://example.test/a", title: "Bank opens a branch", outlet: "Sample Wire", source: "samplewire" },
      { id: "n2", link: "http://example.test/plain", title: "Not https", outlet: "Plain Wire" },
      { id: "n3", link: "javascript:alert(1)", title: "A script address", outlet: "Bad Wire" },
      { id: "n4", link: NAMED_LINK, title: "A name in the address", outlet: "Named Wire" },
    ],
  },
  figures: [{ id: "f1", series: "IMFCPIYOYKAZ", period: "2026-11-01", value: 11.2 }],
  sources: ["imf", "samplewire"],
};
const point = (date: string, value: number) => ({ date, value });
function series(id: string, points: { date: string; value: number }[]): [string, SeriesData] {
  const row = { id, source_id: "sample", title: id, short_title: id, units: "Percent", unit_symbol: "%", frequency: "Monthly", stale_after_business_days: 9999, credit_line: `Sample: ${id}` };
  return [id, { row, shareable: true, points, lastUpdate: null } as unknown as SeriesData];
}
const KZ = countryOf("kazakhstan")!;
const SERIES = new Map([
  ...KZ.reads.flatMap((r) => r.ids).map((id) => series(id, [point("2025-01-01", 1), point("2026-01-01", 2), point("2027-01-01", 3)])),
  series("IMFCPIYOYKAZ", [point("2026-10-01", 11), point("2026-11-01", 11.2)]), // the figure the text names, as it was written
]);
const withText = (row: unknown = ROW): CountryAnalysis => ({ code: "kz", text: storedAnalysis(row), unread: false });
const NO_TEXT: CountryAnalysis = { code: "kz", text: null, unread: false };
/** The Generate control's state as the site's own route answers it. */
function answerState(state: object, status = 200) {
  const calls: { url: string; method: string; body: unknown }[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    calls.push({ url: String(url), method: init?.method ?? "GET", body: init?.body ? JSON.parse(String(init.body)) : null });
    return new Response(JSON.stringify(init?.method === "POST" ? { remaining: 8, nextAt: null, reason: "ok", phase: null } : state), { status: init?.method === "POST" ? 202 : status });
  }));
  return calls;
}
const IDLE = { remaining: 9, nextAt: null, reason: "ok", phase: null };

describe("the stored text as the page reads it", () => {
  it("keeps the sentences as plain text and a headline's link only when it is a whole https address", () => {
    const text = storedAnalysis(ROW)!;
    expect(text.sentences).toEqual(ROW.body.sentences.map((s) => s.text));
    expect(text.headlines).toEqual([{ href: "https://example.test/a", title: "Bank opens a branch", outlet: "Sample Wire" }]);
    expect(text.writtenAt).toBe("2026-12-26T21:05:00Z");
    expect(text.sources).toEqual(["imf", "samplewire"]);
  });

  it("a row that is not of the stored shape is no text at all", () => {
    for (const bad of [null, {}, { ...ROW, body: "text" }, { ...ROW, body: { sentences: [] } }, { ...ROW, body: { sentences: [{ text: 5 }] } }, { ...ROW, created_at: "yesterday" }, { ...ROW, sources: "imf" }]) {
      expect(storedAnalysis(bad), JSON.stringify(bad)).toBeNull();
    }
  });

  it("figures have changed: a newer stored value, or another value of the same period; a forecast only by its own year", () => {
    const text = storedAnalysis(ROW)!;
    const same = new Map([series("IMFCPIYOYKAZ", [point("2026-10-01", 11), point("2026-11-01", 11.2)])]);
    expect(figuresChanged(text, same)).toBe(false);
    expect(figuresChanged(text, new Map([series("IMFCPIYOYKAZ", [point("2026-11-01", 11.2), point("2026-12-01", 11.9)])]))).toBe(true);
    expect(figuresChanged(text, new Map([series("IMFCPIYOYKAZ", [point("2026-11-01", 11.4)])])), "the same month, revised").toBe(true);
    expect(figuresChanged(text, new Map()), "a figure the page no longer holds says nothing").toBe(false);
    // a forecast's series runs years ahead of the year the text names: later years are not "newer values"
    const forecast = storedAnalysis({ ...ROW, figures: [{ id: "f2", series: "IMFWEOGDPFKAZ", period: "2027-01-01", value: 4.5 }] })!;
    expect(figuresChanged(forecast, new Map([series("IMFWEOGDPFKAZ", [point("2027-01-01", 4.5), point("2028-01-01", 4.1)])]))).toBe(false);
    expect(figuresChanged(forecast, new Map([series("IMFWEOGDPFKAZ", [point("2027-01-01", 4.8), point("2028-01-01", 4.1)])]))).toBe(true);
  });

  it("one read, of the newest row of the page's own country, under the reader's rights; a country that is not on the list reads nothing", async () => {
    const asked: unknown[] = [];
    const query = (data: unknown, error: unknown = null) => {
      const q: Record<string, unknown> = {};
      for (const step of ["schema", "from", "select", "eq", "order"]) q[step] = (...args: unknown[]) => (asked.push([step, ...args]), q);
      q.limit = (n: number) => (asked.push(["limit", n]), Promise.resolve({ data, error }));
      return q as never;
    };
    expect(analysisCodeOf("kazakhstan")).toBe("kz");
    expect(analysisCodeOf("testland")).toBeNull();
    const read = await loadCountryAnalysis(query([ROW]), "kazakhstan");
    expect(read?.code).toBe("kz");
    expect(read?.text?.sentences.length).toBe(3);
    expect(asked).toEqual([["schema", "markets"], ["from", "country_analyses"], ["select", "created_at, body, figures, sources"], ["eq", "country", "kz"], ["order", "created_at", { ascending: false }], ["limit", 1]]);
    expect(await loadCountryAnalysis(query([]), "kazakhstan")).toEqual({ code: "kz", text: null, unread: false });
    expect(await loadCountryAnalysis(query(null, { message: "denied" }), "kazakhstan")).toEqual({ code: "kz", text: null, unread: true });
    asked.length = 0;
    expect(await loadCountryAnalysis(query([ROW]), "testland")).toBeNull();
    expect(asked, "nothing is read for it").toEqual([]);
  });
});

describe("a text from figures the page does not show (the United States)", () => {
  const US_ROW = { ...ROW, figures: [{ id: "f1", series: "IMFCPIYOYUSA", period: "2026-11-01", value: 3.7 }, { id: "f2", series: "IMFWEOGDPFUSA", period: "2027-01-01", value: 2.1 }] };
  /** Answers the two reads: the text, then the figures' stored values. */
  const client = (values: unknown, error: unknown = null) => {
    const tables: string[] = [];
    const from = (table: string) => {
      tables.push(table);
      const answer = table === "country_analyses" ? { data: [US_ROW], error: null } : { data: values, error };
      const q: Record<string, unknown> = { then: (done: (a: unknown) => unknown) => Promise.resolve(answer).then(done) };
      for (const step of ["select", "eq", "in", "gte", "not", "order", "limit"]) q[step] = () => q;
      return q;
    };
    return { tables, supabase: { schema: () => ({ from }) } as never };
  };
  const value = (series_id: string, observation_date: string, v: number) => ({ series_id, observation_date, value: v });
  const AS_WRITTEN = [value("IMFWEOGDPFUSA", "2028-01-01", 1.9), value("IMFWEOGDPFUSA", "2027-01-01", 2.1), value("IMFCPIYOYUSA", "2026-11-01", 3.7)];

  it("reads their stored values, and says that figures have changed only when they have", async () => {
    const { tables, supabase } = client(AS_WRITTEN);
    const same = (await loadCountryAnalysis(supabase, "united-states"))!;
    expect(tables).toEqual(["country_analyses", "observations_latest"]);
    expect(figuresChanged(same.text!, new Map(), same.others)).toBe(false);
    const newer = (await loadCountryAnalysis(client([value("IMFCPIYOYUSA", "2026-12-01", 3.5), ...AS_WRITTEN]).supabase, "united-states"))!;
    expect(figuresChanged(newer.text!, new Map(), newer.others)).toBe(true);
  });

  it("a failed second read leaves the text on the page, without the note", async () => {
    const read = (await loadCountryAnalysis(client(null, { message: "down" }).supabase, "united-states"))!;
    expect([read.unread, read.text?.sentences.length, figuresChanged(read.text!, new Map(), read.others)]).toEqual([false, 3, false]);
  });

  it("does not say that it was written from the figures on this page", () => {
    answerState(IDLE);
    const { getByTestId } = render(<CountryAnalysisCard analysis={{ code: "us", text: storedAnalysis(US_ROW), unread: false }} changed={false} />);
    expect(getByTestId("analysis-written").textContent).toContain("from figures of the publishers it names");
    expect(getByTestId("analysis-written").textContent).not.toContain("on this page");
  });
});

describe("the block on the page", () => {
  const draw = (role: "owner" | "viewer", analysis: CountryAnalysis | null, map = SERIES) =>
    render(<CountryView entry={KZ} series={map} role={role} news={{ kind: "readable", items: [] }} analysis={analysis} now={NOW} />);

  it("the owner: a card first on the page, the text as text, when it was written, that a model wrote it, the linked headline and its outlet", async () => {
    answerState(IDLE);
    const { container } = draw("owner", withText());
    const block = container.firstElementChild as HTMLElement;
    expect(block.getAttribute("data-block")).toBe("analysis");
    expect(block.getAttribute("data-slot"), "a card of the new look").toBe("card");
    expect([...container.querySelectorAll("[data-block]")].map((e) => e.getAttribute("data-block"))).toEqual(["analysis", "key", "data", "news", "calendar"]);
    const card = within(screen.getByRole("region", { name: "What is happening" }));
    expect(card.getByRole("heading", { level: 2, name: "What is happening" })).toBeTruthy();
    const text = card.getByTestId("analysis-text");
    expect(text.textContent).toBe(ROW.body.sentences.map((s) => s.text).join(" "));
    // nothing of the stored text became an element
    expect(text.querySelectorAll("b, script, a").length).toBe(0);
    expect(container.querySelectorAll("script").length).toBe(0);
    expect(card.getByTestId("analysis-written").textContent).toBe("Written Dec 27, 2026, 01:05 Tbilisi time by an AI model, from the figures on this page and the headlines below.");
    const links = card.getAllByRole("link").map((a) => [a.textContent, a.getAttribute("href"), a.getAttribute("rel")]);
    expect(links).toEqual([["Bank opens a branch", "https://example.test/a", "noopener noreferrer"]]);
    expect(card.getByTestId("analysis-headlines").textContent).toContain("Sample Wire");
    expect(container.innerHTML).not.toMatch(/javascript:|Plain Wire|Bad Wire|Named Wire/);
    // nothing of the address with a name in it reaches the page: not as a link, not as text
    expect(NAMED_LINK).toContain(`${NAMED_PARTS.join(":")}@`);
    for (const part of NAMED_PARTS) expect(container.innerHTML).not.toContain(part);
    expect(card.queryByText("Figures have changed since this was written")).toBeNull();
    expect(card.queryByText(/OC Media/)).toBeNull();
    expect(await card.findByRole("button", { name: "Generate" })).toBeTruthy();
  });

  it("says that figures have changed when a figure the text names has a newer stored value", () => {
    answerState(IDLE);
    draw("owner", withText(), new Map([...SERIES, series("IMFCPIYOYKAZ", [point("2026-11-01", 11.2), point("2026-12-01", 11.9)])]));
    expect(screen.getByText("Figures have changed since this was written")).toBeTruthy();
  });

  it("a text given OC Media's headlines carries the credit and the licence, even with no headline linked", () => {
    answerState(IDLE);
    const row = { ...ROW, body: { sentences: [ROW.body.sentences[0]], items: [] }, sources: ["imf", "ocmedia"] };
    draw("owner", withText(row));
    const credit = screen.getByTestId("analysis-ocmedia");
    expect(credit.textContent).toBe("Summarised by AI from OC Media headlines. Headlines: OC Media, used under CC BY-NC 4.0.");
    expect(within(credit).getByRole("link", { name: "CC BY-NC 4.0" }).getAttribute("href")).toBe("https://creativecommons.org/licenses/by-nc/4.0/");
    expect(screen.queryByTestId("analysis-headlines"), "no headline is linked").toBeNull();
    expect(screen.getByTestId("analysis-written").textContent).toBe("Written Dec 27, 2026, 01:05 Tbilisi time by an AI model, from the figures on this page.");
  });

  it("no text yet: the owner sees one line and the button", async () => {
    answerState(IDLE);
    const { container } = draw("owner", NO_TEXT);
    const card = within(screen.getByRole("region", { name: "What is happening" }));
    expect(card.getByTestId("analysis-none").textContent).toBe("No analysis has been written yet.");
    expect(card.queryByTestId("analysis-text")).toBeNull();
    expect(card.queryByTestId("analysis-written")).toBeNull();
    expect(await card.findByRole("button", { name: "Generate" })).toBeTruthy();
    expect(container.firstElementChild?.getAttribute("data-block")).toBe("analysis");
  });

  it("a text that could not be read is said in one line, never shown as 'none yet'", () => {
    answerState(IDLE);
    draw("owner", { code: "kz", text: null, unread: true });
    expect(screen.getByTestId("analysis-none").textContent).toBe("The analysis could not be read just now.");
  });

  it("a viewer gets nothing of it — no block, no heading, no word of the text, no date — even if a text was read", () => {
    const calls = answerState(IDLE);
    for (const analysis of [withText(), NO_TEXT, null]) {
      const { container } = draw("viewer", analysis);
      expect(container.querySelector('[data-block="analysis"]')).toBeNull();
      expect(container.firstElementChild?.getAttribute("data-block")).toBe("key");
      expect(container.innerHTML).not.toMatch(/What is happening|Inflation was|Written|Generate|analysis/i);
      cleanup();
    }
    expect(calls, "and its page asks nothing about Generate").toEqual([]);
  });

  it("a page whose country is not on the analysis list has no block, for the owner either", () => {
    const { container } = draw("owner", null);
    expect(container.querySelector('[data-block="analysis"]')).toBeNull();
    expect(container.firstElementChild?.getAttribute("data-block")).toBe("key");
  });
});

describe("the Generate control", () => {
  it("opening the page asks for the state and starts nothing; one press starts one run, in the country's name", async () => {
    const calls = answerState(IDLE);
    render(<GenerateAnalysis country="kz" />);
    const button = await screen.findByRole("button", { name: "Generate" });
    expect(screen.getByTestId("generate-left").textContent).toBe("9 of 10 left today");
    expect(calls).toEqual([{ url: "/api/economy/analysis?country=kz", method: "GET", body: null }]);
    await waitFor(() => expect((button as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(button);
    await screen.findByTestId("generate-steps");
    expect(calls.filter((c) => c.method === "POST")).toEqual([{ url: "/api/economy/analysis", method: "POST", body: { country: "kz" } }]);
    expect(refresh).not.toHaveBeenCalled();
  });

  it("says why when no analysis can be written, with the button off", async () => {
    const calls = answerState({ refusal: "None of this page's figures may be given to the AI writer, so no analysis is written." });
    render(<GenerateAnalysis country="us" />);
    const why = await screen.findByTestId("generate-why");
    expect(why.textContent).toBe("None of this page's figures may be given to the AI writer, so no analysis is written.");
    const button = screen.getByRole("button", { name: "Generate" }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    fireEvent.click(button);
    expect(calls.filter((c) => c.method === "POST")).toEqual([]);
  });

  it("the limits are said: none left, and the next allowed time", async () => {
    answerState({ remaining: 0, nextAt: "2026-12-27T20:00:00Z", reason: "limit", phase: null });
    render(<GenerateAnalysis country="kz" />);
    expect((await screen.findByTestId("generate-left")).textContent).toBe("none of 10 left today · next at 00:00");
    expect((screen.getByRole("button", { name: "Generate" }) as HTMLButtonElement).disabled).toBe(true);
    cleanup();
    answerState({ remaining: 7, nextAt: "2026-12-27T08:34:00Z", reason: "cooldown", phase: null });
    render(<GenerateAnalysis country="kz" />);
    expect((await screen.findByTestId("generate-left")).textContent).toBe("next at 12:34 · 7 of 10 left today");
    expect((screen.getByRole("button", { name: "Generate" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("a run that is going shows its step, and the button is not there to press", async () => {
    answerState({ remaining: 8, nextAt: null, reason: "running", phase: "writing" });
    render(<GenerateAnalysis country="kz" />);
    const steps = await screen.findByTestId("generate-steps");
    expect(steps.querySelector("[aria-current=step]")?.textContent).toBe("Writing");
    expect(screen.queryByRole("button", { name: "Generate" })).toBeNull();
  });

  it("anyone but the owner sees nothing of it", async () => {
    for (const status of [401, 403]) {
      const calls = answerState({ error: "no" }, status);
      const { container } = render(<GenerateAnalysis country="kz" />);
      await waitFor(() => expect(calls.length).toBe(1));
      await waitFor(() => expect(container.querySelector("[data-state=hidden]")).toBeTruthy());
      expect(container.textContent).toBe("");
      cleanup();
    }
  });
});
