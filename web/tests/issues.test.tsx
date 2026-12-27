// PLAN-0006 T11 (SPEC-0019 REQ-1901, REQ-1911): the stored issue's body is not trusted — it holds a model's sentences
// and other sites' titles and links. These cases hold the rules of the page that shows it:
//   - every stored string is shown as plain text, never as HTML;
//   - a stored link is an address only when it is a whole https: URL;
//   - a broken or hostile body never throws: what is valid is shown, the rest is left out;
//   - the id in the address is digits only before it reaches a query;
//   - the two pages and their components are not in the cross-request cache, and the revalidate route's list of tags
//     is the one it was.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import IssueList from "@/app/components/issues/IssueList";
import IssueView from "@/app/components/issues/IssueView";
import { TAGS } from "@/lib/cached";
import { ISSUE_DATE_FORMAT, PRESS_RELEASE_MARK, isoDate, itemDate, parseIssueBody, parseIssueId, parseIssueRow, periodText, safeLink, type IssueRow } from "@/lib/issues";

afterEach(cleanup);

const WEB = join(import.meta.dirname, "..");
// A made-up address that carries a user name and a password, joined here from harmless parts so that a secret scanner
// does not hide the line. Neither part is real.
const NAMED_LINK = ["https://sampleuser", "sampleword"].join(":") + "@example.test/";

const ITEM = {
  id: "c1", institution: "European Banking Authority", date: "2026-12-03", title: "Final guidelines on internal models",
  link: "https://example.test/eba/guidelines.pdf", mark: null, star: true,
  summary: "The authority published its final guidelines. They apply from July 2027.", why_it_matters: "Banks using internal models must re-file.",
  rests_on: "document",
};
const BODY = {
  focus: ["Capital"],
  in_short: [{ item: "c1", text: "Final guidelines on internal models are out." }],
  topics: [{ topic: 2, name: "Capital and liquidity", items: [ITEM] }],
  also_worth_knowing: [{ ...ITEM, id: "c2", title: "A speech on tokenised deposits", star: false, why_it_matters: null }],
  could_not_be_read: [{ institution: "Federal Reserve Board", date: "2026-12-09", title: "Supervisory letter", link: "https://example.test/fed/letter", words: "Could not be read." }],
  counts: { read: 2, not_read: 1, withheld: 0 },
  always_stay: ["c1"],
  warnings: [],
};
const row = (body: unknown, extra: Record<string, unknown> = {}): IssueRow =>
  parseIssueRow({ id: 7, title: "International Regulatory Review — December 2026", period_start: "2026-12-01", period_end: "2026-12-31", origin: "scheduled", created_at: "2026-12-23T12:40:00Z", body, ...extra })!;

describe("the id in the address", () => {
  it("a plain positive whole number passes", () => {
    expect(parseIssueId("1")).toBe(1);
    expect(parseIssueId("42")).toBe(42);
    expect(parseIssueId("900000000000000")).toBe(900000000000000);
  });

  it("anything else is no issue — and never reaches a query", () => {
    for (const bad of [
      "", "0", "007", "-1", "+1", "1.0", "1e3", "0x10", " 1", "1 ", "1\n", "١٢", "1;drop table issues", "1 or 1=1", "eq.1", "1,2", "(1)",
      "null", "NaN", "Infinity", "../1", "1/..", "%31", "9999999999999999", "12345678901234567890", "a".repeat(5000),
    ]) {
      expect(parseIssueId(bad), JSON.stringify(bad.slice(0, 30))).toBeNull();
    }
    for (const bad of [undefined, null, 1, 1.5, ["1"], { id: "1" }, true]) expect(parseIssueId(bad)).toBeNull();
  });
});

