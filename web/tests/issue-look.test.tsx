// PLAN-0006 T20 — the newsletter's look (the owner's nine points, 2026-12-23): the pure parts (lib/issue-look.ts) and
// what the two components draw from them. The browser's part — both widths, both themes, the accessibility scan — is
// e2e/newsletters.spec.ts.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import IssueList from "@/app/components/issues/IssueList";
import IssueView from "@/app/components/issues/IssueView";
import { issueFacts, issueHead, issueLogo, minutesToRead, SOURCE_LINK, storiesOf, topicPills, unreadCount, WORDS_A_MINUTE } from "@/lib/issue-look";
import { ISSUE_PLACES, parseIssueBody, parseIssueRow, type IssueRow } from "@/lib/issues";
import { domainLogoUrl, sourceLogoPath } from "@/lib/logos";
import { INSTITUTIONS } from "@/lib/radar-institutions";
import { currentTab, SECTION_LOOK, SEGMENT } from "@/lib/nav";

afterEach(cleanup);

const WEB = join(import.meta.dirname, "..");
const text = (n: number) => Array.from({ length: n }, (_, i) => `w${i}`).join(" ");
const item = (n: number, extra: Record<string, unknown> = {}) => ({
  institution: "European Banking Authority", date: "2026-12-03", title: `Publication ${n}`, link: `https://example.test/doc/${n}`, mark: null, star: false,
  summary: `Summary ${n}.`, why_it_matters: `Reason ${n}.`, ...extra,
});
const BODY = {
  focus: [],
  in_short: [{ text: "Line one." }, { text: "Line two." }],
  topics: [
    { topic: 3, name: "Three", items: [item(4)] },
    { topic: 1, name: "One", items: [item(1, { star: true }), item(2, { institution: "ESRB" }), item(3, { institution: "A body nobody knows" })] },
  ],
  also_worth_knowing: [item(5, { institution: null })],
  could_not_be_read: [
    { institution: "Federal Reserve Board", date: "2026-12-09", title: "Unread one", link: "https://example.test/u/1", words: "Source could not be read, so it is not summarised" },
    { institution: "FINMA", date: "2026-12-10", title: "Unread two", link: "https://example.test/u/2", words: "Not summarised: the source's terms do not allow it" },
  ],
  counts: { read: 5, not_read: 1, withheld: 1 },
};
const row = (body: unknown, extra: Record<string, unknown> = {}): IssueRow =>
  parseIssueRow({ id: 7, title: "International Regulatory Review — December 2026", period_start: "2026-12-01", period_end: "2026-12-31", origin: "scheduled", created_at: "2026-12-23T12:40:00Z", body, ...extra })!;

describe("the head (point 2)", () => {
  it("the name is the title, what follows the dash is the subtitle", () => {
    expect(issueHead("International Regulatory Review — December 2026", "December 1, 2026 to December 31, 2026")).toEqual({ title: "International Regulatory Review", subtitle: "December 2026" });
    expect(issueHead("International Regulatory Review — November 22 to December 21, 2026", null)).toEqual({ title: "International Regulatory Review", subtitle: "November 22 to December 21, 2026" });
  });

  it("a title without the dash stays whole, with the stored period under it — or nothing", () => {
    expect(issueHead("A plain title", "December 1, 2026 to December 31, 2026")).toEqual({ title: "A plain title", subtitle: "December 1, 2026 to December 31, 2026" });
    expect(issueHead("A plain title", null)).toEqual({ title: "A plain title", subtitle: null });
    expect(issueHead(" — only a tail", null)).toEqual({ title: " — only a tail", subtitle: null });
    expect(issueHead("Name — ", "the period")).toEqual({ title: "Name", subtitle: "the period" });
    expect(issueHead("A - hyphen is no dash", null).title).toBe("A - hyphen is no dash");
  });

  it("the quiet line: how it was started, the stories, the minutes", () => {
    expect(issueFacts(row(BODY), "Monthly")).toEqual(["Monthly", "5 stories", "1 min read"]);
    expect(issueFacts(row(BODY, { origin: "generated" }), "Monthly")).toEqual(["Generated", "5 stories", "1 min read"]);
    expect(issueFacts(row({ also_worth_knowing: [item(1)] }, { origin: "by hand" }), "Monthly")).toEqual(["1 story", "1 min read"]);
    expect(issueFacts(row(null), "Monthly")).toEqual(["Monthly", "0 stories", "1 min read"]);
  });

  it("the page shows them: h1, the subtitle, then Draft and the facts in one line", () => {
    const { getByRole, getByTestId } = render(<IssueView kind="regulatory" issue={row(BODY)} />);
    expect(getByRole("heading", { level: 1 }).textContent).toBe("International Regulatory Review");
    expect(getByTestId("issue-period").textContent).toBe("December 2026");
    expect(getByTestId("issue-facts").textContent).toBe("Draft· Monthly· 5 stories· 1 min read");
  });
});

