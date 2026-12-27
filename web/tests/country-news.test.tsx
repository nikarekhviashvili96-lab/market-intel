// SPEC-0018 step C / PLAN-0013 T6–T7 — "country news" on a country's page (REQ-1808, REQ-1809; AC-1810): the read asks
// the database for the stored result of the feeds run's rule and applies none of its own; what is kept between
// requests is kept per country and per role; the block shows the newest eight of the last 30 days, each with its outlet
// and date and a whole https link, credits only the outlets shown, and with none says so in the one line every country
// has; Georgia's page shows two of its four topics.
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const store = new Map<string, unknown>();
vi.mock("next/cache", () => ({
  unstable_cache: (fn: () => Promise<unknown>, key: string[]) => async () => {
    const k = JSON.stringify(key);
    if (!store.has(k)) store.set(k, JSON.parse(JSON.stringify(await fn())));
    return store.get(k);
  },
}));
vi.mock("@/app/components/lazy-charts", () => ({ LinesChart: () => null, BarsLineChart: () => null }));
vi.mock("@/app/components/AppNav", () => ({ AccountLinks: () => null }));

import CountryView from "@/app/economy/CountryView";
import { cachedCountryNews } from "@/lib/cached";
import { COUNTRIES, countryOf, type Country } from "@/lib/economy/countries";
import { loadCountryNews, newsFrom } from "@/lib/load-country-news";
import type { FeedItem } from "@/lib/load-feed";

const NOW = new Date("2026-12-21T12:00:00Z");
const EMPTY = "No country news in the last 30 days";
// A made-up address that carries a user name and a password, joined here from harmless parts so that a secret scanner
// does not hide the line. Neither part is real.
const NAMED_LINK = ["https://sampleuser", "sampleword"].join(":") + "@example.test/a";
const hoursAgo = (n: number) => new Date(NOW.getTime() - n * 3_600_000).toISOString();
const item = (n: number, publisher: string, hours: number, title = `Sample headline ${n}`): FeedItem => ({
  link: `https://example.test/em/${n}`, title, publisher, category: "News", source_id: "sample", image_url: null, published_at: hoursAgo(hours),
});

/** A client that answers `rows` for this role and writes down every filter it is given. */
function client(role: string | null, rows: FeedItem[], error: { message: string } | null = null) {
  const calls: unknown[][] = [];
  const chain: Record<string, unknown> = { then: (ok: (v: unknown) => unknown) => Promise.resolve({ data: error ? null : rows, error }).then(ok) };
  for (const m of ["select", "eq", "contains", "gte", "order", "limit"]) chain[m] = (...args: unknown[]) => (calls.push([m, ...args]), chain);
  const supabase = { schema: () => ({ rpc: async () => ({ data: role, error: null }), from: (table: string) => (calls.push(["from", table]), chain) }) };
  return { supabase: supabase as never, calls };
}

beforeEach(() => store.clear());
afterEach(cleanup);

describe("the read", () => {
  it("asks for this country's passing items of the window, newest first, at most so many — the stored result, no rule here", async () => {
    const { supabase, calls } = client("owner", [item(1, "Sample Wire", 2)]);
    expect((await loadCountryNews(supabase, "kz", "2026-11-21", 8)).map((it) => it.title)).toEqual(["Sample headline 1"]);
    expect(calls.filter(([m]) => m !== "select")).toEqual([
      ["from", "feed_items"],
      ["eq", "kind", "news"],
      ["eq", "region", "em"],
      ["contains", "countries", ["kz"]],
      ["eq", "topic_pass", true],
      ["gte", "published_at", "2026-11-21"],
      ["order", "published_at", { ascending: false }],
      ["order", "link"],
      ["limit", 8],
    ]);
  });

  it("an item whose link is not a whole https address is left out", async () => {
    const bad = ["javascript:alert(1)", "http://example.test/a", "/a", NAMED_LINK, ""].map((link, i) => ({ ...item(i + 2, "Sample Wire", 3), link }));
    const { supabase } = client("owner", [item(1, "Sample Wire", 2), ...bad]);
    expect((await loadCountryNews(supabase, "kz", "2026-11-21", 8)).map((it) => it.link)).toEqual(["https://example.test/em/1"]);
  });

  it("a failed read says what could not be read", async () => {
    await expect(loadCountryNews(client("owner", [], { message: "down" }).supabase, "kz", "2026-11-21", 8)).rejects.toThrow("could not read the country news: down");
  });

  it("the window starts 30 days before today", () => {
    expect(newsFrom(NOW).toISOString()).toBe("2026-11-21T12:00:00.000Z");
  });
});

describe("what is kept between requests", () => {
  const read = async (role: string | null, country: "kz" | "uz", rows: FeedItem[]) => (await cachedCountryNews(client(role, rows).supabase, country, NOW, 8)).map((it) => it.title);

  it("one country is never served another's list, in either order", async () => {
    for (const order of [["kz", "uz"], ["uz", "kz"]] as const) {
      store.clear();
      for (const country of order) expect(await read("owner", country, [item(1, "Sample Wire", 2, `of ${country}`)])).toEqual([`of ${country}`]);
      for (const country of order) expect(await read("owner", country, []), "kept").toEqual([`of ${country}`]);
    }
  });

  it("a viewer is never served the owner's list, nor the owner a viewer's, and an account without a role fills nothing", async () => {
    for (const order of [["owner", "viewer"], ["viewer", "owner"]] as const) {
      store.clear();
      for (const role of order) expect(await read(role, "kz", [item(1, "Sample Wire", 2, `for the ${role}`)])).toEqual([`for the ${role}`]);
    }
    store.clear();
    expect(await read(null, "kz", [])).toEqual([]);
    expect(store.size).toBe(0);
  });
});