describe("a stored link", () => {
  it("a whole https address is kept", () => {
    expect(safeLink("https://www.eba.europa.eu/publications/x.pdf")).toBe("https://www.eba.europa.eu/publications/x.pdf");
    expect(safeLink("  https://example.test/a?b=1#c ")).toBe("https://example.test/a?b=1#c");
    expect(safeLink("HTTPS://Example.test/A")).toBe("https://example.test/A");
  });

  it("everything else is no link", () => {
    for (const bad of [
      "javascript:alert(1)", "JaVaScRiPt:alert(1)", " javascript:alert(1)", "java\tscript:alert(1)", "\u0001javascript:alert(1)",
      "data:text/html,<script>alert(1)</script>", "vbscript:msgbox(1)", "file:///etc/passwd", "blob:https://example.test/x",
      "http://example.test/plain", "ftp://example.test/x", "//example.test/x", "/regulatory/newsletter", "example.test/x", "x", "",
      "https:", "https://", "https:example.test", "https:/example.test", NAMED_LINK, "https://user@example.test/",
      "https://example.test/a b", "https://example.test/\nx", "https://exa mple.test/", `https://example.test/${"a".repeat(3000)}`,
      "mailto:someone@example.test", "tel:+995", "about:blank", "view-source:https://example.test",
    ]) {
      expect(safeLink(bad), JSON.stringify(bad.slice(0, 40))).toBeNull();
    }
    for (const bad of [undefined, null, 5, {}, ["https://example.test/"], { href: "https://example.test/" }]) expect(safeLink(bad)).toBeNull();
  });
});

describe("the stored body", () => {
  it("a good body is read whole", () => {
    const b = parseIssueBody(BODY);
    expect(b.focus).toEqual(["Capital"]);
    expect(b.inShort).toEqual(["Final guidelines on internal models are out."]);
    expect(b.topics).toHaveLength(1);
    expect(b.topics[0]).toMatchObject({ topic: 2, name: "Capital and liquidity" });
    expect(b.topics[0].items[0]).toEqual({
      institution: "European Banking Authority", date: "2026-12-03", title: "Final guidelines on internal models",
      href: "https://example.test/eba/guidelines.pdf", mark: null, star: true,
      summary: "The authority published its final guidelines. They apply from July 2027.", why: "Banks using internal models must re-file.",
    });
    expect(b.also[0].why).toBeNull();
    expect(b.unread).toEqual([{ institution: "Federal Reserve Board", date: "2026-12-09", title: "Supervisory letter", href: "https://example.test/fed/letter", words: "Could not be read." }]);
    expect(b.counts).toEqual({ read: 2, notRead: 1, withheld: 0 });
  });

  it("the topics come in their fixed order, each once, an empty or unknown one left out", () => {
    const b = parseIssueBody({
      topics: [
        { topic: 4, name: "Four", items: [ITEM] }, { topic: 1, name: "One", items: [ITEM] }, { topic: 3, name: "Three", items: [] },
        { topic: 1, name: "One again", items: [ITEM] }, { topic: 9, name: "Nine", items: [ITEM] }, { topic: "2", name: "Text two", items: [ITEM] },
        { topic: 2.5, name: "Half", items: [ITEM] }, { topic: 2, items: [ITEM] },
      ],
    });
    expect(b.topics.map((t) => [t.topic, t.name])).toEqual([[1, "One"], [2, "Topic 2"], [4, "Four"]]);
  });

  it("only the job's own mark is shown", () => {
    const marks = ["From the press release", "from the press release", "<b>Verified</b>", "Official", 1, true, {}, null, undefined];
    const b = parseIssueBody({ also_worth_knowing: marks.map((mark) => ({ ...ITEM, mark })) });
    expect(b.also.map((i) => i.mark)).toEqual([PRESS_RELEASE_MARK, null, null, null, null, null, null, null, null]);
  });

  it("a star is a stored true, nothing else", () => {
    const b = parseIssueBody({ also_worth_knowing: [true, "true", 1, "★", null, undefined].map((star) => ({ ...ITEM, star })) });
    expect(b.also.map((i) => i.star)).toEqual([true, false, false, false, false, false]);
  });

  it("a body that is no object gives an empty issue and never throws", () => {
    const EMPTY = { focus: [], inShort: [], topics: [], also: [], unread: [], counts: null, chosenFrom: null };
    for (const bad of [null, undefined, "", "{}", "<script>alert(1)</script>", 0, 12, true, [], [BODY], () => BODY]) {
      expect(parseIssueBody(bad)).toEqual(EMPTY);
    }
  });

  it("each field of another type is left out; what is valid beside it stays", () => {
    const b = parseIssueBody({
      focus: "Capital",
      in_short: [{ item: "c1", text: "Kept." }, { item: "c2" }, { text: 5 }, "a bare string", null, { text: "   " }, [{ text: "nested" }]],
      topics: { topic: 1, items: [ITEM] },
      also_worth_knowing: [
        ITEM, null, "x", 7, [], { ...ITEM, title: null }, { ...ITEM, title: "" }, { ...ITEM, title: { toString: () => "x" } },
        { title: "Only a title" },
        { ...ITEM, title: "Wrong types", institution: 5, date: "03/12/2026", link: { href: "https://example.test/" }, summary: ["a"], why_it_matters: 0 },
      ],
      could_not_be_read: [{ title: "No link", link: "javascript:alert(1)", date: "2026-02-30" }, { institution: "No title" }, 5],
      counts: { read: "12", not_read: 1 },
    });
    expect(b.focus).toEqual([]);
    expect(b.inShort).toEqual(["Kept."]);
    expect(b.topics).toEqual([]);
    expect(b.also.map((i) => i.title)).toEqual(["Final guidelines on internal models", "Only a title", "Wrong types"]);
    expect(b.also[1]).toEqual({ institution: null, date: null, title: "Only a title", href: null, mark: null, star: false, summary: null, why: null });
    expect(b.also[2]).toMatchObject({ institution: null, date: null, href: null, summary: null, why: null });
    expect(b.unread).toEqual([{ institution: null, date: null, title: "No link", href: null, words: null }]);
    expect(b.counts).toBeNull();
  });

  it("counts are whole numbers from zero up, or the line is left out", () => {
    expect(parseIssueBody({ counts: { read: 3, not_read: 0 } }).counts).toEqual({ read: 3, notRead: 0, withheld: 0 });
    expect(parseIssueBody({ counts: { read: 3, not_read: 0, withheld: 2 } }).counts).toEqual({ read: 3, notRead: 0, withheld: 2 });
    for (const counts of [{ read: -1, not_read: 0 }, { read: 1.5, not_read: 0 }, { read: 1e400, not_read: 0 }, { read: NaN, not_read: 0 }, { read: 1 }, [1, 2], "3"]) {
      expect(parseIssueBody({ counts }).counts).toBeNull();
    }
  });

  it("a body far larger than the job's is cut, not shown whole", () => {
    const b = parseIssueBody({
      in_short: Array.from({ length: 5000 }, (_, i) => ({ text: `line ${i}` })),
      also_worth_knowing: [{ ...ITEM, summary: "s".repeat(100_000) }],
    });
    expect(b.inShort.length).toBeLessThanOrEqual(60);
    expect(b.also[0].summary!.length).toBeLessThanOrEqual(4000);
  });

  it("keys that would reach an object's own machinery change nothing", () => {
    const hostile = JSON.parse('{"__proto__": {"topics": [{"topic": 1, "items": [{"title": "polluted"}]}]}, "constructor": {"prototype": {"x": 1}}, "in_short": [{"text": "ok", "__proto__": {"text": "other"}}]}');
    const b = parseIssueBody(hostile);
    expect(b.topics).toEqual([]);
    expect(b.inShort).toEqual(["ok"]);
    expect(({} as Record<string, unknown>).topics).toBeUndefined();
  });

  it("a date is a real calendar day or nothing", () => {
    expect(isoDate("2026-12-03")).toBe("2026-12-03");
    for (const bad of ["2026-13-01", "2026-02-30", "2026-12-3", "20261203", "2026-12-03T00:00:00Z", "0000-01-01", "", null, 20261203]) expect(isoDate(bad)).toBeNull();
  });
});