describe("minutes to read", () => {
  it("counts In short and every story's headline, summary and reason, rounded up, never under one", () => {
    expect(WORDS_A_MINUTE).toBe(200);
    expect(minutesToRead(parseIssueBody(null))).toBe(1);
    expect(minutesToRead(parseIssueBody({ in_short: [{ text: text(200) }] }))).toBe(1);
    expect(minutesToRead(parseIssueBody({ in_short: [{ text: text(201) }] }))).toBe(2);
    const story = { title: text(100), summary: text(250), why_it_matters: text(50) };
    expect(minutesToRead(parseIssueBody({ topics: [{ topic: 1, name: "One", items: [story] }], also_worth_knowing: [story] }))).toBe(4);
    expect(minutesToRead(parseIssueBody({ in_short: [{ text: text(1) }], also_worth_knowing: [story, story] }))).toBe(5);
  });

  it("what could not be read is not counted", () => {
    expect(minutesToRead(parseIssueBody({ could_not_be_read: [{ title: text(900), words: text(900) }] }))).toBe(1);
  });
});

describe("the topics' pills (point 4)", () => {
  it("one per topic shown, in the page's order, with the number of its stories and where it jumps to", () => {
    expect(topicPills(parseIssueBody(BODY))).toEqual([
      { topic: 1, name: "One", count: 3, anchor: "topic-1" },
      { topic: 3, name: "Three", count: 1, anchor: "topic-3" },
    ]);
    expect(topicPills(parseIssueBody(null))).toEqual([]);
    expect(storiesOf(parseIssueBody(BODY))).toHaveLength(5);
  });

  it("each pill is a link to the part that carries its id; a body without topics has no row of pills", () => {
    const { getByTestId, container, queryByTestId } = render(<IssueView kind="regulatory" issue={row(BODY)} />);
    const pills = [...getByTestId("issue-topics").querySelectorAll("a")];
    expect(pills.map((a) => [a.textContent, a.getAttribute("href")])).toEqual([["One3", "#topic-1"], ["Three1", "#topic-3"]]);
    for (const a of pills) expect(container.querySelector(a.getAttribute("href")!)?.getAttribute("data-testid")).toBe(`issue-${a.getAttribute("href")!.slice(1)}`);
    expect(pills.every((a) => !a.hasAttribute("target")), "a jump inside the page opens no tab").toBe(true);
    cleanup();
    render(<IssueView kind="regulatory" issue={row({ also_worth_knowing: [item(1)] })} />);
    expect(queryByTestId("issue-topics")).toBeNull();
  });
});