describe("the block on a country's page", () => {
  const FIVE = COUNTRIES.filter((c) => c.group === "emerging-markets");
  const draw = (entry: Country, items: FeedItem[], role: "owner" | "viewer" = "owner") =>
    render(<CountryView entry={entry} series={new Map()} role={role} news={{ kind: "readable", items }} now={NOW} />).container;
  const kazakhstan = countryOf("kazakhstan")!;

  it("each of the five names its own code in its entry, and shows eight", () => {
    expect(FIVE.map((c) => [c.slug, c.news])).toEqual(
      [["kazakhstan", "kz", "Kazakhstan"], ["uzbekistan", "uz", "Uzbekistan"], ["kyrgyzstan", "kg", "Kyrgyzstan"], ["armenia", "am", "Armenia"], ["azerbaijan", "az", "Azerbaijan"]].map(
        ([slug, country, name]) => [slug, { country, shown: 8, label: `${name} news` }],
      ),
    );
  });

  it("the newest eight, each with its outlet and date, opening the outlet's page; only the outlets shown are credited", () => {
    const items = [...Array.from({ length: 8 }, (_, i) => item(i + 1, i % 2 ? "Sample Wire" : "Another Paper", 24 * 8 + i)), item(9, "Not Shown Daily", 24 * 20)];
    const root = draw(kazakhstan, items);
    const list = within(screen.getByRole("region", { name: "Kazakhstan news" })).getAllByRole("listitem");
    expect(list.length).toBe(8);
    list.forEach((li, i) => {
      const a = li.querySelector("a")!;
      expect([a.textContent, a.getAttribute("href"), a.getAttribute("rel")]).toEqual([items[i].title, items[i].link, "noopener noreferrer"]);
      expect(li.textContent).toContain(items[i].publisher);
      expect(li.querySelector("time")?.textContent).toMatch(/^Dec 1\d, 2026$/);
      expect(li.querySelector('[data-slot="badge"]'), "no topic is stored, so none is shown").toBeNull();
    });
    const footer = root.querySelector("footer")!.textContent!;
    expect(footer).toContain("News: Another Paper, Sample Wire; each headline belongs to its publisher.");
    expect(root.textContent).not.toContain("Not Shown Daily");
    expect(root.textContent).not.toContain(EMPTY);
  });

  it("an item older than 30 days is not shown, whatever was kept", () => {
    draw(kazakhstan, [item(1, "Sample Wire", 24 * 30 - 1), item(2, "Sample Wire", 24 * 30 + 1)]);
    expect(screen.getAllByRole("listitem").map((li) => li.querySelector("a")?.textContent)).toEqual(["Sample headline 1"]);
  });

  it("a title is text: markup in it is shown, not drawn", () => {
    const root = draw(kazakhstan, [item(1, "Sample Wire", 2, '<img src="x" onerror="alert(1)"> <b>bold</b>')]);
    const a = within(screen.getByRole("region", { name: "Kazakhstan news" })).getByRole("link");
    expect(a.textContent).toBe('<img src="x" onerror="alert(1)"> <b>bold</b>');
    // the link holds one element, the span that clamps the title's lines (REQ-1624: a clamped link would cut off its
    // own tap area), and that span holds text alone
    expect([...a.children].map((c) => c.tagName)).toEqual(["SPAN"]);
    expect(a.querySelectorAll("*").length).toBe(1);
    expect(root.querySelector('img[src="x"]')).toBeNull();
  });

  it("with none, the one line, the same on every country's page; the link to News only where the reader's menu has it", () => {
    for (const entry of COUNTRIES) {
      for (const role of ["owner", "viewer"] as const) {
        const root = draw(entry, [], role);
        const line = screen.getByText(EMPTY);
        const links = [...line.querySelectorAll("a")].map((a) => a.getAttribute("href"));
        // (Georgia's own link to all of its news stands above its list, so its line needs none)
        expect(links, `${entry.slug}, ${role}`).toEqual(role === "owner" && entry.slug !== "georgia" ? ["/news/global"] : []);
        expect(root.querySelector("footer")!.textContent, `${entry.slug}: nobody is credited for news`).not.toContain("headline belongs to its publisher");
        cleanup();
      }
    }
  });

  it("Georgia's page: Economy & finance and Banking only, five of them, of the last 30 days, and its description says so", () => {
    const georgia = countryOf("georgia")!;
    const titles = [
      "Parliament adopts the budget for next year", "Opposition protests in Tbilisi", "Local bank reports record deposits", "Airline company opens a new route",
      "Inflation falls in November", "Snowfall closes a mountain road", "National Bank keeps the policy rate", "Exports grow", "Tourism grows",
    ];
    draw(georgia, [...titles.map((t, i) => item(i, "Sample Wire", i + 1, t)), item(20, "Sample Wire", 24 * 31, "An old story about inflation")]);
    const list = screen.getAllByRole("listitem");
    expect(list.map((li) => li.querySelector("a")?.textContent)).toEqual([titles[0], titles[2], titles[4], titles[6], titles[7]]);
    expect(new Set(list.map((li) => li.querySelector('[data-slot="badge"]')?.textContent))).toEqual(new Set(["Economy & finance", "Banking"]));
    expect(georgia.description).toContain("The news here shows two topics only: Economy & finance, Banking.");
    cleanup();
    draw(georgia, [item(20, "Sample Wire", 24 * 31, "An old story about inflation")]);
    expect(screen.getByText(EMPTY)).toBeTruthy();
  });
});