describe("a stored row", () => {
  it("needs an id and a title; everything else may be missing", () => {
    expect(parseIssueRow(null)).toBeNull();
    expect(parseIssueRow({ id: 1 })).toBeNull();
    expect(parseIssueRow({ title: "T" })).toBeNull();
    expect(parseIssueRow({ id: -1, title: "T" })).toBeNull();
    expect(parseIssueRow({ id: "1 or 1=1", title: "T" })).toBeNull();
    expect(parseIssueRow({ id: "12", title: "T" })).toMatchObject({ id: 12, title: "T", periodStart: null, periodEnd: null, origin: null, createdAt: null });
    expect(parseIssueRow({ id: 3, title: "T", origin: "by hand", created_at: "yesterday", period_start: "x", body: "nonsense" })).toMatchObject({ origin: null, createdAt: null, periodStart: null });
  });

  it("the period in en-US words", () => {
    expect(periodText("2026-11-22", "2026-12-21")).toBe("November 22, 2026 to December 21, 2026");
    expect(periodText("2026-12-01", null)).toBeNull();
  });

  it("a period that crosses a year end carries the year on both dates", () => {
    expect(periodText("2026-12-22", "2027-01-21")).toBe("December 22, 2026 to January 21, 2027");
  });

  it("a date never moves by a day: it is formatted in UTC, whatever the machine's time zone", () => {
    expect(ISSUE_DATE_FORMAT.resolvedOptions().timeZone).toBe("UTC");
    expect(itemDate("2026-12-01")).toBe("December 1, 2026");
    expect(itemDate("2027-01-01")).toBe("January 1, 2027");
    expect(periodText("2026-12-01", "2026-12-31")).toBe("December 1, 2026 to December 31, 2026");
  });
});