describe("In short, the stories and the disclosure (points 3, 5, 6)", () => {
  it("In short is a list in a panel; its lines are divided by rules", () => {
    const { getByTestId } = render(<IssueView kind="regulatory" issue={row(BODY)} />);
    const panel = getByTestId("issue-in-short");
    expect(panel.className).toMatch(/\bborder\b/);
    expect(panel.className).toMatch(/\bbg-card\b/);
    expect(panel.className).not.toMatch(/shadow/);
    expect(panel.querySelector("ul")!.className).toMatch(/\bdivide-y\b/);
    expect([...panel.querySelectorAll("li")].map((li) => li.textContent)).toEqual(["Line one.", "Line two."]);
  });

  it("a story has two columns from the wide breakpoint: the source on the left, the text on the right", () => {
    const { getByTestId } = render(<IssueView kind="regulatory" issue={row(BODY)} />);
    const story = getByTestId("issue-topic-1").querySelector('[data-testid="issue-item"]')!;
    expect(story.className).toMatch(/\bgrid\b/);
    expect(story.className).toMatch(/\bsm:grid-cols-\[/);
    expect(story.className, "one column on a phone").not.toMatch(/(?<!sm:)\bgrid-cols-/);
    const [left, right] = [...story.children];
    expect(left.textContent).toBe("EBEuropean Banking AuthorityDecember 3, 2026Top story");
    expect(right.querySelector("h3")!.textContent).toBe("Publication 1");
    expect(right.textContent).toBe("Publication 1Summary 1.Why it matters: Reason 1.");
    expect(right.querySelector('[data-testid="issue-why"]')!.className).toContain("bg-[var(--tint)]");
  });

  it("\"Top story\" stands for a starred story only, as words a screen reader reads too", () => {
    const { getAllByTestId } = render(<IssueView kind="regulatory" issue={row(BODY)} />);
    const stars = getAllByTestId("issue-star");
    expect(stars.map((s) => s.textContent)).toEqual(["Top story"]);
    expect(stars[0].hasAttribute("aria-hidden")).toBe(false);
  });

  it("what could not be read and what may not be summarised: one closed disclosure with their count, after the stories", () => {
    const { getByTestId, container } = render(<IssueView kind="regulatory" issue={row(BODY)} />);
    const box = getByTestId("issue-unread-list") as HTMLDetailsElement;
    expect(box.tagName).toBe("DETAILS");
    expect(box.open).toBe(false);
    expect(box.querySelector("summary")!.textContent).toBe("Could not be read or not summarised (2)");
    expect([...box.querySelectorAll('[data-testid="issue-unread"]')].map((li) => li.textContent)).toEqual([
      "Federal Reserve Board · December 9, 2026Unread oneSource could not be read, so it is not summarised",
      "FINMA · December 10, 2026Unread twoNot summarised: the source's terms do not allow it",
    ]);
    expect(container.querySelectorAll("details")).toHaveLength(1);
    const order = [...getByTestId("issue").children].map((c) => c.getAttribute("data-testid") ?? c.tagName);
    expect(order).toEqual(["HEADER", "issue-in-short", "issue-topics", "issue-topic-1", "issue-topic-3", "issue-also", "issue-unread-list", "issue-counts", "issue-logo-credit"]);
    cleanup();
    const none = render(<IssueView kind="regulatory" issue={row({ also_worth_knowing: [item(1)] })} />);
    expect(none.container.querySelector("details")).toBeNull();
  });

  it("a cut list says so: the writer stores a few of them, the counts hold them all — \"2 of 22 shown\", never a bare 2", () => {
    const cut = { ...BODY, counts: { read: 5, not_read: 15, withheld: 7 } };
    expect(unreadCount(row(cut).body)).toBe("2 of 22 shown");
    const { getByTestId } = render(<IssueView kind="regulatory" issue={row(cut)} />);
    expect(getByTestId("issue-unread-list").querySelector("summary")!.textContent).toBe("Could not be read or not summarised (2 of 22 shown)");
    expect(getByTestId("issue-unread-list").querySelectorAll('[data-testid="issue-unread"]')).toHaveLength(2);
    // the whole list, counts that are smaller than the list, and no counts at all: the plain number of what is listed
    expect(unreadCount(row(BODY).body)).toBe("2");
    expect(unreadCount(row({ ...BODY, counts: { read: 5, not_read: 1, withheld: 0 } }).body)).toBe("2");
    expect(unreadCount(row({ ...BODY, counts: undefined }).body)).toBe("2");
  });
});

describe("links to a source (point 8)", () => {
  it("every one opens in a new tab with noopener and noreferrer; the site's own links do not", () => {
    expect(SOURCE_LINK).toEqual({ target: "_blank", rel: "noopener noreferrer" });
    const { container } = render(<IssueView kind="regulatory" issue={row(BODY)} />);
    const anchors = [...container.querySelectorAll("a")];
    const outside = anchors.filter((a) => /^https:/.test(a.getAttribute("href") ?? ""));
    expect(outside).toHaveLength(7); // five stories, two in the disclosure
    for (const a of outside) expect([a.getAttribute("target"), a.getAttribute("rel")], a.textContent ?? "").toEqual(["_blank", "noopener noreferrer"]);
    for (const a of anchors.filter((x) => !outside.includes(x))) expect(a.hasAttribute("target"), a.getAttribute("href") ?? "").toBe(false);
  });

  it("the components write no anchor of their own without the shared attributes", () => {
    for (const name of ["issues/IssueView.tsx", "issues/IssueList.tsx", "issues/IssueCard.tsx", "research/ResearchList.tsx", "research/ReportView.tsx"]) {
      const code = readFileSync(join(WEB, "app", "components", ...name.split("/")), "utf8");
      for (const tag of code.match(/<a\b[^>]*>/g) ?? []) {
        if (/href=\{`#/.test(tag)) continue; // a jump inside the page
        expect(tag, name).toContain("{...SOURCE_LINK}");
      }
    }
  });
});

describe("the logo of a story's institution (point 9)", () => {
  it("the site's saved file where there is one — and the file is there", () => {
    for (const [stored, file] of [["European Banking Authority", "/logos/eba.png"], ["EBA", "/logos/eba.png"], ["Bank of England", "/logos/boe.png"], ["Federal Reserve Board", "/logos/fed.png"], ["bank for international settlements", "/logos/bis.png"]] as const) {
      const logo = issueLogo(stored)!;
      expect(logo.file, stored).toBe(file);
      expect(existsSync(join(WEB, "public", logo.file!)), file).toBe(true);
    }
  });

  it("no saved file: the institution's own domain from the Radar's list, through the existing logo source", () => {
    expect(issueLogo("European Systemic Risk Board")).toEqual({ name: "ESRB", file: null, domain: "esrb.europa.eu", initials: "ES" });
    expect(issueLogo("ESRB")).toEqual({ name: "ESRB", file: null, domain: "esrb.europa.eu", initials: "ES" });
    expect(issueLogo("World Bank")).toMatchObject({ file: null, domain: "worldbank.org", initials: "WB" });
    for (const i of INSTITUTIONS) expect(issueLogo(i.name)!.domain, i.name).toBe(i.domain);
    expect(domainLogoUrl("esrb.europa.eu")).toBe("https://logos.hunter.io/esrb.europa.eu");
  });

  it("an institution the list does not know gets no domain — never one guessed from a stored name — and shows initials", () => {
    expect(issueLogo("A body nobody knows")).toEqual({ name: "A body nobody knows", file: null, domain: null, initials: "AB" });
    expect(issueLogo("evil.example")).toMatchObject({ file: null, domain: null });
    expect(issueLogo("https://evil.example/logo.png")).toMatchObject({ file: null, domain: null });
    expect(issueLogo("../../etc/passwd")).toMatchObject({ file: null, domain: null });
  });

  it("a stored name that is a word every object carries finds no saved file: the list of files is asked for its own names only", () => {
    for (const name of ["constructor", "__proto__", "toString", "hasOwnProperty", "valueOf", "Constructor", "to-string"]) {
      expect(sourceLogoPath(name), name).toBeNull();
      expect(issueLogo(name), name).toMatchObject({ name, file: null, domain: null });
    }
    expect(sourceLogoPath("Reuters")).toBe("/logos/reuters.png");
  });

  it("no institution stored: no tile", () => {
    for (const none of [null, "", "   "]) expect(issueLogo(none)).toBeNull();
  });

  it("the page draws the same tile for each: a picture's address is the saved file or the image route's, the rest initials", () => {
    const { getByTestId, queryByTestId } = render(<IssueView kind="regulatory" issue={row(BODY)} />);
    const tiles = [...getByTestId("issue-topic-1").querySelectorAll("[data-logo]")];
    expect(tiles).toHaveLength(3);
    expect(tiles.map((t) => t.textContent)).toEqual(["EB", "ES", "AB"]);
    // jsdom writes a site's own address whole: the site's part is cut off
    const src = (t: Element) => t.querySelector("img")?.getAttribute("src")?.replace(/^http:\/\/localhost(:\d+)?/, "") ?? null;
    expect(src(tiles[0])).toBe("/logos/eba.png");
    expect(src(tiles[1])).toMatch(/^\/_next\/image\?url=https%3A%2F%2Flogos\.hunter\.io%2Fesrb\.europa\.eu&/);
    expect(src(tiles[2])).toBeNull();
    expect(new Set(tiles.map((t) => t.className)).size, "one tile for all").toBe(1);
    // a story without an institution has no tile; the disclosure has none either
    expect(getByTestId("issue-also").querySelector("[data-logo]")).toBeNull();
    expect(getByTestId("issue-unread-list").querySelector("[data-logo]")).toBeNull();
    expect(getByTestId("issue-logo-credit").textContent).toContain("Hunter (logos.hunter.io)");
    cleanup();
    render(<IssueView kind="regulatory" issue={row({ also_worth_knowing: [item(1, { institution: null })] })} />);
    expect(queryByTestId("issue-logo-credit"), "no tile, no credit line").toBeNull();
  });
});

// The owner's words of 2026-12-25, in place of point 7: every issue one small card in a grid, the whole card one link.
describe("the list page: one small card an issue", () => {
  const cards = (issues: IssueRow[]) => [...render(<IssueList kind="regulatory" issues={issues} />).getByTestId("issues-list").querySelectorAll("li")];

  it("a card: how it was started, the period as its title once, the first point alone, the stories and the minutes, Draft", () => {
    const [card] = cards([row(BODY)]);
    expect([...card.querySelectorAll("h1, h2, h3")].map((h) => `${h.tagName} ${h.textContent}`)).toEqual(["H2 December 2026"]);
    expect(card.querySelector('[data-testid="issue-card-kind"]')!.textContent).toBe("Monthly");
    expect(card.querySelector('[data-testid="issue-card-draft"]')!.textContent).toBe("Draft");
    expect(card.querySelector('[data-testid="issue-card-point"]')!.textContent).toBe("Line one.");
    expect(card.querySelector('[data-testid="issue-card-point"]')!.className).toMatch(/\bline-clamp-2\b/);
    expect(card.querySelector('[data-testid="issue-card-facts"]')!.textContent).toBe("5 stories · 1 min read");
    // nothing else is written on it: no second point, no name, no dates, no written time, no "Read the issue"
    expect(card.textContent).toBe("MonthlyDraftDecember 2026Line one.5 stories · 1 min read");
  });

  it("the whole card is one link of the site, in the same tab, named by its own text once", () => {
    const [card] = cards([row(BODY)]);
    expect(card.children).toHaveLength(1);
    const links = card.querySelectorAll("a, button, [tabindex]");
    expect(links).toHaveLength(1);
    expect(card.firstElementChild).toBe(links[0]);
    expect(links[0].getAttribute("href")).toBe("/regulatory/newsletter/7");
    expect(links[0].hasAttribute("target")).toBe(false);
    // no label beside the text: a second name would hide what is written on the card, or say it twice (WCAG 2.5.3)
    expect(links[0].getAttributeNames().filter((a) => a.startsWith("aria-") || a === "title")).toEqual([]);
  });

  it("every issue is the same card, in the order given; two or three beside each other, one on a phone, all rows as high", () => {
    const list = cards([row(BODY), row(BODY, { id: 6, origin: "generated", title: "International Regulatory Review — November 2026" }), row(BODY, { id: 5 })]);
    expect(list.map((c) => c.querySelector("a")!.getAttribute("href"))).toEqual(["/regulatory/newsletter/7", "/regulatory/newsletter/6", "/regulatory/newsletter/5"]);
    expect(list[1].querySelector('[data-testid="issue-card-kind"]')!.textContent).toBe("Generated");
    expect(new Set(list.map((c) => c.querySelector("a")!.className)).size, "no card is another kind of card").toBe(1);
    const grid = list[0].parentElement!.className.split(" ");
    expect(grid).toEqual(expect.arrayContaining(["grid", "grid-cols-1", "md:grid-cols-2", "lg:grid-cols-3", "auto-rows-fr"]));
    expect(grid.filter((c) => /grid-cols-[4-9]/.test(c))).toEqual([]);
  });

  it("what is not stored is left out: no point, no way it was started — no empty paragraph and no placeholder word", () => {
    const [card] = cards([row({}, { origin: "by hand" })]);
    expect(card.textContent).toBe("DraftDecember 20260 stories · 1 min read");
    expect(card.querySelectorAll("p:empty, span:empty")).toHaveLength(0);
    // the last line stays at the card's bottom also without a point, so all cards look alike
    expect(card.querySelector('[data-testid="issue-card-facts"]')!.className).toMatch(/\bmt-auto\b/);
  });

  it("a stored title without the name's dash: the stored dates are the title; without dates the title itself", () => {
    expect(cards([row(BODY, { title: "A plain title" })])[0].querySelector("h2")!.textContent).toBe("December 1, 2026 to December 31, 2026");
    cleanup();
    expect(cards([row(BODY, { title: "A plain title", period_start: null })])[0].querySelector("h2")!.textContent).toBe("A plain title");
  });

  it("the page's title is the newsletter's name", () => {
    expect(ISSUE_PLACES.regulatory.title).toBe("International Regulatory Review");
  });
});

describe("the open tab of a row (point 1)", () => {
  const regulatory = [["/regulatory/radar", "Radar"], ["/regulatory/newsletter", "Newsletter"]] as const;
  const markets = [["/markets", "Overview"], ["/markets/digest", "Digest"]] as const;
  const portfolio = [["/portfolio", "Watchlist"], ["/portfolio/portfolios", "Portfolios"], ["/portfolio/analytics", "Analytics"]] as const;

  it("the list and one issue both open Newsletter; the Radar opens Radar", () => {
    expect(currentTab("/regulatory/newsletter", regulatory)).toBe("/regulatory/newsletter");
    expect(currentTab("/regulatory/newsletter/7", regulatory)).toBe("/regulatory/newsletter");
    expect(currentTab("/regulatory/radar", regulatory)).toBe("/regulatory/radar");
    expect(currentTab("/regulatory/newsletters", regulatory), "an address that only begins the same").toBeNull();
    expect(currentTab(null, regulatory)).toBeNull();
  });

  it("a segment's colours change at once: no fade, in which the open tab's name is unreadable half-way through a change of theme", () => {
    expect(SEGMENT).not.toMatch(/\btransition(?!-(?:opacity|transform)\b)/);
    for (const place of Object.values(SECTION_LOOK)) expect(place.button).not.toMatch(/\btransition/);
  });

  it("a tab that other tabs lie under is open at its own address only", () => {
    expect(currentTab("/markets", markets)).toBe("/markets");
    expect(currentTab("/markets/digest", markets)).toBe("/markets/digest");
    expect(currentTab("/markets/else", markets)).toBeNull();
    expect(currentTab("/series/DGS10", markets)).toBeNull();
    expect(currentTab("/portfolio/analytics/factsheet", portfolio)).toBe("/portfolio/analytics");
    expect(currentTab("/portfolio/else", portfolio)).toBeNull();
  });
});