describe("what a generated issue was chosen from (PLAN-0007 T5, SPEC-0022 REQ-2207, AC-2212)", () => {
  const LEFT = "Left out, because an earlier issue already had them: ";
  const generated = { origin: "generated" };
  const lines = (chosen_from: unknown, extra: Record<string, unknown> = generated) => {
    const { queryAllByTestId } = render(<IssueView kind="regulatory" issue={row({ ...BODY, chosen_from }, extra)} />);
    const said = queryAllByTestId("issue-chosen-from").flatMap((el) => [...el.children].map((c) => c.textContent));
    cleanup();
    return said;
  };

  it.each([
    [{ skip: true, can_be_summarised: 20, left_out: 14 }, [`${LEFT}14 items.`]],
    [{ skip: true, can_be_summarised: 20, left_out: 1 }, ["Left out, because an earlier issue already had it: 1 item."]],
    [{ skip: true, can_be_summarised: 3, left_out: 14 }, [`${LEFT}14 items.`, "Short issue: only 3 new items in this period."]],
    [{ skip: true, can_be_summarised: 1, left_out: 0 }, ["Short issue: only 1 new item in this period."]],
    [{ skip: true, can_be_summarised: 4, left_out: 0 }, ["Short issue: only 4 new items in this period."]],
    [{ skip: true, can_be_summarised: 5, left_out: 0 }, []],
    [{ skip: true, can_be_summarised: 20, left_out: 0 }, []],
    [{ skip: false, can_be_summarised: 3, left_out: 0 }, ["Short issue: only 3 items in this period."]],
    [{ skip: false, can_be_summarised: 1, left_out: 0 }, ["Short issue: only 1 item in this period."]],
    [{ skip: false, can_be_summarised: 20, left_out: 7 }, []],
  ])("%j", (from, said) => expect(lines(from)).toEqual(said));

  it("a scheduled issue and an issue stored before say neither, and nor does a broken count", () => {
    expect(lines({ skip: true, can_be_summarised: 3, left_out: 14 }, { origin: "scheduled" })).toEqual([]);
    expect(lines({ skip: true, can_be_summarised: 3, left_out: 14 }, { origin: null })).toEqual([]);
    for (const bad of [undefined, null, [], "x", {}, { skip: "true", can_be_summarised: 3, left_out: 14 }, { skip: true, can_be_summarised: "3", left_out: 14 }, { skip: true, can_be_summarised: 3, left_out: -1 }]) {
      expect(lines(bad), JSON.stringify(bad)).toEqual([]);
    }
  });
});

describe("the issue on the page", () => {
  it("shows the parts in their order, with Draft and the count line", () => {
    const { container, getByRole, getByTestId } = render(<IssueView kind="regulatory" issue={row(BODY)} />);
    // PLAN-0006 T20: the title's two parts are the head's two lines, and "Could not be read" is a closed disclosure
    expect(getByRole("heading", { level: 1 }).textContent).toBe("International Regulatory Review");
    expect(getByTestId("issue-period").textContent).toBe("December 2026");
    expect(getByTestId("issue-draft").textContent).toBe("Draft");
    expect([...container.querySelectorAll("h2")].map((h) => h.textContent)).toEqual(["In short", "Capital and liquidity", "Also worth knowing"]);
    expect(getByTestId("issue-unread-list").querySelector("summary")!.textContent).toBe("Could not be read or not summarised (1)");
    expect(getByTestId("issue-counts").textContent).toBe("Sources read: 2 · not read: 1");
    const read = getByTestId("issue-topic-2").querySelector("article")!;
    expect(read.querySelector("a")!.getAttribute("href")).toBe("https://example.test/eba/guidelines.pdf");
    expect(read.querySelector("a")!.getAttribute("rel")).toBe("noopener noreferrer");
    expect(read.textContent).toContain("Why it matters");
    expect(read.querySelector('[data-testid="issue-star"]')).not.toBeNull();
  });

  it("the count line names the sources that may not be summarised, when there are any", () => {
    const withheld = render(<IssueView kind="regulatory" issue={row({ counts: { read: 12, not_read: 2, withheld: 3 } })} />);
    expect(withheld.getByTestId("issue-counts").textContent).toBe("Sources read: 12 · not read: 2 · not summarised: 3");
    cleanup();
    const none = render(<IssueView kind="regulatory" issue={row({ counts: { read: 12, not_read: 2, withheld: 0 } })} />);
    expect(none.getByTestId("issue-counts").textContent).toBe("Sources read: 12 · not read: 2");
  });

  it("an empty body shows the title and nothing broken", () => {
    const { container, getByRole, queryByTestId } = render(<IssueView kind="regulatory" issue={row(null)} />);
    expect(getByRole("heading", { level: 1 }).textContent).toBe("International Regulatory Review");
    expect(container.querySelectorAll("h2")).toHaveLength(0);
    expect(queryByTestId("issue-counts")).toBeNull();
    expect(container.textContent).not.toMatch(/undefined|null|NaN|\[object/);
  });

  it("stored markup is shown as text: no element, no handler, no script comes out of it", () => {
    const X = '<img src=x onerror="window.__hit=1"><script>window.__hit=1</script><a href="javascript:window.__hit=1">x</a>';
    const item = { ...ITEM, institution: `inst ${X}`, title: `title ${X}`, summary: `summary ${X}`, why_it_matters: `why ${X}`, link: "javascript:window.__hit=1", mark: X };
    const body = {
      focus: [`focus ${X}`], in_short: [{ text: `short ${X}` }], topics: [{ topic: 1, name: `topic ${X}`, items: [item] }],
      also_worth_knowing: [{ ...item, link: "data:text/html,<script>window.__hit=1</script>" }],
      could_not_be_read: [{ institution: `inst ${X}`, date: "2026-12-01", title: `unread ${X}`, link: "http://example.test/plain", words: `words ${X}` }],
      counts: { read: 1, not_read: 1 },
    };
    const { container } = render(<IssueView kind="regulatory" issue={row(body, { title: `Title ${X}` })} />);
    expect(container.querySelectorAll("img, script, iframe, object, embed, style, form")).toHaveLength(0);
    // the only links left are the way back to the list and the topic's pill (a jump inside the page): no stored address became one
    const hrefs = [...container.querySelectorAll("a")].map((a) => a.getAttribute("href"));
    expect(hrefs).toEqual(["/regulatory/newsletter", "#topic-1"]);
    for (const el of container.querySelectorAll("*")) {
      for (const attr of el.getAttributeNames()) expect(attr.startsWith("on"), `${el.tagName} ${attr}`).toBe(false);
    }
    // … and the text itself is all there, letter by letter
    for (const part of ["Title", "focus", "short", "topic", "inst", "title", "summary", "why", "unread", "words"]) {
      expect(container.textContent).toContain(`${part} ${X}`);
    }
    expect((window as unknown as { __hit?: number }).__hit).toBeUndefined();
  });

  it("an http, relative or made-up link leaves the title as plain text; an https one opens outside with noopener", () => {
    const links = ["http://example.test/a", "/markets", "not a link", "https://example.test/ok"];
    const body = { also_worth_knowing: links.map((link, i) => ({ ...ITEM, title: `Item ${i}`, link })) };
    const { container } = render(<IssueView kind="regulatory" issue={row(body)} />);
    const anchors = [...container.querySelectorAll('[data-testid="issue-item"] a')];
    expect(anchors.map((a) => [a.textContent, a.getAttribute("href"), a.getAttribute("rel")])).toEqual([["Item 3", "https://example.test/ok", "noopener noreferrer"]]);
    expect(container.textContent).toContain("Item 0");
  });
});

describe("the list on the page", () => {
  it("with no issue it says so", () => {
    const { getByTestId, queryByTestId } = render(<IssueList kind="regulatory" issues={[]} />);
    expect(getByTestId("issues-empty").textContent).toBe("No newsletter yet");
    expect(queryByTestId("issues-list")).toBeNull();
  });

  it("each issue is a link to its own address, and stored markup in it is text", () => {
    const X = "<b>Second</b>";
    const issues = [row(BODY), row({ in_short: [{ text: `point ${X}` }] }, { id: 8, origin: "generated", title: X, period_start: null })];
    const { getByTestId, container } = render(<IssueList kind="regulatory" issues={issues} />);
    const cards = [...getByTestId("issues-list").querySelectorAll("li")];
    expect(cards.map((c) => c.querySelector("a")!.getAttribute("href"))).toEqual(["/regulatory/newsletter/7", "/regulatory/newsletter/8"]);
    expect(cards[0].textContent).toContain("December 2026");
    expect(cards[1].querySelector("h2")!.textContent).toBe(X);
    expect(cards[1].textContent).toContain(`point ${X}`);
    expect(container.querySelector("b")).toBeNull();
  });
});

describe("the code of the two pages", () => {
  const files = [
    ...readdirSync(join(WEB, "app", "components", "issues")).map((n) => join("app", "components", "issues", n)),
    join("app", "regulatory", "newsletter", "page.tsx"),
    join("app", "regulatory", "newsletter", "[id]", "page.tsx"),
    join("app", "markets", "weekly", "page.tsx"),
    join("app", "markets", "weekly", "[id]", "page.tsx"),
    join("lib", "weekly-issue.ts"),
    join("lib", "issues.ts"),
    join("lib", "issue-look.ts"),
  ];
  /** The Generate form stands on the list page but calls its own route, so it is held to the first two scans only; its
   *  one address is held by newsletter-generate.test.ts. */
  const FORM = join("app", "components", "GenerateNewsletter.tsx");
  // comments are taken out, but not the "//" of an address inside a string (it follows a colon)
  const strip = (text: string) => text.replace(/\/\*[\s\S]*?\*\/|(?<!:)\/\/.*$/gm, "");
  const code = (f: string) => strip(readFileSync(join(WEB, f), "utf8"));
  const HTML = /dangerouslySetInnerHTML|innerHTML|markdown|marked|remark|rehype|\beval\(/i;
  const CACHE = /lib\/cached|unstable_cache|use cache|cacheTag|cacheLife|revalidate/;
  const OUTSIDE = /\bfetch\(|https?:\/\/(?!example\.test)/;

  it("the scans below can fail: a seeded line of each kind is caught, a comment is not", () => {
    expect(strip('const a = "https://outside.test/x"; // a note')).toMatch(OUTSIDE);
    expect(strip('const a = "http://outside.test/x";')).toMatch(OUTSIDE);
    expect(strip('const u = "https://example.test/a"; await fetch(u);')).toMatch(OUTSIDE);
    expect(strip('const u = "https://example.test/a"; el.innerHTML = u;')).toMatch(HTML);
    expect(strip('const u = "https://example.test/a"; unstable_cache(read);')).toMatch(CACHE);
    expect(strip('const u = "https://example.test/a";')).not.toMatch(OUTSIDE);
    for (const quiet of ["// fetch(x) from https://outside.test and innerHTML, revalidate", "/* fetch(x)\n https://outside.test innerHTML revalidate */", "const a = 1; // https://outside.test"]) {
      for (const scan of [OUTSIDE, HTML, CACHE]) expect(strip(quiet), quiet).not.toMatch(scan);
    }
  });

  it("never sets HTML from a string and renders no markdown", () => {
    expect(files.length).toBeGreaterThanOrEqual(5);
    for (const f of [...files, FORM]) expect(code(f), f).not.toMatch(HTML);
  });

  it("is not in the cross-request cache, and calls no outside address", () => {
    expect(code(FORM), FORM).not.toMatch(CACHE);
    for (const f of files) {
      expect(code(f), f).not.toMatch(CACHE);
      expect(code(f), f).not.toMatch(OUTSIDE);
    }
  });

  it("both pages ask the role on the server and answer \"not found\" to anyone but the owner", () => {
    for (const f of files.filter((x) => x.endsWith("page.tsx"))) {
      expect(code(f), f).toMatch(/roleAnswer/);
      expect(code(f), f).toMatch(/notFound\(\)/);
      expect(code(f), f).not.toMatch(/use client/);
    }
  });

  it("the revalidate route's list of tags is the one it was", () => {
    expect([...TAGS]).toEqual(["series", "kind:news", "kind:radar", "runs", "digest", "portfolio", "company"]);
  });
});
